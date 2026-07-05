const express = require('express');
const { User, Bot, Subscription, Payment, Message, Plan, TokenUsage } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

// Dashboard overview stats
router.get('/', async (_req, res) => {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [
    totalUsers,
    totalBots,
    activeBots,
    activeSubscriptions,
    monthlyRevenue,
    totalRevenue,
    messagesThisMonth,
    plans,
  ] = await Promise.all([
    User.countDocuments(),
    Bot.countDocuments(),
    Bot.countDocuments({ isActive: true }),
    Subscription.countDocuments({ status: 'active' }),
    Payment.aggregate([
      { $match: { status: 'succeeded', createdAt: { $gte: monthStart } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Payment.aggregate([
      { $match: { status: 'succeeded' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Message.countDocuments({ createdAt: { $gte: monthStart } }),
    Plan.find({ isActive: true }).sort({ sortOrder: 1 }).lean(),
    TokenUsage.aggregate([
      { $match: { createdAt: { $gte: monthStart } } },
      { $group: { _id: null, input: { $sum: '$inputTokens' }, output: { $sum: '$outputTokens' }, total: { $sum: '$totalTokens' }, requests: { $sum: 1 } } },
    ]),
    TokenUsage.aggregate([
      { $match: { createdAt: { $gte: monthStart } } },
      { $group: { _id: '$user', total: { $sum: '$totalTokens' }, requests: { $sum: 1 } } },
      { $sort: { total: -1 } },
      { $limit: 10 },
    ]),
  ]);

  const tokensThisMonth = arguments[0]; // hack to get the extra results
  // Re-destructure since we added more promises
  const tokenStats = await TokenUsage.aggregate([
    { $match: { createdAt: { $gte: monthStart } } },
    { $group: { _id: null, input: { $sum: '$inputTokens' }, output: { $sum: '$outputTokens' }, total: { $sum: '$totalTokens' }, requests: { $sum: 1 } } },
  ]);

  const topUsers = await TokenUsage.aggregate([
    { $match: { createdAt: { $gte: monthStart } } },
    { $group: { _id: '$user', total: { $sum: '$totalTokens' }, requests: { $sum: 1 } } },
    { $sort: { total: -1 } },
    { $limit: 10 },
    { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
    { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
    { $project: { total: 1, requests: 1, name: '$user.name', email: '$user.email' } },
  ]);

  // Subscribers per plan
  const planSubs = await Subscription.aggregate([
    { $match: { status: 'active' } },
    { $group: { _id: '$plan', count: { $sum: 1 } } },
  ]);
  const planSubMap = Object.fromEntries(planSubs.map(p => [p._id.toString(), p.count]));
  const plansWithCounts = plans.map(p => ({ ...p, subscriberCount: planSubMap[p._id.toString()] || 0 }));

  res.json({
    totalUsers,
    totalBots,
    activeBots,
    activeSubscriptions,
    monthlyRevenue: monthlyRevenue[0]?.total || 0,
    totalRevenue: totalRevenue[0]?.total || 0,
    messagesThisMonth,
    plans: plansWithCounts,
    tokens: {
      input: tokenStats[0]?.input || 0,
      output: tokenStats[0]?.output || 0,
      total: tokenStats[0]?.total || 0,
      requests: tokenStats[0]?.requests || 0,
    },
    topTokenUsers: topUsers,
  });
});

module.exports = router;
