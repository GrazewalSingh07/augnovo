const express = require('express');
const { Payment } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

// List payments
router.get('/', async (req, res) => {
  const { status, userId, page = 1, limit = 25 } = req.query;
  const filter = {};
  if (status) filter.status = status;
  if (userId) filter.user = userId;

  const [data, total] = await Promise.all([
    Payment.find(filter).populate('user', 'name email').populate('subscription', 'status')
      .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(Number(limit)).lean(),
    Payment.countDocuments(filter),
  ]);
  res.json({ data, total, page: Number(page), pages: Math.ceil(total / limit) });
});

// No refund endpoint by policy: payments are final — credits are allocated
// for the cycle whether used or not. Refunds issued directly from the Stripe
// dashboard (or chargebacks) are synced into Payment records by the main
// backend's charge.refunded webhook handler.

// Record manual payment (e.g. bank transfer received outside Stripe)
router.post('/', async (req, res) => {
  const { user, subscription, amount, currency, status, periodStart, periodEnd, description } = req.body;
  if (!user || typeof amount !== 'number' || !Number.isFinite(amount)) {
    return res.status(400).json({ message: 'user and numeric amount (smallest unit) are required' });
  }
  const VALID_STATUSES = ['succeeded', 'failed', 'pending', 'refunded'];
  if (amount < 0 && status !== 'refunded') {
    return res.status(400).json({ message: 'Negative amounts are only valid with status "refunded"' });
  }
  if (Math.abs(amount) > 100_000_000) return res.status(400).json({ message: 'amount out of range' });
  if (status !== undefined && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({ message: `status must be one of: ${VALID_STATUSES.join(', ')}` });
  }
  const payment = await Payment.create({
    user,
    subscription: subscription || null,
    amount: Math.round(amount),
    amountUsd: Math.round(amount) / 100,
    currency: currency || 'gbp',
    status: status || 'succeeded',
    periodStart: periodStart || null,
    periodEnd: periodEnd || null,
    description: description || 'Manual payment',
  });
  res.status(201).json(payment);
});

module.exports = router;
