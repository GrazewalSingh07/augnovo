/**
 * Enterprise billing service.
 *
 * Handles:
 *  - Assigning enterprise plan to a user (creates Stripe subscription with metered add-ons)
 *  - Reporting metered usage overages to Stripe at period end
 *  - Fetching invoices for internal dashboard
 *  - Manual invoice line items
 */

const Stripe = require('stripe');
const { User, Plan, Subscription, Bot, Document, TokenUsage } = require('@augnovo/db');
const { STRIPE_SECRET_KEY, DASHBOARD_URL } = require('../config');
const { sendEmail } = require('../utils/email');

const stripe = STRIPE_SECRET_KEY ? new Stripe(STRIPE_SECRET_KEY) : null;

// ── Get effective limits for an enterprise subscription ───────────────────────
const getEffectiveLimits = (sub, plan) => ({
  bots:      sub.enterprise?.customBotLimit      ?? plan.limits?.bots ?? 36,
  credits:   sub.enterprise?.customCreditLimit   ?? plan.limits?.creditsPerMonth ?? 5000000,
  storageMB: sub.enterprise?.customStorageMBLimit ?? plan.limits?.storageMB ?? 51200,
  team:      sub.enterprise?.customTeamLimit     ?? plan.limits?.teamMembers ?? 999999,
});

// ── Compute current usage for a user ─────────────────────────────────────────
const computeUsage = async (userId, sub) => {
  const periodStart = sub.currentPeriodStart || new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  const [botCount, tokenAgg, docsAgg] = await Promise.all([
    Bot.countDocuments({ owner: userId, deletedAt: null }),
    TokenUsage.aggregate([
      { $match: { user: userId, createdAt: { $gte: periodStart } } },
      { $group: { _id: null, credits: { $sum: '$credits' }, cost: { $sum: '$estimatedCostUsd' } } },
    ]),
    Document.aggregate([
      { $match: { bot: { $in: await Bot.distinct('_id', { owner: userId }) } } },
      { $group: { _id: null, totalBytes: { $sum: '$size' } } },
    ]),
  ]);

  return {
    bots:       botCount,
    credits:    tokenAgg[0]?.credits || 0,
    storageMB:  Math.ceil((docsAgg[0]?.totalBytes || 0) / (1024 * 1024)),
    costUsd:    tokenAgg[0]?.cost || 0,
  };
};

