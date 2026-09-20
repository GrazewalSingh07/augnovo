const express = require('express');
const Stripe = require('stripe');
const { Subscription, Plan, User } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { STRIPE_SECRET_KEY } = require('../config');

const router = express.Router();
router.use(protect);

const getStripe = () => {
  if (!STRIPE_SECRET_KEY) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
  return new Stripe(STRIPE_SECRET_KEY);
};

// List subscriptions
router.get('/', async (req, res) => {
  const { status, page = 1, limit = 25 } = req.query;
  const filter = status ? { status } : {};
  const [data, total] = await Promise.all([
    Subscription.find(filter).populate('user', 'name email').populate('plan', 'name slug price isEnterprise')
      .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(Number(limit)).lean(),
    Subscription.countDocuments(filter),
  ]);
  res.json({ data, total, page: Number(page), pages: Math.ceil(total / limit) });
});

// Assign a plan to a user.
//
// Enterprise plans: creates a REAL Stripe subscription with
// collection_method 'send_invoice' — Stripe emails the customer a monthly
// invoice for the platform fee (plan.price), and the main backend's daily
// usage cron adds metered token charges (plan.tokenRate £/1M) to it. No card
// or customer-facing checkout needed.
//
// Non-enterprise plans: a comp/manual DB-only subscription with an
// interval-based period (no Stripe billing, does not auto-renew).
router.post('/', async (req, res) => {
  const { userId, planId, interval = 'monthly' } = req.body;
  if (!userId || !planId) return res.status(400).json({ message: 'userId and planId required' });
  if (!['monthly', 'yearly'].includes(interval)) return res.status(400).json({ message: 'interval must be monthly or yearly' });

  const [user, plan] = await Promise.all([User.findById(userId), Plan.findById(planId)]);
  if (!user) return res.status(404).json({ message: 'User not found' });
  if (!plan) return res.status(404).json({ message: 'Plan not found' });

  // Cancel any live subscription first — in Stripe too, so nobody keeps
  // getting billed for the plan being replaced.
  const live = await Subscription.find({ user: userId, status: { $in: ['active', 'past_due', 'trialing'] } });
  for (const s of live) {
    if (s.stripe?.subscriptionId && STRIPE_SECRET_KEY) {
      try {
        await getStripe().subscriptions.cancel(s.stripe.subscriptionId);
      } catch (err) {
        if (err?.code !== 'resource_missing') {
          return res.status(502).json({ message: `Could not cancel existing Stripe subscription: ${err.message}` });
        }
      }
    }
    s.status = 'cancelled';
    s.cancelledAt = new Date();
    await s.save();
  }

  if (plan.isEnterprise) {
    // Enterprise bills monthly by design: platform fee + usage overage on one
    // monthly invoice. Yearly would hide a 20% discount on the fee and defer
    // usage billing for up to a year.
    if (interval !== 'monthly') {
      return res.status(400).json({ message: 'Enterprise plans bill monthly (platform fee + usage) — choose Monthly' });
    }
    const stripe = getStripe();
    const priceId = plan.stripe?.monthlyPriceId;
    if (!priceId) {
      return res.status(400).json({ message: 'This enterprise plan has no Stripe price — set a platform fee (price > 0) when creating it' });
    }

    let customerId = user.stripeCustomerId;
    if (customerId) {
      try { await stripe.customers.retrieve(customerId); } catch { customerId = null; }
    }
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email, name: user.name, metadata: { userId: userId.toString() },
      });
      customerId = customer.id;
      await User.findByIdAndUpdate(userId, { stripeCustomerId: customerId });
    }

    const stripeSub = await stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: priceId }],
      collection_method: 'send_invoice',
      days_until_due: 7,
      metadata: { userId: userId.toString(), planId: planId.toString(), interval },
      expand: ['latest_invoice'],
    });

    // Stripe leaves send_invoice invoices in DRAFT for ~1h before finalizing
    // and emailing (and never emails customers in test mode). Finalize + send
    // NOW, and back it up with our own branded email carrying the pay link.
    let hostedInvoiceUrl = null;
    try {
      let inv = stripeSub.latest_invoice;
      if (inv && inv.status === 'draft') inv = await stripe.invoices.finalizeInvoice(inv.id);
      if (inv && inv.status === 'open') inv = await stripe.invoices.sendInvoice(inv.id);
      hostedInvoiceUrl = inv?.hosted_invoice_url || null;
    } catch (err) {
      console.error('[subscriptions] invoice finalize/send failed:', err.message);
    }

    try {
      const { sendBrandedEmail, escapeHtml } = require('../utils/email');
      await sendBrandedEmail({
        to: user.email,
        subject: `Your ${plan.name} plan is active — invoice for £${plan.price}`,
        preheader: `Your ${plan.name} plan is active. Your first invoice (£${plan.price}) is ready.`,
        heading: `Welcome to ${escapeHtml(plan.name)}`,
        intro: `Hi ${escapeHtml(user.name || 'there')}, your ${escapeHtml(plan.name)} plan is now active. Your first invoice of <strong>£${plan.price}</strong> is due within 7 days — pay securely via the button below.`,
        cta: hostedInvoiceUrl ? { label: 'View & pay invoice', url: hostedInvoiceUrl } : { label: 'Open billing', url: 'https://app.augnovo.com/billing' },
        bodyHtml: `<p style="margin:0;color:#7c79a0;font-size:12px;">Each month you'll receive an invoice for the platform fee plus any usage beyond your included credits.</p>`,
        footerNote: 'You received this email about billing on your Augnovo account.',
      });
    } catch (err) {
      console.error('[subscriptions] welcome email failed:', err.message);
    }

    // Upsert by Stripe id — the main backend's webhook may have already
    // created the local doc from customer.subscription.created.
    const sub = await Subscription.findOneAndUpdate(
      { 'stripe.subscriptionId': stripeSub.id },
      {
        user: userId,
        plan: planId,
        status: 'active',
        interval,
        stripe: { subscriptionId: stripeSub.id, customerId },
        // Newer Stripe API versions expose periods on the item, not the sub
        currentPeriodStart: new Date((stripeSub.current_period_start ?? stripeSub.items?.data?.[0]?.current_period_start) * 1000 || Date.now()),
        currentPeriodEnd: (stripeSub.current_period_end ?? stripeSub.items?.data?.[0]?.current_period_end)
          ? new Date((stripeSub.current_period_end ?? stripeSub.items?.data?.[0]?.current_period_end) * 1000)
          : null,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    return res.status(201).json(sub);
  }

  // Manual / comp assignment — no Stripe billing, fixed period
  const days = interval === 'yearly' ? 365 : 30;
  const sub = await Subscription.create({
    user: userId,
    plan: planId,
    status: 'active',
    interval,
    currentPeriodStart: new Date(),
    currentPeriodEnd: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
  });
  res.status(201).json(sub);
});

