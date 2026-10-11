const {
  User, Subscription, Project, Bot, Message, Session, Lead, ChatSession, ChatMagicLink, GoogleConnection,
  Connector, TokenUsage, BotAnalyticsSnapshot, DailyAnalytics, PortalLink, PortalIssue, ClientInvite,
  TeamInvite, TeamMember, ClientAccount,
} = require('@augnovo/db');
const { sendBrandedEmail, escapeHtml } = require('../utils/email');
const { invalidateEntitlements } = require('./entitlementsService');
const { invalidateOwnerStatus } = require('./ownerStatus');

// ── Data retention after deactivation ────────────────────────────────────────
//
// A deactivated account is kept, untouched, for RETENTION_DAYS so the owner
// can log in and get everything back. After that the product data is erased
// for good. What is kept, and why:
//   • the User row with its email, scrubbed of everything personal — so the
//     address can never register again and the deletion can be proven;
//   • Payment and Subscription records and the Stripe customer id — invoices
//     are financial records that must be retained (HMRC: six years) and the
//     customer may ask for them. Stripe holds the invoices themselves.
// Everything else — projects, bots, knowledge (records, S3 files, AI index),
// conversations, leads, connectors, Google connections, portals, client and
// team access, usage and analytics — is deleted.
//
// The owner is emailed at each WARN_DAYS mark before the purge, and once more
// when it has happened. Warnings already sent are remembered on the user so a
// run never repeats one.

const RETENTION_DAYS = Number(process.env.ACCOUNT_RETENTION_DAYS || 180);
const WARN_DAYS = [30, 7, 1];
const DAY_MS = 24 * 60 * 60 * 1000;
const DASHBOARD_URL = process.env.DASHBOARD_URL || process.env.FRONTEND_URL || 'https://app.augnovo.com';

const purgeAtFor = (user) => user?.deactivatedAt ? new Date(new Date(user.deactivatedAt).getTime() + RETENTION_DAYS * DAY_MS) : null;

const fmtDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// ── Emails ───────────────────────────────────────────────────────────────────

const sendDeactivationEmail = async (user) => {
  const purgeAt = purgeAtFor(user);
  await sendBrandedEmail({
    to: user.email,
    subject: 'Your Augnovo account is deactivated',
    heading: 'Your account is deactivated',
    intro: `Hi ${escapeHtml(user.name || 'there')}, your chatbots and client portals are now offline and your plan will not renew.`,
    bodyHtml: `
      <p>Nothing has been deleted. We keep everything you built — projects, bots, knowledge, conversations and leads — for <strong>${RETENTION_DAYS === 180 ? 'six months' : `${RETENTION_DAYS} days`}</strong>, until <strong>${fmtDate(purgeAt)}</strong>.</p>
      <p>To come back, simply log in with your password at any time before then. Everything is restored in one step.</p>
      <p>If you do not log in by that date, your data is permanently deleted. We will email you before that happens.</p>`,
    cta: { label: 'Log in to reactivate', url: `${DASHBOARD_URL}/login` },
    footerNote: 'You received this email because your Augnovo account was deactivated. Invoices and payment records are retained as required by law.',
  });
};

const sendPurgeWarning = async (user, daysLeft) => {
  const purgeAt = purgeAtFor(user);
  const when = daysLeft === 1 ? 'tomorrow' : `in ${daysLeft} days`;
  await sendBrandedEmail({
    to: user.email,
    subject: `Your Augnovo data will be deleted ${when}`,
    heading: `Your data is deleted ${when}`,
    intro: `Hi ${escapeHtml(user.name || 'there')}, your Augnovo account has been deactivated since ${fmtDate(user.deactivatedAt)}.`,
    bodyHtml: `
      <p>On <strong>${fmtDate(purgeAt)}</strong> we permanently delete everything in it: projects, bots, knowledge, conversations, leads and portals. This cannot be undone.</p>
      <p>To keep it, log in with your password before then. That reactivates the account and brings everything back online.</p>
      <p>If you want it deleted, there is nothing to do.</p>`,
    cta: { label: 'Log in to keep my account', url: `${DASHBOARD_URL}/login` },
    footerNote: 'You received this email because your deactivated Augnovo account is approaching its deletion date. Invoices and payment records are retained as required by law.',
  });
};

const sendPurgedEmail = async (email, name) => {
  await sendBrandedEmail({
    to: email,
    subject: 'Your Augnovo data has been deleted',
    heading: 'Your data has been deleted',
    intro: `Hi ${escapeHtml(name || 'there')}, as notified, the data in your deactivated Augnovo account has now been permanently deleted.`,
    bodyHtml: `
      <p>Projects, bots, knowledge, conversations, leads and portals are gone and cannot be recovered.</p>
      <p>Invoices and payment records are kept as financial records, as the law requires. This email address cannot be used to open a new account; contact support@augnovo.com if you need help.</p>`,
    footerNote: 'You received this email because your deactivated Augnovo account reached its deletion date.',
  });
};

// ── Purge ────────────────────────────────────────────────────────────────────

