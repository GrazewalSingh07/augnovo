const Stripe = require('stripe');
const { Plan, Subscription, Payment, User, Bot, Message } = require('@augnovo/db');
const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } = require('../config');

const stripe = STRIPE_SECRET_KEY ? new Stripe(STRIPE_SECRET_KEY) : null;

// ── Plans ─────────────────────────────────────────────────────────────────────

const getPlans = async () => Plan.find({ isActive: true }).sort({ sortOrder: 1 }).lean();

// ── Subscription ──────────────────────────────────────────────────────────────

const getSubscription = async (userId) => {
  const sub = await Subscription.findOne({
    user: userId,
    status: { $in: ['active', 'trialing', 'past_due'] },
  }).populate('plan').lean();

  if (!sub) return null;

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [botCount, messageCount] = await Promise.all([
    Bot.countDocuments({ owner: userId }),
    Message.countDocuments({
      bot: { $in: await Bot.find({ owner: userId }).distinct('_id') },
      role: 'user',
      createdAt: { $gte: monthStart },
    }),
  ]);

  // Sync live cancel_at_period_end from Stripe
  let cancelAtPeriodEnd = sub.cancelAtPeriodEnd || false;
  if (sub.stripe?.subscriptionId && stripe) {
    try {
      const stripeSub = await stripe.subscriptions.retrieve(sub.stripe.subscriptionId);
      cancelAtPeriodEnd = stripeSub.cancel_at_period_end;
      if (['canceled', 'incomplete_expired'].includes(stripeSub.status)) {
        await Subscription.findByIdAndUpdate(sub._id, { status: 'cancelled', cancelledAt: new Date() });
        return null;
      }
    } catch (err) {
      if (err.code === 'resource_missing') {
        await Subscription.findByIdAndUpdate(sub._id, { status: 'cancelled', cancelledAt: new Date() });
        return null;
      }
    }
  }

  return { ...sub, cancelAtPeriodEnd, usage: { bots: botCount, messagesThisMonth: messageCount } };
};

// ── Checkout — creates a Stripe subscription + returns clientSecret ────────────

const createCheckoutSession = async (userId, planId, interval = 'monthly') => {
  if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });

  const [user, plan] = await Promise.all([User.findById(userId), Plan.findById(planId)]);
  if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404 });
  if (plan.isFree) throw Object.assign(new Error('Cannot checkout free plan'), { status: 400 });

  const priceId = interval === 'yearly' ? plan.stripe?.yearlyPriceId : plan.stripe?.monthlyPriceId;
  if (!priceId) throw Object.assign(new Error('Stripe price not configured for this plan'), { status: 400 });

  const planData = { name: plan.name, price: plan.price, limits: plan.limits, features: plan.features };
  const currentSub = await Subscription.findOne({ user: userId, status: 'active' })
    .populate('plan', 'name price').lean();
  const currentPlan = currentSub?.plan ? { name: currentSub.plan.name, price: currentSub.plan.price } : null;

  // Find or create Stripe customer — persist on User to avoid duplicates on abandoned checkouts
  let customerId = user.stripeCustomerId;
  if (customerId) {
    try { await stripe.customers.retrieve(customerId); }
    catch { customerId = null; }
  }
  if (!customerId) {
    const legacySub = await Subscription.findOne({ user: userId, 'stripe.customerId': { $ne: null } });
    if (legacySub?.stripe?.customerId) {
      try { await stripe.customers.retrieve(legacySub.stripe.customerId); customerId = legacySub.stripe.customerId; }
      catch {}
    }
  }
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: user.email,
      name: user.name,
      metadata: { userId: userId.toString() },
    });
    customerId = customer.id;
  }
  if (user.stripeCustomerId !== customerId) {
    await User.findByIdAndUpdate(userId, { stripeCustomerId: customerId });
  }

  // Cancel existing active Stripe subscription (upgrade path)
  const activeSub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
  if (activeSub?.stripe?.subscriptionId) {
    try { await stripe.subscriptions.cancel(activeSub.stripe.subscriptionId, { prorate: true }); } catch {}
    await Subscription.findByIdAndUpdate(activeSub._id, { status: 'cancelled', cancelledAt: new Date() });
  }

  const stripeSub = await stripe.subscriptions.create({
    customer: customerId,
    items: [{ price: priceId }],
    payment_behavior: 'default_incomplete',
    payment_settings: { save_default_payment_method: 'on_subscription' },
    expand: ['latest_invoice.payment_intent'],
    metadata: { userId: userId.toString(), planId: planId.toString(), interval },
  });

  return {
    subscriptionId: stripeSub.id,
    clientSecret: stripeSub.latest_invoice.payment_intent.client_secret,
    plan: planData,
    interval,
    currentPlan,
  };
};