// ── Assign enterprise plan to a user (called from internal dashboard) ─────────
const assignEnterprise = async (targetUserId, adminUserId, options = {}) => {
  if (!stripe) throw new Error('Stripe not configured');

  const [user, plan] = await Promise.all([
    User.findById(targetUserId),
    Plan.findOne({ slug: 'enterprise' }),
  ]);
  if (!user) throw new Error('User not found');
  if (!plan) throw new Error('Enterprise plan not seeded');
  if (!plan.stripe?.monthlyPriceId) throw new Error('Enterprise Stripe price not configured — run the plan seed first');

  // Find or create Stripe customer
  let customerId = user.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({ email: user.email, name: user.name, metadata: { userId: targetUserId.toString() } });
    customerId = customer.id;
    user.stripeCustomerId = customerId;
    await user.save();
  }

  // Cancel any existing active subscription
  const existing = await Subscription.findOne({ user: targetUserId, status: 'active' });
  if (existing?.stripe?.subscriptionId) {
    try { await stripe.subscriptions.cancel(existing.stripe.subscriptionId); } catch {}
    existing.status = 'cancelled';
    existing.cancelledAt = new Date();
    await existing.save();
  }

  // Build subscription items — platform fee + metered overages
  const items = [{ price: plan.stripe.monthlyPriceId }];
  if (plan.stripe.tokenOveragePriceId)   items.push({ price: plan.stripe.tokenOveragePriceId });
  if (plan.stripe.storageOveragePriceId) items.push({ price: plan.stripe.storageOveragePriceId });
  if (plan.stripe.botOveragePriceId)     items.push({ price: plan.stripe.botOveragePriceId });

  const stripeSub = await stripe.subscriptions.create({
    customer: customerId,
    items,
    payment_behavior: 'default_incomplete',
    payment_settings: { save_default_payment_method: 'on_subscription' },
    expand: ['latest_invoice.payment_intent'],
    metadata: { userId: targetUserId.toString(), planId: plan._id.toString(), type: 'enterprise' },
  });

  // Map item IDs back
  const itemMap = {};
  stripeSub.items.data.forEach(item => {
    if (item.price.id === plan.stripe.monthlyPriceId)       itemMap.platformItemId     = item.id;
    if (item.price.id === plan.stripe.tokenOveragePriceId)   itemMap.tokenItemId        = item.id;
    if (item.price.id === plan.stripe.storageOveragePriceId) itemMap.storageItemId      = item.id;
    if (item.price.id === plan.stripe.botOveragePriceId)     itemMap.botItemId          = item.id;
  });

  // Create subscription in our DB
  const sub = await Subscription.create({
    user: targetUserId,
    plan: plan._id,
    status: 'active',
    interval: 'monthly',
    stripe: { subscriptionId: stripeSub.id, customerId },
    currentPeriodStart: new Date(stripeSub.current_period_start * 1000),
    currentPeriodEnd:   new Date(stripeSub.current_period_end   * 1000),
    enterprise: {
      ...itemMap,
      customBotLimit:       options.customBotLimit       ?? null,
      customCreditLimit:    options.customCreditLimit    ?? null,
      customStorageMBLimit: options.customStorageMBLimit ?? null,
      customTeamLimit:      options.customTeamLimit      ?? null,
      tokenRatePer1KCredits: options.tokenRatePer1KCredits ?? null,
      storageRatePerGB:      options.storageRatePerGB      ?? null,
      botRatePerBot:         options.botRatePerBot          ?? null,
      notes:       options.notes       || '',
      assignedBy:  adminUserId,
      assignedAt:  new Date(),
    },
  });

  // Return clientSecret for card capture on frontend (if needed)
  return {
    subscriptionId: stripeSub.id,
    clientSecret: stripeSub.latest_invoice?.payment_intent?.client_secret || null,
    sub,
  };
};

// ── Report metered overages to Stripe ─────────────────────────────────────────
// Called at end of billing period (or by cron).
// Stripe will include these in the upcoming invoice automatically.
const reportOverages = async (subscriptionId) => {
  if (!stripe) return;

  const sub = await Subscription.findOne({ 'stripe.subscriptionId': subscriptionId }).populate('plan user');
  if (!sub || !sub.enterprise?.platformItemId) return;

  const plan = sub.plan;
  const limits = getEffectiveLimits(sub, plan);
  const usage = await computeUsage(sub.user._id, sub);

  const now = Math.floor(Date.now() / 1000);

  // Token overage
  const tokenOverage = Math.max(0, usage.credits - limits.credits);
  if (tokenOverage > 0 && sub.enterprise.tokenItemId) {
    const qty = Math.ceil(tokenOverage / 1000); // per 1K credits
    await stripe.subscriptionItems.createUsageRecord(sub.enterprise.tokenItemId, {
      quantity: qty, timestamp: now, action: 'set',
    });
    console.log(`[enterprise] ${sub.user.email}: token overage = ${qty}K credits`);
  }

  // Storage overage
  const storageOverageGB = Math.max(0, Math.ceil((usage.storageMB - limits.storageMB) / 1024));
  if (storageOverageGB > 0 && sub.enterprise.storageItemId) {
    await stripe.subscriptionItems.createUsageRecord(sub.enterprise.storageItemId, {
      quantity: storageOverageGB, timestamp: now, action: 'set',
    });
    console.log(`[enterprise] ${sub.user.email}: storage overage = ${storageOverageGB} GB`);
  }

  // Bot overage
  const botOverage = Math.max(0, usage.bots - limits.bots);
  if (botOverage > 0 && sub.enterprise.botItemId) {
    await stripe.subscriptionItems.createUsageRecord(sub.enterprise.botItemId, {
      quantity: botOverage, timestamp: now, action: 'set',
    });
    console.log(`[enterprise] ${sub.user.email}: bot overage = ${botOverage} extra bots`);
  }

  return { tokenOverage, storageOverageGB, botOverage, usage, limits };
};

