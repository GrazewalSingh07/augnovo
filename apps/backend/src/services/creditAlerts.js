const { User, Project, Subscription, TokenUsage, ClientAccount } = require('@augnovo/db');
const { sendBrandedEmail, escapeHtml } = require('../utils/email');
const { monthlyWindowStart } = require('../utils/billingPeriod');

// Credit-usage alerts — 90% and 100% of the monthly allowance.
//
// Two allowances exist:
//   * the ACCOUNT allowance (plan credits, owner-level) — alert the owner,
//     CTA: buy credits / upgrade.
//   * the PROJECT allocation (Project.monthlyCreditLimit) — the agency's
//     slice for one client. Alert the owner AND every client account on the
//     project, so the client knows their bot is about to pause and who to
//     pay. Reply-to is the owner: the client pays the agency, not us.
//
// Called after every usage record and on the blocked path. Cheap when
// nothing is due: one aggregate + one flag read. Each threshold fires once
// per monthly window (flags keyed by window start).

const DASHBOARD_URL = (process.env.DASHBOARD_URL || 'https://app.augnovo.com').replace(/\/$/, '');
const THRESHOLDS = [
  { key: 'sent90', pct: 90 },
  { key: 'sent100', pct: 100 },
];

const windowKey = (sub) => monthlyWindowStart(sub).toISOString().slice(0, 10);

const pctOf = (used, limit) => (limit > 0 ? Math.min(999, Math.floor((used / limit) * 100)) : 0);

// Which thresholds are newly crossed given the stored flags for this window
const dueThresholds = (flags, key, pct) => {
  const fresh = !flags || flags.window !== key;
  return THRESHOLDS.filter((t) => pct >= t.pct && (fresh || !flags[t.key]));
};

const fmt = (n) => Number(n || 0).toLocaleString('en-GB');

// ── Emails ──────────────────────────────────────────────────────────────────

const ownerAccountEmail = async (owner, pct, used, limit) => {
  const exhausted = pct >= 100;
  await sendBrandedEmail({
    to: owner.email,
    subject: exhausted
      ? 'Your Augnovo credits are used up — your bots are paused'
      : `You've used ${pct}% of this month's Augnovo credits`,
    preheader: exhausted ? 'Top up to bring your bots back online.' : 'A quick heads-up before your bots pause.',
    heading: exhausted ? 'Credits used up' : `${pct}% of credits used`,
    intro: exhausted
      ? `You've used <strong>${fmt(used)}</strong> of the <strong>${fmt(limit)}</strong> credits in this month's allowance. Every bot on your account has paused and visitors are being told chat is unavailable. Top up or upgrade to bring them back online right away.`
      : `You've used <strong>${fmt(used)}</strong> of the <strong>${fmt(limit)}</strong> credits in this month's allowance. When they run out, your bots pause until you top up or the month resets.`,
    cta: { label: exhausted ? 'Top up now' : 'View usage and top up', url: `${DASHBOARD_URL}/billing` },
    footerNote: 'You received this because you own an Augnovo account. Alerts are sent once at 90% and once at 100% each month.',
  });
};

const ownerProjectEmail = async (owner, project, pct, used, limit) => {
  const exhausted = pct >= 100;
  await sendBrandedEmail({
    to: owner.email,
    subject: exhausted
      ? `${project.name}: credit allocation used up — its bots are paused`
      : `${project.name}: ${pct}% of its credit allocation used`,
    preheader: exhausted ? 'Raise the allocation or top up to resume.' : 'Heads-up before this client\'s bots pause.',
    heading: exhausted ? `${escapeHtml(project.name)} is paused` : `${escapeHtml(project.name)} at ${pct}%`,
    intro: exhausted
      ? `The project <strong>${escapeHtml(project.name)}</strong> has used <strong>${fmt(used)}</strong> of its <strong>${fmt(limit)}</strong> monthly credits. Its bots are paused and its visitors are being told chat is unavailable. Raise the allocation, or top up and allocate more, to resume.`
      : `The project <strong>${escapeHtml(project.name)}</strong> has used <strong>${fmt(used)}</strong> of its <strong>${fmt(limit)}</strong> monthly credits. When the allocation runs out its bots pause until you raise it or the month resets.`,
    cta: { label: exhausted ? 'Raise the allocation' : 'Review the allocation', url: `${DASHBOARD_URL}/projects/${project._id}` },
    footerNote: 'We also emailed the client contacts on this project so they know to get in touch with you.',
  });
};

