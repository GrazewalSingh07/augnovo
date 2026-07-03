const express = require('express');
const { User, Bot, Subscription } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

// List all users with their bot count and subscription
router.get('/', async (req, res) => {
  const { search, page = 1, limit = 25 } = req.query;
  const filter = search ? { $or: [{ name: new RegExp(search, 'i') }, { email: new RegExp(search, 'i') }] } : {};
  const [users, total] = await Promise.all([
    User.find(filter).select('-password').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(Number(limit)).lean(),
    User.countDocuments(filter),
  ]);

  const userIds = users.map(u => u._id);
  const [botCounts, subs] = await Promise.all([
    Bot.aggregate([{ $match: { owner: { $in: userIds } } }, { $group: { _id: '$owner', count: { $sum: 1 } } }]),
    Subscription.find({ user: { $in: userIds }, status: 'active' }).populate('plan', 'name slug').lean(),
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

// Get single user detail
router.get('/:id', async (req, res) => {
  const user = await User.findById(req.params.id).select('-password').lean();
  if (!user) return res.status(404).json({ message: 'User not found' });

  const [bots, subscription] = await Promise.all([
    Bot.find({ owner: user._id }).select('name slug isActive createdAt').lean(),
    Subscription.findOne({ user: user._id, status: 'active' }).populate('plan').lean(),
  ]);

  res.json({ ...user, bots, subscription });
});

// Deactivate all bots for a user
router.post('/:id/deactivate', async (req, res) => {
  await Bot.updateMany({ owner: req.params.id }, { isActive: false });
  res.json({ message: 'User deactivated' });
});

// Reactivate all bots for a user
router.post('/:id/reactivate', async (req, res) => {
  await Bot.updateMany({ owner: req.params.id }, { isActive: true });
  res.json({ message: 'User reactivated' });
});

module.exports = router;
