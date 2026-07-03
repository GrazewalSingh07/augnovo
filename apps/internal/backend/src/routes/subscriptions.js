const express = require('express');
const { Subscription, Plan } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

// List subscriptions
router.get('/', async (req, res) => {
  const { status, page = 1, limit = 25 } = req.query;
  const filter = status ? { status } : {};
  const [data, total] = await Promise.all([
    Subscription.find(filter).populate('user', 'name email').populate('plan', 'name slug price')
      .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(Number(limit)).lean(),
    Subscription.countDocuments(filter),
  ]);
  res.json({ data, total, page: Number(page), pages: Math.ceil(total / limit) });
});

// Assign plan to user
router.post('/', async (req, res) => {
  const { userId, planId } = req.body;
  // Cancel existing active subscription
  await Subscription.updateMany({ user: userId, status: 'active' }, { status: 'cancelled', cancelledAt: new Date() });

  const plan = await Plan.findById(planId);
  if (!plan) return res.status(404).json({ message: 'Plan not found' });

  const sub = await Subscription.create({
    user: userId,
    plan: planId,
    status: 'active',
    currentPeriodStart: new Date(),
    currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });
  res.status(201).json(sub);
});

// Cancel subscription
router.post('/:id/cancel', async (req, res) => {
  const sub = await Subscription.findByIdAndUpdate(req.params.id, { status: 'cancelled', cancelledAt: new Date() }, { new: true });
  if (!sub) return res.status(404).json({ message: 'Subscription not found' });
  res.json(sub);
});

// Change plan
router.put('/:id/change-plan', async (req, res) => {
  const { planId } = req.body;
  const sub = await Subscription.findByIdAndUpdate(req.params.id, { plan: planId }, { new: true }).populate('plan', 'name slug price');
  if (!sub) return res.status(404).json({ message: 'Subscription not found' });
  res.json(sub);
});

module.exports = router;
