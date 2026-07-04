const express = require('express');
const Stripe = require('stripe');
const { Payment } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { STRIPE_SECRET_KEY } = require('../config');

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

// Issue refund
router.post('/:id/refund', async (req, res) => {
  const { amount, reason } = req.body;
  const payment = await Payment.findById(req.params.id);
  if (!payment) return res.status(404).json({ message: 'Payment not found' });
  if (payment.status === 'refunded') return res.status(400).json({ message: 'Already refunded' });
  if (!payment.stripe?.paymentIntentId) return res.status(400).json({ message: 'No Stripe payment to refund' });

  const stripe = new Stripe(STRIPE_SECRET_KEY);

  const refundParams = {
    payment_intent: payment.stripe.paymentIntentId,
    reason: reason === 'duplicate' ? 'duplicate' : reason === 'fraudulent' ? 'fraudulent' : 'requested_by_customer',
  };

  // Partial refund if amount specified, otherwise full
  if (amount && amount < payment.amount) {
    refundParams.amount = amount;
  }

  const refund = await stripe.refunds.create(refundParams);

  payment.status = refundParams.amount ? 'succeeded' : 'refunded';
  await payment.save();

  // Create a refund record
  await Payment.create({
    user: payment.user,
    subscription: payment.subscription,
    amount: -(refund.amount),
    currency: refund.currency,
    status: 'refunded',
    stripe: { paymentIntentId: payment.stripe.paymentIntentId },
    description: `Refund${reason ? ': ' + reason : ''}`,
  });

  res.json({ message: 'Refund issued', refundId: refund.id, amount: refund.amount });
});

// Record manual payment
router.post('/', async (req, res) => {
  const payment = await Payment.create(req.body);
  res.status(201).json(payment);
});

module.exports = router;