// Erases everything the owner built. Idempotent; safe to re-run on failure.
const purgeAccount = async (userId, { notify = true } = {}) => {
  const user = await User.findById(userId);
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
  if (user.deletedAt) return { alreadyPurged: true };
  const log = (m) => console.log(`[retention] ${user.email}: ${m}`);

  // Stop any paid plan still running (normally long gone by now).
  try {
    const live = await Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] }, 'stripe.subscriptionId': { $ne: null } }).select('_id').lean();
    if (live) {
      const billing = require('./billing');
      if (typeof billing.cancelForNonPayment === 'function') await billing.cancelForNonPayment(userId);
      else await billing.cancelSubscription(userId);
    }
  } catch (e) { console.error('[retention] subscription cancel failed:', e.message); }

  const projects = await Project.find({ owner: userId }).select('_id').lean();
  const projectIds = projects.map((p) => p._id);
  const bots = await Bot.find({ owner: userId }).select('_id').lean();
  const botIds = bots.map((b) => b._id);

  // Knowledge: records, S3 files, AI index, connectors, crawls — per bot.
  const { purgeBotKnowledge } = require('./documentService');
  for (const id of botIds) {
    await purgeBotKnowledge(id).catch((e) => console.error(`[retention] knowledge purge failed for bot ${id}:`, e.message));
  }
  log(`knowledge purged for ${botIds.length} bot(s)`);

  // Custom domains must be released at the edge before the links go.
  const domainLinks = await PortalLink.find({ project: { $in: projectIds }, 'customDomain.domain': { $exists: true, $ne: null } }).select('_id').lean();
  if (domainLinks.length) {
    const { removeCustomDomain } = require('./portalDomainService');
    for (const l of domainLinks) await removeCustomDomain(l._id, userId).catch((e) => console.error(`[retention] custom domain release failed for link ${l._id}:`, e.message));
  }

  await Promise.all([
    Message.deleteMany({ bot: { $in: botIds } }),
    Session.deleteMany({ bot: { $in: botIds } }),
    Lead.deleteMany({ bot: { $in: botIds } }),
    ChatSession.deleteMany({ botId: { $in: botIds } }),
    ChatMagicLink.deleteMany({ botId: { $in: botIds } }),
    GoogleConnection.deleteMany({ $or: [{ user: userId }, { bot: { $in: botIds } }] }),
    Connector.deleteMany({ $or: [{ user: userId }, { bot: { $in: botIds } }] }),
    TokenUsage.deleteMany({ $or: [{ user: userId }, { bot: { $in: botIds } }] }),
    BotAnalyticsSnapshot.deleteMany({ bot: { $in: botIds } }),
    DailyAnalytics.deleteMany({ bot: { $in: botIds } }),
    PortalIssue.deleteMany({ project: { $in: projectIds } }),
    PortalLink.deleteMany({ project: { $in: projectIds } }),
    ClientInvite.deleteMany({ project: { $in: projectIds } }),
    TeamInvite.deleteMany({ project: { $in: projectIds } }),
    TeamMember.deleteMany({ $or: [{ user: userId }, { project: { $in: projectIds } }] }),
  ]);
  // Client logins: drop this agency's projects from them; an account left
  // with no projects that this agency created goes too.
  await ClientAccount.updateMany({ projects: { $in: projectIds } }, { $pull: { projects: { $in: projectIds } } });
  await ClientAccount.deleteMany({ invitedBy: userId, projects: { $size: 0 } });
  await Bot.deleteMany({ owner: userId });
  await Project.deleteMany({ owner: userId });
  log(`${projectIds.length} project(s) and ${botIds.length} bot(s) deleted`);

  // The row stays, scrubbed: email (so it cannot re-register, and so the
  // deletion is provable), Stripe customer id (invoices), nothing personal.
  const { randomBytes } = require('crypto');
  const email = user.email;
  const name = user.name;
  user.set({
    name: 'Deleted user',
    phone: '',
    orgName: '', orgLogo: '', orgWebsite: '', orgAccentColor: '', orgDescription: '',
    password: randomBytes(32).toString('hex'),
    passwordChangedAt: new Date(),
    deletedAt: new Date(),
    purgedAt: new Date(),
  });
  await user.save();
  invalidateEntitlements(userId);
  invalidateOwnerStatus(userId);
  log('account scrubbed');

  if (notify) await sendPurgedEmail(email, name).catch((e) => console.error('[retention] purged email failed:', e.message));
  return { purged: true, projects: projectIds.length, bots: botIds.length };
};

// ── Daily run ────────────────────────────────────────────────────────────────

const runRetention = async () => {
  const now = Date.now();
  const candidates = await User.find({ deactivatedAt: { $ne: null }, deletedAt: null }).select('email name deactivatedAt purgeWarnings').lean();
  let warned = 0, purged = 0, failed = 0;
  for (const u of candidates) {
    const purgeAt = purgeAtFor(u).getTime();
    try {
      if (purgeAt <= now) {
        await purgeAccount(u._id);
        purged++;
        continue;
      }
      // Send the most imminent warning that is due and not yet sent. Any
      // earlier mark that was missed (job down) is folded into it.
      const daysLeft = Math.ceil((purgeAt - now) / DAY_MS);
      const due = WARN_DAYS.find((d) => daysLeft <= d && !(u.purgeWarnings || []).includes(`${d}d`));
      if (due) {
        await sendPurgeWarning(u, Math.max(1, daysLeft));
        const covered = WARN_DAYS.filter((d) => d >= due).map((d) => `${d}d`);
        await User.updateOne({ _id: u._id }, { $addToSet: { purgeWarnings: { $each: covered } } });
        warned++;
      }
    } catch (e) {
      failed++;
      console.error(`[retention] ${u.email}: ${e.message}`);
    }
  }
  return { candidates: candidates.length, warned, purged, failed };
};

module.exports = { RETENTION_DAYS, WARN_DAYS, purgeAtFor, sendDeactivationEmail, purgeAccount, runRetention };
