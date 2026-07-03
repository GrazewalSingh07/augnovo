const express = require('express');
const { User, Bot, Subscription, Payment, Message, Plan } = require('@augnovo/db');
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
  });
});

module.exports = router;
