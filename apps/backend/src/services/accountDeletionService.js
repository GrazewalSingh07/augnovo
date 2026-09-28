const crypto = require('crypto');
const {
  User, Bot, Project, Message, Session, Lead, Document, Subscription, TeamMember, TeamInvite,
  CrawledPage, CrawlJob, Connector, BotAnalyticsSnapshot, DailyAnalytics, PortalIssue, PortalLink,
  ClientAccount, ClientInvite, Otp,
} = require('@augnovo/db');

// Account deletion = soft-delete the User, hard-delete everything they built.
//
// What is KEPT, on purpose (see Terms §13 / Privacy §7):
//   • the User row itself, with deletedAt set and everything but the email
//     scrubbed — the email stays so the address can never be used to open a
//     new account and so we can prove the account was deleted;
//   • Subscription and Payment rows (revenue/accounting records) and
//     TokenUsage rows (billing history), plus stripeCustomerId on the user.
// Everything else — projects, bots, knowledge (records, S3 files, AI index),
// conversations, leads, analytics, portals, team and client invites — goes.

const DELETED_EMAIL_MESSAGE =
  'This email address belonged to an account that was deleted and cannot be used to create a new account. ' +
  'Contact support@augnovo.com if you need help.';

const httpError = (message, status) => Object.assign(new Error(message), { status });

const deleteAccount = async (userId) => {
  const user = await User.findById(userId);
  if (!user) throw httpError('User not found', 404);
  if (user.deletedAt) throw httpError('This account has already been deleted', 410);

  // 1. Stop billing first. The Subscription rows stay as records, but nothing
  //    may renew after the account is gone. A missing paid subscription (404)
  //    or an unconfigured provider (500 in dev) is fine; a real gateway failure
  //    aborts the delete so we never leave a paying customer being charged
  //    for an account that no longer exists.
  try {
    const billing = require('./billing');
    await billing.cancelSubscription(userId);
  } catch (err) {
    if (err?.status !== 404 && err?.status !== 500) {
      console.error('[account-delete] subscription cancel failed:', err.message);
      throw httpError(
        'We could not cancel your subscription, so your account was not deleted. Please try again or email support@augnovo.com.',
        502,
      );
    }
  }
  await Subscription.updateMany(
    { user: userId, status: { $in: ['active', 'trialing', 'past_due', 'incomplete'] } },
    { $set: { status: 'cancelled', cancelledAt: new Date(), cancelAtPeriodEnd: true } },
  );

  // 2. Cascade over everything the user owns.
  const projectIds = await Project.distinct('_id', { owner: userId });
  const botIds = await Bot.distinct('_id', { owner: userId });

  // Knowledge: purge S3 objects and AI-index copies (best effort, same as a
  // single document delete) before the records go.
  const docs = await Document.find({ bot: { $in: botIds } }).select('bot s3Key aiDocId').lean();
  const { purgeStoredCopies } = require('./documentService');
  Promise.all(docs.map((d) => purgeStoredCopies(d))).catch(() => {});

  // Custom portal domains: release the CloudFront tenant before the link goes.
  const domainLinks = await PortalLink.find({
    project: { $in: projectIds },
    'customDomain.domain': { $exists: true, $nin: [null, ''] },
  }).select('_id').lean();
  if (domainLinks.length) {
    const { removeCustomDomain } = require('./portalDomainService');
    for (const link of domainLinks) {
      await removeCustomDomain(link._id, userId)
        .catch((e) => console.error('[account-delete] custom domain release failed:', e.message));
    }
  }

  // Client-portal accounts lose access to these projects; accounts left with
  // no projects at all are removed too (they exist only to reach a portal).
  const affectedClients = await ClientAccount.distinct('_id', { projects: { $in: projectIds } });

  await Promise.all([
    Message.deleteMany({ bot: { $in: botIds } }),
    Session.deleteMany({ bot: { $in: botIds } }),
    Lead.deleteMany({ bot: { $in: botIds } }),
    Document.deleteMany({ bot: { $in: botIds } }),
    CrawledPage.deleteMany({ bot: { $in: botIds } }),
    CrawlJob.deleteMany({ bot: { $in: botIds } }),
    Connector.deleteMany({ bot: { $in: botIds } }),
    BotAnalyticsSnapshot.deleteMany({ bot: { $in: botIds } }),
    DailyAnalytics.deleteMany({ bot: { $in: botIds } }),
    PortalIssue.deleteMany({ project: { $in: projectIds } }),
    PortalLink.deleteMany({ project: { $in: projectIds } }),
    ClientInvite.deleteMany({ project: { $in: projectIds } }),
    TeamInvite.deleteMany({ $or: [{ project: { $in: projectIds } }, { invitedBy: userId }] }),
    TeamMember.deleteMany({ $or: [{ project: { $in: projectIds } }, { user: userId }] }),
    Otp.deleteMany({ target: user.email }),
    ClientAccount.updateMany({ projects: { $in: projectIds } }, { $pull: { projects: { $in: projectIds } } }),
    ClientAccount.updateMany({ linkedUser: userId }, { $set: { linkedUser: null } }),
  ]);
  if (affectedClients.length) {
    await ClientAccount.deleteMany({ _id: { $in: affectedClients }, projects: { $size: 0 } });
  }

  await Bot.deleteMany({ owner: userId });
  await Project.deleteMany({ owner: userId });

  // 3. Soft-delete the user. Email and stripeCustomerId are kept (see above);
  //    the name stays too (revenue reporting needs a human-readable row);
  //    everything else personal is scrubbed. Replacing the password hash bumps
  //    passwordChangedAt in the pre-save hook, which revokes every JWT ever
  //    issued for this account.
  user.set({
    phone: '',
    emailVerified: false,
    phoneVerified: false,
    orgName: '',
    orgLogo: '',
    orgWebsite: '',
    orgAccentColor: '',
    orgDescription: '',
    password: crypto.randomBytes(32).toString('hex'),
    deletedAt: new Date(),
  });
  await user.save();

  return { deletedAt: user.deletedAt };
};

module.exports = { deleteAccount, DELETED_EMAIL_MESSAGE };
