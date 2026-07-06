const express = require('express');
const Stripe = require('stripe');
const { SalesLead, TokenUsage, Bot } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const billingService = require('../services/billingService');
const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } = require('../config');

const router = express.Router();

// Public: list plans
router.get('/plans', async (_req, res) => {
  const plans = await billingService.getPlans();
  res.json(plans);
});

// Protected routes
router.use(protect);

// Submit sales/enterprise inquiry
router.post('/sales-inquiry', async (req, res) => {
  const { name, email, company, phone, message } = req.body;
  const lead = await SalesLead.create({
    user: req.user.id,
    name, email, company, phone, message,
    source: 'enterprise',
  });
  res.status(201).json(lead);
});

router.get('/subscription', async (req, res) => {
  const sub = await billingService.getSubscription(req.user.id);
  res.json(sub);
});

router.post('/checkout', async (req, res) => {
  const { planId, interval } = req.body;
  const result = await billingService.createCheckoutSession(req.user.id, planId, interval);
  res.json(result);
});

router.post('/confirm', async (req, res) => {
  const { paymentIntentId } = req.body;
  const sub = await billingService.confirmSubscription(req.user.id, paymentIntentId);
  res.json(sub || { status: 'ok' });
});

router.post('/cancel', async (req, res) => {
  const result = await billingService.cancelSubscription(req.user.id);
  res.json(result);
});

router.post('/resume', async (req, res) => {
  const result = await billingService.resumeSubscription(req.user.id);
  res.json(result);
});

router.get('/payment-methods', async (req, res) => {
  const methods = await billingService.getPaymentMethods(req.user.id);
  res.json(methods);
});

router.get('/payments', async (req, res) => {
  const payments = await billingService.getPayments(req.user.id);
  res.json(payments);
});

// Usage stats — current user
router.get('/token-usage', async (req, res) => {
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const userId = req.user._id;

  const [monthlyTotal, perBot] = await Promise.all([
    TokenUsage.aggregate([
      { $match: { user: userId, createdAt: { $gte: monthStart } } },
      { $group: { _id: null, input: { $sum: '$inputTokens' }, output: { $sum: '$outputTokens' }, total: { $sum: '$totalTokens' }, credits: { $sum: '$credits' }, count: { $sum: 1 } } },
    ]),
    TokenUsage.aggregate([
      { $match: { user: userId, createdAt: { $gte: monthStart } } },
      { $group: { _id: '$bot', total: { $sum: '$totalTokens' }, credits: { $sum: '$credits' }, count: { $sum: 1 } } },
      { $sort: { total: -1 } },
      { $limit: 20 },
    ]),
  ]);

  // Get bot names
  const botIds = perBot.map(b => b._id);
  const bots = await Bot.find({ _id: { $in: botIds } }).select('name').lean();
  const botMap = Object.fromEntries(bots.map(b => [b._id.toString(), b.name]));

  res.json({
    month: {
      input: monthlyTotal[0]?.input || 0,
      output: monthlyTotal[0]?.output || 0,
      total: monthlyTotal[0]?.total || 0,
      credits: monthlyTotal[0]?.credits || 0,
      requests: monthlyTotal[0]?.count || 0,
    },
    perBot: perBot.map(b => ({ botId: b._id, botName: botMap[b._id.toString()] || 'Unknown', total: b.total, credits: b.credits, requests: b.count })),
  });
});

module.exports = router;

// Webhook handler — must be mounted separately with raw body
module.exports.webhookHandler = async (req, res) => {
  const stripe = new Stripe(STRIPE_SECRET_KEY);
  const sig = req.headers['stripe-signature'];

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  await billingService.handleWebhook(event);
  res.json({ received: true });
};
