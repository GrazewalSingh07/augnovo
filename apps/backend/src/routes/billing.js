const express = require('express');
const { SalesLead, TokenUsage, Bot, Subscription } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const billing = require('../services/billing');
const { validateCoupon, computeDiscount } = require('../utils/coupons');
const { monthlyWindowStart } = require('../utils/billingPeriod');

const rateLimit = require('express-rate-limit');
// Stripe objects are created per call on these — keep a bored user (or a
// script) from minting hundreds of subscriptions/sessions.
const billingWriteLimiter = rateLimit({ windowMs: 60 * 1000, max: 8, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => String(req.user?._id || req.ip), message: { message: 'Too many billing requests — please wait a minute.' } });
// Coupon codes are short: no brute-forcing the promo list.
const couponLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 12, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => String(req.user?._id || req.ip), message: { message: 'Too many coupon attempts — try again later.' } });
const inquiryLimiter = rateLimit({ windowMs: 24 * 60 * 60 * 1000, max: 3, standardHeaders: true, legacyHeaders: false, message: { message: 'You have already sent an enquiry today.' } });

const router = express.Router();

// Public: list plans. Enterprise plans are provisioned by the team and never
// self-served — keep them out of the public catalogue.
router.get('/plans', async (_req, res) => {
  const plans = await billing.getPlans();
  res.json(plans.filter((p) => !p.isEnterprise));
});

router.use(protect);

router.post('/sales-inquiry', inquiryLimiter, async (req, res) => {
  const { name, email, company, phone, message } = req.body;
  if (!name?.trim() || !email?.trim()) {
    return res.status(400).json({ message: 'Name and email are required' });
  }

  const lead = await SalesLead.create({
    user: req.user.id,
    name: String(name).slice(0, 120),
    email: String(email).toLowerCase().slice(0, 200),
    company: String(company || '').slice(0, 200),
    phone: String(phone || '').slice(0, 40),
    message: String(message || '').slice(0, 2000),
    source: 'enterprise',
  });

  // Notify sales (fire-and-forget) — the UI promises a 24h response, so a
  // lead must never sit unseen in Heimdall.
  const { sendBrandedEmail, escapeHtml } = require('../utils/email');
  const salesTo = process.env.SALES_NOTIFY_EMAIL || 'augnovo.com@gmail.com';
  sendBrandedEmail({
    to: salesTo,
    replyTo: lead.email,
    subject: `💼 New enterprise inquiry — ${lead.name}${lead.company ? ` (${lead.company})` : ''}`,
    heading: 'New enterprise inquiry',
    intro: 'A customer just asked to talk to sales from the Billing page.',
    bodyHtml: `
      <div style="background:#f6f5ff;border:1px solid #e3e1fb;border-radius:12px;padding:16px 20px;">
        <p style="margin:0 0 6px;"><strong>Name:</strong> ${escapeHtml(lead.name)}</p>
        <p style="margin:0 0 6px;"><strong>Email:</strong> ${escapeHtml(lead.email)}</p>
        ${lead.company ? `<p style="margin:0 0 6px;"><strong>Company:</strong> ${escapeHtml(lead.company)}</p>` : ''}
        ${lead.phone ? `<p style="margin:0 0 6px;"><strong>Phone:</strong> ${escapeHtml(lead.phone)}</p>` : ''}
        ${lead.message ? `<p style="margin:0;"><strong>Message:</strong><br/>${escapeHtml(lead.message)}</p>` : ''}
      </div>
      <p style="margin:12px 0 0;color:#7c79a0;font-size:12px;">Reply to this email to answer them directly, and update the lead status in Heimdall → Sales Leads.</p>`,
    footerNote: 'Internal notification — enterprise sales inquiry.',
  }).catch((e) => console.error('[sales-inquiry] notify failed:', e.message));

  // Acknowledge the customer so the 24h promise has something behind it
  sendBrandedEmail({
    to: lead.email,
    subject: 'We received your enquiry — Augnovo',
    heading: 'Thanks for reaching out',
    intro: `Hi ${escapeHtml(lead.name)}, we've received your enterprise enquiry and our team will get back to you within 24 hours.`,
    footerNote: 'You received this email because you contacted Augnovo sales.',
  }).catch((e) => console.error('[sales-inquiry] ack failed:', e.message));

  res.status(201).json(lead);
});

router.get('/subscription', async (req, res) => {
  const sub = await billing.getSubscription(req.user.id);
  res.json(sub);
});