// ── Get invoices for a user ───────────────────────────────────────────────────
const getInvoices = async (userId) => {
  if (!stripe) return [];
  const user = await User.findById(userId);
  if (!user?.stripeCustomerId) return [];
  const invoices = await stripe.invoices.list({ customer: user.stripeCustomerId, limit: 24 });
  return invoices.data.map(inv => ({
    id:           inv.id,
    number:       inv.number,
    status:       inv.status,
    amount:       inv.amount_paid || inv.amount_due,
    currency:     inv.currency,
    periodStart:  new Date(inv.period_start * 1000),
    periodEnd:    new Date(inv.period_end   * 1000),
    pdfUrl:       inv.invoice_pdf,
    hostedUrl:    inv.hosted_invoice_url,
    createdAt:    new Date(inv.created * 1000),
    lines:        inv.lines?.data?.map(l => ({ description: l.description, amount: l.amount, quantity: l.quantity })) || [],
  }));
};

// ── Create a manual invoice line item (e.g. one-off services) ────────────────
const addInvoiceItem = async (userId, { description, amountGBP }) => {
  if (!stripe) throw new Error('Stripe not configured');
  const user = await User.findById(userId);
  if (!user?.stripeCustomerId) throw new Error('User has no Stripe customer');
  await stripe.invoiceItems.create({
    customer: user.stripeCustomerId,
    amount:   Math.round(amountGBP * 100),
    currency: 'gbp',
    description,
  });
};

// ── Get enterprise dashboard summary for a user ───────────────────────────────
const getSummary = async (userId) => {
  const sub = await Subscription.findOne({ user: userId, status: 'active' }).populate('plan');
  if (!sub) return null;

  const plan = sub.plan;
  const limits = getEffectiveLimits(sub, plan);
  const usage  = await computeUsage(userId, sub);

  const overageRates = {
    tokenRatePer1KCredits: sub.enterprise?.tokenRatePer1KCredits ?? plan.overage?.tokenRatePer1KCredits ?? 0.01,
    storageRatePerGB:      sub.enterprise?.storageRatePerGB      ?? plan.overage?.storageRatePerGB      ?? 0.50,
    botRatePerBot:         sub.enterprise?.botRatePerBot         ?? plan.overage?.botRatePerBot          ?? 15.00,
  };

  const tokenOverageCredits  = Math.max(0, usage.credits - limits.credits);
  const storageOverageGB     = Math.max(0, Math.ceil((usage.storageMB - limits.storageMB) / 1024));
  const botOverage           = Math.max(0, usage.bots - limits.bots);

  const estimatedOverage = (
    (tokenOverageCredits / 1000) * overageRates.tokenRatePer1KCredits +
    storageOverageGB              * overageRates.storageRatePerGB +
    botOverage                    * overageRates.botRatePerBot
  );

  return {
    plan:    { name: plan.name, price: plan.price, slug: plan.slug },
    limits,
    usage,
    overages:         { tokenOverageCredits, storageOverageGB, botOverage },
    estimatedOverage: Math.round(estimatedOverage * 100) / 100,
    overageRates,
    currentPeriodStart: sub.currentPeriodStart,
    currentPeriodEnd:   sub.currentPeriodEnd,
    enterprise:         sub.enterprise,
  };
};

module.exports = { assignEnterprise, reportOverages, getInvoices, addInvoiceItem, getSummary, computeUsage, getEffectiveLimits };