// Cancel subscription — cancels in Stripe too when linked. For enterprise,
// the main backend's subscription-deleted webhook issues the final usage
// invoice automatically.
router.post('/:id/cancel', async (req, res) => {
  const sub = await Subscription.findById(req.params.id);
  if (!sub) return res.status(404).json({ message: 'Subscription not found' });

  if (sub.stripe?.subscriptionId && STRIPE_SECRET_KEY) {
    try {
      await getStripe().subscriptions.cancel(sub.stripe.subscriptionId);
    } catch (err) {
      if (err?.code !== 'resource_missing') {
        return res.status(502).json({ message: `Stripe cancel failed: ${err.message}` });
      }
    }
  }

  sub.status = 'cancelled';
  sub.cancelledAt = new Date();
  await sub.save();
  res.json(sub);
});

// Change plan — only for manual (non-Stripe) subscriptions. Stripe-linked
// subscriptions must be re-assigned so billing follows the plan.
router.put('/:id/change-plan', async (req, res) => {
  const { planId } = req.body;
  const sub = await Subscription.findById(req.params.id);
  if (!sub) return res.status(404).json({ message: 'Subscription not found' });
  if (sub.stripe?.subscriptionId) {
    return res.status(400).json({ message: 'This subscription is billed by Stripe — assign the new plan to the user instead' });
  }
  sub.plan = planId;
  await sub.save();
  await sub.populate('plan', 'name slug price');
  res.json(sub);
});

module.exports = router;
