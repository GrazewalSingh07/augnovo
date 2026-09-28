const express = require('express');
const { Subscription, Plan, User } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const enterprise = require('../../../../backend/src/services/enterpriseService');

const router = express.Router();
router.use(protect);

// GET /api/enterprise/customers — list all enterprise customers
router.get('/customers', async (_req, res) => {
  const subs = await Subscription.find({ status: 'active' })
    .populate({ path: 'plan', match: { isEnterprise: true }, select: 'name slug price' })
    .populate('user', 'name email createdAt stripeCustomerId')
    .sort({ createdAt: -1 })
    .lean();

  const enterpriseSubs = subs.filter(s => s.plan);
  res.json(enterpriseSubs);
});

// GET /api/enterprise/customers/:userId — full enterprise summary for a user
router.get('/customers/:userId', async (req, res) => {
  const summary = await enterprise.getSummary(req.params.userId);
  if (!summary) return res.status(404).json({ message: 'No active enterprise subscription' });
  res.json(summary);
});

// POST /api/enterprise/customers/:userId/assign — assign enterprise plan
router.post('/customers/:userId/assign', async (req, res) => {
  const result = await enterprise.assignEnterprise(req.params.userId, req.admin.id, req.body);
  res.status(201).json(result);
});

// PATCH /api/enterprise/customers/:userId/limits — update custom limits
router.patch('/customers/:userId/limits', async (req, res) => {
  const sub = await Subscription.findOne({ user: req.params.userId, status: 'active' }).populate('plan');
  if (!sub?.plan?.isEnterprise) return res.status(404).json({ message: 'No active enterprise subscription' });

  const fields = ['customBotLimit', 'customCreditLimit', 'customStorageMBLimit', 'customTeamLimit',
                  'tokenRatePer1KCredits', 'storageRatePerGB', 'botRatePerBot', 'notes'];
  const V = require('../../../../backend/src/utils/validate');
  try {
    for (const f of fields) {
      if (req.body[f] === undefined) continue;
      if (f === 'notes') sub.enterprise.notes = V.str(req.body.notes, 'Notes', { max: 1000, multiline: true });
      else if (req.body[f] === null) sub.enterprise[f] = null;
      else {
        const n = Number(req.body[f]);
        if (!Number.isFinite(n) || n < 0 || n > 1e12) return res.status(400).json({ message: `${f} must be a non-negative number` });
        sub.enterprise[f] = n;
      }
    }
  } catch (e) { return res.status(400).json({ message: e.message }); }
  await sub.save();
  res.json(sub.enterprise);
});

// POST /api/enterprise/customers/:userId/report-overages — manually trigger overage report
router.post('/customers/:userId/report-overages', async (req, res) => {
  const sub = await Subscription.findOne({ user: req.params.userId, status: 'active' });
  if (!sub?.stripe?.subscriptionId) return res.status(404).json({ message: 'No Stripe subscription' });
  const result = await enterprise.reportOverages(sub.stripe.subscriptionId);
  res.json(result);
});

// GET /api/enterprise/customers/:userId/invoices — list Stripe invoices
router.get('/customers/:userId/invoices', async (req, res) => {
  const invoices = await enterprise.getInvoices(req.params.userId);
  res.json(invoices);
});

// POST /api/enterprise/customers/:userId/invoice-item — add manual line item
router.post('/customers/:userId/invoice-item', async (req, res) => {
  const { amountGBP } = req.body;
  let description;
  try { description = require('../../../../backend/src/utils/validate').str(req.body.description, 'Description', { max: 200, required: true }); } catch (e) { return res.status(400).json({ message: e.message }); }
  if (!description || !amountGBP) return res.status(400).json({ message: 'description and amountGBP required' });
  if (!(Number(amountGBP) > 0) || Number(amountGBP) > 1_000_000) return res.status(400).json({ message: 'amountGBP must be between 0 and 1,000,000' });
  await enterprise.addInvoiceItem(req.params.userId, { description, amountGBP: Number(amountGBP) });
  res.json({ ok: true });
});

module.exports = router;