// ── Confirm — called after Stripe redirects back with payment_intent ──────────

const confirmSubscription = async (userId, paymentIntentId) => {
  if (!stripe) return;

  const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
  if (!pi?.invoice) return;

  const invoice = await stripe.invoices.retrieve(pi.invoice);
  if (!invoice?.subscription) return;

  const stripeSub = await stripe.subscriptions.retrieve(invoice.subscription);
  const { planId, interval } = stripeSub.metadata || {};

  // Idempotency
  const existing = await Subscription.findOne({ 'stripe.subscriptionId': stripeSub.id });
  if (existing) {
    existing.status = 'active';
    existing.currentPeriodStart = new Date(stripeSub.current_period_start * 1000);
    existing.currentPeriodEnd = new Date(stripeSub.current_period_end * 1000);
    await existing.save();
    return existing;
  }

  await Subscription.updateMany({ user: userId, status: 'active' }, { status: 'cancelled', cancelledAt: new Date() });

  const sub = await Subscription.create({
    user: userId,
    plan: planId || null,
    status: 'active',
    interval: interval || 'monthly',
    stripe: { subscriptionId: stripeSub.id, customerId: stripeSub.customer },
    currentPeriodStart: new Date(stripeSub.current_period_start * 1000),
    currentPeriodEnd: new Date(stripeSub.current_period_end * 1000),
  });

  const plan = await Plan.findById(planId);
  await Payment.create({
    user: userId,
    subscription: sub._id,
    amount: pi.amount,
    amountUsd: plan?.price || 0,
    currency: pi.currency,
    status: 'succeeded',
    stripe: { paymentIntentId: pi.id, invoiceId: invoice.id },
    periodStart: sub.currentPeriodStart,
    periodEnd: sub.currentPeriodEnd,
    description: `${plan?.name || 'Plan'} — ${interval || 'monthly'} subscription (first payment)`,
  });

  return sub;
};

// ── Cancel ────────────────────────────────────────────────────────────────────

const cancelSubscription = async (userId) => {
  if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });

  const sub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
  if (!sub) throw Object.assign(new Error('No active subscription found'), { status: 404 });

  try {
    await stripe.subscriptions.update(sub.stripe.subscriptionId, { cancel_at_period_end: true });
  } catch {
    sub.status = 'cancelled';
    sub.cancelledAt = new Date();
    await sub.save();
    return { message: 'Subscription cancelled' };
  }

  sub.cancelAtPeriodEnd = true;
  await sub.save();
  return { message: 'Subscription will cancel at end of billing period', cancelAt: sub.currentPeriodEnd };
};

// ── Resume ────────────────────────────────────────────────────────────────────

const resumeSubscription = async (userId) => {
  if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });

  const sub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
  if (!sub) throw Object.assign(new Error('No active subscription found'), { status: 404 });

  await stripe.subscriptions.update(sub.stripe.subscriptionId, { cancel_at_period_end: false });
  sub.cancelAtPeriodEnd = false;
  await sub.save();
  return { message: 'Subscription resumed' };
};

// ── Payment methods ───────────────────────────────────────────────────────────

const getPaymentMethods = async (userId) => {
  if (!stripe) return [];
  const sub = await Subscription.findOne({ user: userId, 'stripe.customerId': { $ne: null } });
  if (!sub?.stripe?.customerId) return [];
  try {
    const methods = await stripe.paymentMethods.list({ customer: sub.stripe.customerId, type: 'card' });
    return methods.data.map(m => ({
      id: m.id, brand: m.card.brand, last4: m.card.last4,
      expMonth: m.card.exp_month, expYear: m.card.exp_year, isDefault: false,
    }));
  } catch { return []; }
};

// ── Payment history ───────────────────────────────────────────────────────────

