const express = require('express');
const { User, Bot, Subscription, TokenUsage, Payment, Plan, Document, Session, Lead, Project, Message } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

// List all users — supports search + plan filter
router.get('/', async (req, res) => {
  const { search, page = 1, limit = 25, plan, status } = req.query;
  // User-typed search must never be a raw regex (ReDoS / wildcard matching)
  const safe = search ? String(search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
  const filter = safe ? { $or: [{ name: new RegExp(safe, 'i') }, { email: new RegExp(safe, 'i') }] } : {};
  // Soft-deleted accounts stay listed (email + name kept for revenue
  // reporting); `status=deleted` shows only those, `status=active` hides them.
  if (status === 'deleted') filter.deletedAt = { $ne: null };
  else if (status === 'deactivated') filter.deactivatedAt = { $ne: null };
  else if (status === 'active') { filter.deletedAt = null; filter.deactivatedAt = null; }

  // Resolve plan filter to a user ID set BEFORE paginating, so counts and pages are correct
  // All users have a Subscription doc (even free plan), so filter by plan.slug for every case.
  if (plan) {
    const planDoc = await Plan.findOne({ slug: plan }).lean();
    if (!planDoc) return res.json({ data: [], total: 0, page: 1, pages: 0 });
    const matchingUserIds = await Subscription.find({ plan: planDoc._id, status: { $in: ['active', 'past_due'] } }).distinct('user');
    filter._id = { $in: matchingUserIds };
  }

  const [users, total] = await Promise.all([
    User.find(filter).select('-password').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(Number(limit)).lean(),
    User.countDocuments(filter),
  ]);

  const userIds = users.map(u => u._id);
  const [botCounts, subs] = await Promise.all([
    Bot.aggregate([{ $match: { owner: { $in: userIds } } }, { $group: { _id: '$owner', count: { $sum: 1 } } }]),
    Subscription.find({ user: { $in: userIds }, status: { $in: ['active', 'past_due'] } })
      .populate('plan', 'name slug price').lean(),
  ]);

  const botMap = Object.fromEntries(botCounts.map(b => [b._id.toString(), b.count]));
  const subMap = Object.fromEntries(subs.map(s => [s.user.toString(), s]));

  const data = users.map(u => ({
    ...u,
    botCount: botMap[u._id.toString()] || 0,
    subscription: subMap[u._id.toString()] || null,
  }));

  res.json({ data, total, page: Number(page), pages: Math.ceil(total / limit) });
});

// Get single user — includes payment history, all subscription history, bots
router.get('/:id', async (req, res) => {
  const user = await User.findById(req.params.id).select('-password').lean();
  if (!user) return res.status(404).json({ message: 'User not found' });

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  const [bots, subscriptions, payments, tokenStats, perBot] = await Promise.all([
    Bot.find({ owner: user._id }).select('name slug isActive deploymentMode createdAt').lean(),
    // All subscriptions (not just active) so we can see history + cancellation reason
    Subscription.find({ user: user._id }).populate('plan', 'name slug price').sort({ createdAt: -1 }).lean(),
    // Last 20 payments
    Payment.find({ user: user._id }).sort({ createdAt: -1 }).limit(20).lean(),
    TokenUsage.aggregate([
      { $match: { user: user._id, createdAt: { $gte: monthStart } } },
      { $group: { _id: null, input: { $sum: '$inputTokens' }, output: { $sum: '$outputTokens' }, total: { $sum: '$totalTokens' }, requests: { $sum: 1 } } },
    ]),
    TokenUsage.aggregate([
      { $match: { user: user._id, createdAt: { $gte: monthStart } } },
      { $group: { _id: '$bot', total: { $sum: '$totalTokens' }, requests: { $sum: 1 } } },
      { $sort: { total: -1 } },
      { $lookup: { from: 'bots', localField: '_id', foreignField: '_id', as: 'bot' } },
      { $unwind: { path: '$bot', preserveNullAndEmptyArrays: true } },
      { $project: { total: 1, requests: 1, botName: '$bot.name' } },
    ]),
  ]);

  const activeSub = subscriptions.find(s => ['active', 'past_due'].includes(s.status)) || null;

  // Lifetime figures — what the account has consumed and paid over its whole
  // life, kept after deletion for revenue reporting.
  const [lifetimeAgg, paidAgg] = await Promise.all([
    TokenUsage.aggregate([
      { $match: { user: user._id } },
      { $group: { _id: null, total: { $sum: '$totalTokens' }, credits: { $sum: '$credits' }, requests: { $sum: 1 } } },
    ]),
    Payment.aggregate([
      { $match: { user: user._id, status: { $in: ['succeeded', 'paid', 'completed'] } } },
      { $group: { _id: null, amount: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
  ]);

  res.json({
    ...user, bots, subscription: activeSub, subscriptions, payments,
    lifetime: {
      tokens: lifetimeAgg[0]?.total || 0,
      credits: lifetimeAgg[0]?.credits || 0,
      requests: lifetimeAgg[0]?.requests || 0,
      paidGBP: Math.round((paidAgg[0]?.amount || 0)) / 100,
      payments: paidAgg[0]?.count || 0,
    },
    tokenUsage: {
      month: tokenStats[0] || { input: 0, output: 0, total: 0, requests: 0 },
      perBot,
    },
  });
});

// Set cancellation reason on a subscription (internal use)
router.patch('/:userId/subscriptions/:subId/cancel-reason', async (req, res) => {
  const { reason } = req.body;
  const sub = await Subscription.findOneAndUpdate(
    { _id: req.params.subId, user: req.params.userId },
    { $set: { cancelReason: String(reason || '').slice(0, 300) } },
    { new: true }
  );
  if (!sub) return res.status(404).json({ message: 'Subscription not found' });
  res.json({ ok: true });
});

// Session messages — full conversation for a session
router.get('/:userId/bots/:botId/sessions/:sessionId/messages', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.botId, owner: req.params.userId }).lean();
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  const messages = await Message.find({ bot: bot._id, sessionId: req.params.sessionId })
    .sort({ createdAt: 1 }).select('role content createdAt latencyMs').lean();
  res.json(messages);
});

// Bot detail — full info for a specific bot
router.get('/:userId/bots/:botId', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.botId, owner: req.params.userId })
    .populate('project', 'name clientName')
    .lean();
  if (!bot) return res.status(404).json({ message: 'Bot not found' });

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  const [docs, recentSessions, recentLeads, tokenMonth, tokenAll] = await Promise.all([
    Document.find({ bot: bot._id }).select('filename originalName mimeType size status fileUrl docTitle pageCount errorMessage createdAt').sort({ createdAt: -1 }).lean(),
    Session.find({ bot: bot._id }).sort({ createdAt: -1 }).limit(20)
      .select('sessionId summary messageCount durationSeconds outcome source deviceType country createdAt').lean(),
    Lead.find({ bot: bot._id }).sort({ createdAt: -1 }).limit(20)
      .select('sessionId fields createdAt').lean(),
    TokenUsage.aggregate([
      { $match: { bot: bot._id, createdAt: { $gte: monthStart } } },
      { $group: { _id: null, input: { $sum: '$inputTokens' }, output: { $sum: '$outputTokens' }, total: { $sum: '$totalTokens' }, requests: { $sum: 1 }, cost: { $sum: '$estimatedCostUsd' } } },
    ]),
    TokenUsage.aggregate([
      { $match: { bot: bot._id } },
      { $group: { _id: null, input: { $sum: '$inputTokens' }, output: { $sum: '$outputTokens' }, total: { $sum: '$totalTokens' }, requests: { $sum: 1 }, cost: { $sum: '$estimatedCostUsd' } } },
    ]),
  ]);

  res.json({
    bot,
    docs,
    recentSessions,
    recentLeads,
    tokenUsage: {
      month: tokenMonth[0] || { input: 0, output: 0, total: 0, requests: 0, cost: 0 },
      allTime: tokenAll[0] || { input: 0, output: 0, total: 0, requests: 0, cost: 0 },
    },
  });
});

router.post('/:id/deactivate', async (req, res) => {
  await Bot.updateMany({ owner: req.params.id }, { isActive: false });
  res.json({ message: 'User deactivated' });
});

router.post('/:id/reactivate', async (req, res) => {
  await Bot.updateMany({ owner: req.params.id }, { isActive: true });
  res.json({ message: 'User reactivated' });
});

module.exports = router;