const clientProjectEmail = async (client, owner, project, pct, used, limit) => {
  const exhausted = pct >= 100;
  const agency = owner.orgName || owner.name || 'your provider';
  await sendBrandedEmail({
    to: client.email,
    replyTo: owner.email,
    subject: exhausted
      ? `Your ${project.name} assistant is paused — credits used up`
      : `Your ${project.name} assistant has used ${pct}% of this month's credits`,
    preheader: exhausted ? `Contact ${agency} to keep it running.` : 'A heads-up before it pauses.',
    heading: exhausted ? 'Assistant paused' : `${pct}% of credits used`,
    intro: exhausted
      ? `The AI assistant for <strong>${escapeHtml(project.name)}</strong> has used all <strong>${fmt(limit)}</strong> of this month's credits and has paused. Visitors are being told chat is temporarily unavailable. To bring it back, contact <strong>${escapeHtml(agency)}</strong> to add credits — just reply to this email.`
      : `The AI assistant for <strong>${escapeHtml(project.name)}</strong> has used <strong>${fmt(used)}</strong> of its <strong>${fmt(limit)}</strong> monthly credits. Once they run out it pauses until more are added. To avoid an interruption, contact <strong>${escapeHtml(agency)}</strong> now — just reply to this email.`,
    cta: { label: `Contact ${agency}`, url: `mailto:${owner.email}?subject=${encodeURIComponent(`Credits for ${project.name}`)}` },
    footerNote: `You received this because you have access to the ${escapeHtml(project.name)} client portal. Usage details are on your portal.`,
  });
};

// ── Checks ──────────────────────────────────────────────────────────────────

const checkProject = async (bot, sub, owner) => {
  if (!bot.project) return;
  const project = await Project.findById(bot.project).select('name monthlyCreditLimit creditAlerts');
  const limit = project?.monthlyCreditLimit || 0;
  if (!limit) return;
  const start = monthlyWindowStart(sub);
  const key = start.toISOString().slice(0, 10);
  const agg = await TokenUsage.aggregate([
    { $match: { project: project._id, createdAt: { $gte: start } } },
    { $group: { _id: null, total: { $sum: '$credits' } } },
  ]);
  const used = agg[0]?.total || 0;
  const pct = pctOf(used, limit);
  const due = dueThresholds(project.creditAlerts, key, pct);
  if (!due.length) return;

  // Claim the flags first so concurrent requests don't double-send
  const set = { 'creditAlerts.window': key };
  for (const t of due) set[`creditAlerts.${t.key}`] = true;
  const prevWindow = project.creditAlerts?.window;
  const claimed = await Project.findOneAndUpdate(
    { _id: project._id, ...(prevWindow === key ? { [`creditAlerts.${due[due.length - 1].key}`]: { $ne: true } } : {}) },
    { $set: set },
    { new: false },
  );
  if (!claimed) return;

  const top = due[due.length - 1].pct; // send only the highest newly crossed level
  const clients = await ClientAccount.find({ projects: project._id }).select('email name').lean();
  await Promise.allSettled([
    ownerProjectEmail(owner, project, top === 100 ? 100 : pct, used, limit),
    ...clients.map((c) => clientProjectEmail(c, owner, project, top === 100 ? 100 : pct, used, limit)),
  ]);
  console.log(`[credit-alerts] project ${project._id} ${top}% → owner + ${clients.length} client(s)`);
};

const checkAccount = async (sub, owner) => {
  if (!sub?.plan || sub.plan.isEnterprise) return; // enterprise is metered, not capped
  const limit = sub.plan.limits?.creditsPerMonth;
  if (!limit || limit >= 999999999) return;
  const start = monthlyWindowStart(sub);
  const key = start.toISOString().slice(0, 10);
  const agg = await TokenUsage.aggregate([
    { $match: { user: owner._id, createdAt: { $gte: start } } },
    { $group: { _id: null, total: { $sum: '$credits' } } },
  ]);
  const used = agg[0]?.total || 0;
  const total = limit + (owner.bonusCredits || 0);
  const pct = pctOf(used, total);
  const due = dueThresholds(owner.creditAlerts, key, pct);
  if (!due.length) return;
  const set = { 'creditAlerts.window': key };
  for (const t of due) set[`creditAlerts.${t.key}`] = true;
  const prevWindow = owner.creditAlerts?.window;
  const claimed = await User.findOneAndUpdate(
    { _id: owner._id, ...(prevWindow === key ? { [`creditAlerts.${due[due.length - 1].key}`]: { $ne: true } } : {}) },
    { $set: set },
    { new: false },
  );
  if (!claimed) return;
  const top = due[due.length - 1].pct;
  await ownerAccountEmail(owner, top === 100 ? 100 : pct, used, total);
  console.log(`[credit-alerts] account ${owner._id} ${top}%`);
};

/**
 * Fire-and-forget: never throws, never blocks the chat path.
 * `bot` needs `owner` and `project`.
 */
const maybeSendCreditAlerts = (bot) => {
  (async () => {
    const owner = await User.findById(bot.owner).select('email name orgName bonusCredits creditAlerts');
    if (!owner?.email) return;
    const sub = await Subscription.findOne({ user: owner._id, status: { $in: ['active', 'trialing', 'past_due'] } }).populate('plan').lean();
    await checkProject(bot, sub, owner);
    await checkAccount(sub, owner);
  })().catch((e) => console.error('[credit-alerts] failed:', e.message));
};

module.exports = { maybeSendCreditAlerts, windowKey };