// Validate coupon code without marking it used
router.get('/validate-coupon', couponLimiter, async (req, res) => {
  const { code } = req.query;
  if (!code) return res.status(400).json({ message: 'code required' });
  const { Coupon } = require('@augnovo/db');
  const coupon = await Coupon.findOne({ code: code.toUpperCase().trim(), isActive: true });
  if (!coupon || (coupon.expiresAt && coupon.expiresAt < new Date()))
    return res.status(400).json({ message: 'Invalid or expired coupon code' });
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses)
    return res.status(400).json({ message: 'This coupon has reached its usage limit' });
  if ((coupon.kind || 'plan') !== 'plan')
    return res.status(400).json({ message: `This coupon is for ${coupon.kind === 'addon' ? 'add-ons' : 'credit top-ups'}, not plans` });
  if (coupon.usedBy.some(id => id.toString() === req.user._id.toString()))
    return res.status(400).json({ message: 'You have already used this coupon' });
  res.json({ valid: true, code: coupon.code, type: coupon.type, value: coupon.value });
});

// ── Add-ons ──────────────────────────────────────────────────────────────────
// Catalog + what this account has (account add-ons, per-project domains)
router.get('/addons', async (req, res) => {
  res.json(await billing.getAddons(req.user.id));
});

// Quote the prorated charge for adding one — nothing is changed
router.post('/addons/:key/preview', billingWriteLimiter, async (req, res, next) => {
  try {
    res.json(await billing.previewAddon(req.user.id, req.params.key, { projectId: req.body?.projectId, returnTo: req.body?.returnTo, couponCode: typeof req.body?.couponCode === 'string' ? req.body.couponCode.trim().slice(0, 40) : null }));
  } catch (e) { next(e); }
});

// Add (invoices the prorated remainder of the period now)
router.post('/addons/:key', billingWriteLimiter, async (req, res, next) => {
  try {
    res.json(await billing.addAddon(req.user.id, req.params.key, { projectId: req.body?.projectId, returnTo: req.body?.returnTo, couponCode: typeof req.body?.couponCode === 'string' ? req.body.couponCode.trim().slice(0, 40) : null }));
  } catch (e) { next(e); }
});

// Cancel at period end — no refund, access runs to the renewal date
router.delete('/addons/:key', async (req, res, next) => {
  try {
    res.json(await billing.removeAddon(req.user.id, req.params.key, { projectId: req.body?.projectId || req.query?.projectId }));
  } catch (e) { next(e); }
});

// Preview an upgrade — shows proration amount without executing anything
router.get('/upgrade-preview', async (req, res) => {
  const { planId, interval } = req.query;
  if (!planId) return res.status(400).json({ message: 'planId required' });
  const result = await billing.previewUpgrade(req.user.id, planId, interval || 'monthly');
  res.json(result);
});

// Returns provider-specific checkout data.
// Response always includes `provider` so the frontend renders the right UI.
router.post('/checkout', billingWriteLimiter, async (req, res) => {
  const { planId, interval, couponId, couponCode } = req.body;
  // Every coupon is fully re-validated here, whether the client sent a code
  // or an id — a couponId from the client is never trusted on its own.
  let resolvedCouponId = null;
  if (couponId || couponCode) {
    try {
      const { coupon } = await validateCoupon({
        couponId: couponId || null,
        code: couponCode || null,
        userId: req.user._id,
        planId,
      });
      resolvedCouponId = coupon._id;
    } catch (err) {
      return res.status(err.status || 400).json({ message: err.message });
    }
  }
  const result = await billing.createCheckoutSession(req.user.id, planId, interval, resolvedCouponId);
  res.json(result);
});

// Unified confirm — accepts whatever data the active provider's UI returns.
// Stripe:   { paymentIntentId }
// Razorpay: { paymentId, subscriptionId, signature }
router.post('/confirm', async (req, res) => {
  const sub = await billing.confirm(req.user.id, req.body);
  res.json(sub || { status: 'ok' });
});

router.post('/cancel', async (req, res) => {
  const result = await billing.cancelSubscription(req.user.id);
  res.json(result);
});

router.post('/resume', async (req, res) => {
  const result = await billing.resumeSubscription(req.user.id);
  res.json(result);
});

// Retry a failed renewal — pays the open invoice with the saved card, or
// returns a hosted invoice URL so the customer can pay with another card
router.post('/retry-payment', billingWriteLimiter, async (req, res) => {
  const result = await billing.retryPayment(req.user.id);
  res.json(result);
});

// Cancel a scheduled plan change (downgrade)
router.post('/cancel-plan-change', async (req, res) => {
  const result = await billing.cancelPlanChange(req.user.id);
  res.json(result);
});

// Reactivate a cancelled subscription (returns same shape as /checkout)
router.post('/reactivate', billingWriteLimiter, async (req, res) => {
  const result = await billing.reactivateSubscription(req.user.id);
  res.json(result);
});

// Stripe billing portal — update card, download invoices, manage subscription
router.get('/portal', async (req, res) => {
  const result = await billing.getPortalUrl(req.user.id);
  if (!result) return res.status(404).json({ message: 'Portal not available for this provider' });
  res.json(result);
});