const getPayments = async (userId) => {
  const payments = await Payment.find({ user: userId }).sort({ createdAt: -1 }).limit(20).lean();
  if (stripe) {
    for (const p of payments) {
      if (p.stripe?.invoiceId) {
        try {
          const inv = await stripe.invoices.retrieve(p.stripe.invoiceId);
          p.invoiceUrl = inv.invoice_pdf || null;
        } catch {}
      }
    }
  }
  return payments;
};

// ── Webhook ───────────────────────────────────────────────────────────────────

const handleWebhook = async (rawBody, signature) => {
  if (!stripe) return;
  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    throw Object.assign(new Error(`Webhook signature failed: ${err.message}`), { status: 400 });
  }

  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
      await onSubscriptionUpdated(event.data.object);
      break;
    case 'customer.subscription.deleted':
      await onSubscriptionDeleted(event.data.object);
      break;
    case 'invoice.payment_succeeded':
      await onPaymentSucceeded(event.data.object);
      break;
    case 'invoice.payment_failed':
      await onPaymentFailed(event.data.object);
      break;
  }
};

const onSubscriptionUpdated = async (stripeSub) => {
  const { userId, planId, interval } = stripeSub.metadata || {};
  let sub = await Subscription.findOne({ 'stripe.subscriptionId': stripeSub.id });

  if (!sub && userId && planId && ['active', 'trialing'].includes(stripeSub.status)) {
    await Subscription.updateMany({ user: userId, status: 'active' }, { status: 'cancelled', cancelledAt: new Date() });
    sub = await Subscription.create({
      user: userId,
      plan: planId,
      status: 'active',
      interval: interval || 'monthly',
      stripe: { subscriptionId: stripeSub.id, customerId: stripeSub.customer },
    });
  }
  if (!sub) return;

  sub.status = stripeSub.status === 'active' ? 'active'
    : stripeSub.status === 'past_due' ? 'past_due'
    : stripeSub.status === 'trialing' ? 'trialing'
    : stripeSub.status === 'incomplete' ? 'active'
    : sub.status;
  sub.cancelAtPeriodEnd = stripeSub.cancel_at_period_end;
  sub.currentPeriodStart = new Date(stripeSub.current_period_start * 1000);
  sub.currentPeriodEnd = new Date(stripeSub.current_period_end * 1000);
  if (stripeSub.canceled_at) sub.cancelledAt = new Date(stripeSub.canceled_at * 1000);
  await sub.save();
};

const onSubscriptionDeleted = async (stripeSub) => {
  await Subscription.findOneAndUpdate(
    { 'stripe.subscriptionId': stripeSub.id },
    { status: 'cancelled', cancelledAt: new Date() },
  );
};

const onPaymentSucceeded = async (invoice) => {
  // Skip the initial incomplete payment — confirmSubscription handles that
  if (!invoice.subscription || invoice.billing_reason === 'subscription_create') return;

  const sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription });
  if (!sub) return;

  // Idempotency
  const dupe = await Payment.findOne({ 'stripe.invoiceId': invoice.id });
  if (dupe) return;

  const stripeSub = await stripe.subscriptions.retrieve(invoice.subscription);
  const plan = await Plan.findById(sub.plan);

  await Payment.create({
    user: sub.user,
    subscription: sub._id,
    amount: invoice.amount_paid,
    amountUsd: plan?.price || 0,
    currency: invoice.currency,
    status: 'succeeded',
    stripe: { paymentIntentId: invoice.payment_intent, invoiceId: invoice.id },
    periodStart: new Date(stripeSub.current_period_start * 1000),
    periodEnd: new Date(stripeSub.current_period_end * 1000),
    description: `Subscription renewal — ${plan?.name || 'plan'}`,
  });
};

const onPaymentFailed = async (invoice) => {
  const sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription });
  if (!sub) return;

  const dupe = await Payment.findOne({ 'stripe.invoiceId': invoice.id });
  if (dupe) return;

  await Payment.create({
    user: sub.user,
    subscription: sub._id,
    amount: invoice.amount_due,
    currency: invoice.currency,
    status: 'failed',
    stripe: { paymentIntentId: invoice.payment_intent, invoiceId: invoice.id },
    description: 'Payment failed',
  });
};

module.exports = {
  getPlans, getSubscription, createCheckoutSession, confirmSubscription,
  cancelSubscription, resumeSubscription, getPaymentMethods, getPayments, handleWebhook,
};
