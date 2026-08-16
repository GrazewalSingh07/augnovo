const express = require('express');
const { SalesLead, TokenUsage, Bot } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const billingService = require('../services/billingService');

const router = express.Router();

// Public: list plans
router.get('/plans', async (_req, res) => {
  const plans = await billingService.getPlans();
  res.json(plans);
});

// Protected routes
router.use(protect);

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

// Returns Razorpay order details for the frontend to open the checkout modal
router.post('/checkout', async (req, res) => {
  const { planId, interval } = req.body;
  const result = await billingService.createCheckoutSession(req.user.id, planId, interval);
  res.json(result);
});

// Frontend calls this after Razorpay modal success to verify + activate subscription
router.post('/verify', async (req, res) => {
  const { paymentId, subscriptionId, signature } = req.body;
  if (!paymentId || !subscriptionId || !signature) {
    return res.status(400).json({ message: 'paymentId, subscriptionId, and signature are required' });
  }
  const sub = await billingService.verifyAndActivate(req.user.id, { paymentId, subscriptionId, signature });
  res.json(sub);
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
    perBot: perBot.map(b => ({
      botId: b._id,
      botName: botMap[b._id.toString()] || 'Unknown',
      total: b.total,
      credits: b.credits,
      requests: b.count,
    })),
  });
});

module.exports = router;

// Razorpay webhook — mounted separately with raw body in index.js
module.exports.webhookHandler = async (req, res) => {
  const signature = req.headers['x-razorpay-signature'] || '';
  try {
    await billingService.handleWebhook(Buffer.isBuffer(req.body) ? req.body.toString() : JSON.stringify(req.body), signature);
    res.json({ received: true });
  } catch (err) {
    console.error('[webhook] error:', err.message);
    res.status(err.status || 400).send(err.message);
  }
};

// ── DEAD CODE: Stripe webhook (kept for reference, not mounted) ───────────────
// module.exports.stripeWebhookHandler = async (req, res) => { ... };