router.get('/payment-methods', async (req, res) => {
  const methods = await billing.getPaymentMethods(req.user.id);
  res.json(methods);
});

router.get('/payments', async (req, res) => {
  const payments = await billing.getPayments(req.user.id);
  res.json(payments);
});

// Validate a coupon specifically for credit top-up (server-side discount calculation)
// £1 = 1,800 credits (£10 = 18,000). Top-ups are priced for FULL burn —
// unlike plans, top-up buyers have already run out and will use ~100% of
// what they buy. 1,800/£ locks in ~30% margin at current Gemini Flash rates.
const CREDITS_PER_DOLLAR = 1800;
const MIN_PURCHASE = 10;         // minimum £10
const MAX_PURCHASE = 1000;       // £ ceiling per top-up — quote AND charge use this

router.post('/validate-credit-coupon', couponLimiter, async (req, res) => {
  const { code, amount } = req.body;
  if (!code) return res.status(400).json({ message: 'code required' });

  // Same clamp as /buy-credits — an uncapped quote promised credits the
  // charge path would never grant.
  const basePrice = Math.min(Math.max(MIN_PURCHASE, Number(amount) || 50), MAX_PURCHASE);

  // Same validation + discount math as the charge path (buyCredits) — the
  // old inline copy skipped the cent re-rounding, so the quoted credits
  // could disagree with the credits actually granted by the webhook.
  const { coupon } = await validateCoupon({ code, userId: req.user._id, forTopUp: true });
  const { discountAmount, finalPrice } = computeDiscount(coupon, basePrice);
  const credits = Math.floor(finalPrice * CREDITS_PER_DOLLAR);

  res.json({ valid: true, code: coupon.code, description: coupon.description, type: coupon.type, value: coupon.value, originalPrice: basePrice, discountAmount, finalPrice, credits });
});

// One-time credit top-up — dynamic amount, returns a Stripe checkout URL
router.post('/buy-credits', billingWriteLimiter, async (req, res) => {
  const { couponCode, amount } = req.body;
  const dollars = Math.min(Math.max(MIN_PURCHASE, Number(amount) || 50), MAX_PURCHASE);
  const result = await billing.buyCredits(req.user.id, couponCode || null, dollars);
  res.json(result);
});

// Validate a coupon code server-side and return discount info
router.post('/validate-coupon', couponLimiter, async (req, res) => {
  const { code, planId } = req.body;
  if (!code || !planId) return res.status(400).json({ message: 'code and planId required' });

  const { Plan } = require('@augnovo/db');
  const plan = await Plan.findById(planId).lean();
  if (!plan) return res.status(404).json({ message: 'Plan not found' });

  // Single source of truth — same validation + rounding as the checkout path
  const { coupon } = await validateCoupon({ code, userId: req.user._id, planId });
  const { discountAmount, finalPrice } = computeDiscount(coupon, plan.price);

  res.json({
    valid: true,
    couponId: coupon._id,
    code: coupon.code,
    description: coupon.description,
    type: coupon.type,
    value: coupon.value,
    originalPrice: plan.price,
    discountAmount,
    finalPrice,
  });
});

router.get('/token-usage', async (req, res) => {
  const userId = req.user._id;

  // Current monthly usage window — billing-period anchored, stepped monthly
  // inside yearly periods (same window the credit limiter enforces).
  const sub = await Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] } }).lean();
  const periodStart = monthlyWindowStart(sub);

  const [monthlyTotal, perBot] = await Promise.all([
    TokenUsage.aggregate([
      { $match: { user: userId, createdAt: { $gte: periodStart } } },
      { $group: { _id: null, input: { $sum: '$inputTokens' }, output: { $sum: '$outputTokens' }, total: { $sum: '$totalTokens' }, credits: { $sum: '$credits' }, count: { $sum: 1 } } },
    ]),
    TokenUsage.aggregate([
      { $match: { user: userId, createdAt: { $gte: periodStart } } },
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
      input: monthlyTotal[0]?.input || 0, output: monthlyTotal[0]?.output || 0,
      total: monthlyTotal[0]?.total || 0, credits: monthlyTotal[0]?.credits || 0,
      requests: monthlyTotal[0]?.count || 0,
    },
    perBot: perBot.map(b => ({
      botId: b._id, botName: botMap[b._id?.toString()] || 'Deleted bot',
      total: b.total, credits: b.credits, requests: b.count,
      deleted: !botMap[b._id?.toString()],
    })),
  });
});

module.exports = router;

// Webhook — raw body required for signature verification by all providers
module.exports.webhookHandler = async (req, res) => {
  const signature = req.headers['stripe-signature'] || req.headers['x-razorpay-signature'] || '';
  try {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body));
    await billing.handleWebhook(raw, signature);
    res.json({ received: true });
  } catch (err) {
    console.error(`[webhook:${billing.name}] error:`, err.message);
    res.status(err.status || 400).send(err.message);
  }
};
