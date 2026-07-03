const Stripe = require('stripe');
const { Plan, Subscription, Payment, User, Bot, Message } = require('@augnovo/db');
const { STRIPE_SECRET_KEY, DASHBOARD_URL } = require('../config');

const stripe = STRIPE_SECRET_KEY ? new Stripe(STRIPE_SECRET_KEY) : null;

const getPlans = async () => {
  return Plan.find({ isActive: true }).sort({ sortOrder: 1 }).lean();
};

const getSubscription = async (userId) => {
  const sub = await Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] } })
    .populate('plan')
    .lean();

  if (!sub) return null;

  // Get usage stats
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [botCount, messageCount] = await Promise.all([
    Bot.countDocuments({ owner: userId }),
    Message.countDocuments({
      bot: { $in: await Bot.find({ owner: userId }).distinct('_id') },
      role: 'user',
      createdAt: { $gte: monthStart },
    }),
  ]);

  // Check if cancellation is pending
  let cancelAtPeriodEnd = false;
  if (sub.stripe?.subscriptionId && stripe) {
    try {
      const stripeSub = await stripe.subscriptions.retrieve(sub.stripe.subscriptionId);
      cancelAtPeriodEnd = stripeSub.cancel_at_period_end;
    } catch {}
  }

  return {
    ...sub,
    cancelAtPeriodEnd,
    usage: {
      bots: botCount,
      messagesThisMonth: messageCount,
    },
  };
};

const createCheckoutSession = async (userId, planId, interval = 'monthly') => {
  if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });

  const user = await User.findById(userId);
  const plan = await Plan.findById(planId);
  if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404 });
  if (plan.isFree) throw Object.assign(new Error('Cannot checkout free plan'), { status: 400 });

  const priceId = interval === 'yearly' ? plan.stripe.yearlyPriceId : plan.stripe.monthlyPriceId;
  if (!priceId) throw Object.assign(new Error('Stripe price not configured for this plan'), { status: 400 });

  const planData = { name: plan.name, price: plan.price, limits: plan.limits, features: plan.features };

  // Check if user already has an active Stripe subscription — upgrade in place
  const activeSub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
  if (activeSub?.stripe?.subscriptionId) {
    const stripeSub = await stripe.subscriptions.retrieve(activeSub.stripe.subscriptionId);
    const updated = await stripe.subscriptions.update(stripeSub.id, {
      items: [{ id: stripeSub.items.data[0].id, price: priceId }],
      proration_behavior: 'create_prorations',
      metadata: { userId: userId.toString(), planId: planId.toString() },
    });

    activeSub.plan = planId;
    activeSub.currentPeriodStart = new Date(updated.current_period_start * 1000);
    activeSub.currentPeriodEnd = new Date(updated.current_period_end * 1000);
    await activeSub.save();

    return { upgraded: true, plan: planData };
  }

  // Find or create Stripe customer
  let customerId;
  const anySub = await Subscription.findOne({ user: userId, 'stripe.customerId': { $ne: null } });
  if (anySub?.stripe?.customerId) {
    customerId = anySub.stripe.customerId;
  } else {
    const customer = await stripe.customers.create({
      email: user.email,
      name: user.name,
      metadata: { userId: userId.toString() },
    });
    customerId = customer.id;
  }

  // New subscription — collect payment
  const subscription = await stripe.subscriptions.create({
    customer: customerId,
    items: [{ price: priceId }],
    payment_behavior: 'default_incomplete',
    payment_settings: { save_default_payment_method: 'on_subscription' },
    expand: ['latest_invoice.payment_intent'],
    metadata: { userId: userId.toString(), planId: planId.toString() },
  });

  return {
    subscriptionId: subscription.id,
    clientSecret: subscription.latest_invoice.payment_intent.client_secret,
    plan: planData,
  };
};

const cancelSubscription = async (userId) => {
  if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });

  const sub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
  if (!sub) throw Object.assign(new Error('No active subscription found'), { status: 404 });

  // Cancel at period end so user keeps access until billing cycle ends
  await stripe.subscriptions.update(sub.stripe.subscriptionId, { cancel_at_period_end: true });

  return { message: 'Subscription will cancel at end of billing period', cancelAt: sub.currentPeriodEnd };
};

const resumeSubscription = async (userId) => {
  if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });

  const sub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
  if (!sub) throw Object.assign(new Error('No active subscription found'), { status: 404 });

  await stripe.subscriptions.update(sub.stripe.subscriptionId, { cancel_at_period_end: false });

  return { message: 'Subscription resumed' };
};

const getPaymentMethods = async (userId) => {
  if (!stripe) return [];

  const sub = await Subscription.findOne({ user: userId, 'stripe.customerId': { $ne: null } });
  if (!sub?.stripe?.customerId) return [];

  const methods = await stripe.paymentMethods.list({ customer: sub.stripe.customerId, type: 'card' });
  return methods.data.map(m => ({
    id: m.id,
    brand: m.card.brand,
    last4: m.card.last4,
    expMonth: m.card.exp_month,
    expYear: m.card.exp_year,
    isDefault: false,
  }));
};

const confirmSubscription = async (userId, paymentIntentId) => {
  if (!stripe) return;

  // Get the payment intent to find the subscription
  const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
  if (!pi?.invoice) return;

  const invoice = await stripe.invoices.retrieve(pi.invoice);
  if (!invoice?.subscription) return;

  const stripeSub = await stripe.subscriptions.retrieve(invoice.subscription);
  const { planId } = stripeSub.metadata || {};

  // Check if we already have this subscription in DB
  const existing = await Subscription.findOne({ 'stripe.subscriptionId': stripeSub.id });
  if (existing) {
    // Just update status
    existing.status = 'active';
    existing.currentPeriodStart = new Date(stripeSub.current_period_start * 1000);
    existing.currentPeriodEnd = new Date(stripeSub.current_period_end * 1000);
    await existing.save();
    return existing;
  }

  // Cancel old subscriptions
  await Subscription.updateMany(
    { user: userId, status: 'active' },
    { status: 'cancelled', cancelledAt: new Date() },
  );

  // Create new
  const sub = await Subscription.create({
    user: userId,
    plan: planId || null,
    status: 'active',
    stripe: {
      subscriptionId: stripeSub.id,
      customerId: stripeSub.customer,
    },
    currentPeriodStart: new Date(stripeSub.current_period_start * 1000),
    currentPeriodEnd: new Date(stripeSub.current_period_end * 1000),
  });

  // Record payment
  await Payment.create({
    user: userId,
    subscription: sub._id,
    amount: pi.amount,
    currency: pi.currency,
    status: 'succeeded',
    stripe: { paymentIntentId: pi.id, invoiceId: invoice.id },
    description: `Subscription to ${stripeSub.items?.data?.[0]?.price?.nickname || 'plan'}`,
  });

  return sub;
};

const getPayments = async (userId) => {
  const payments = await Payment.find({ user: userId }).sort({ createdAt: -1 }).limit(20).lean();

  // Attach invoice PDF URLs from Stripe
  if (stripe) {
    for (const p of payments) {
      if (p.stripe?.invoiceId) {
        try {
          const invoice = await stripe.invoices.retrieve(p.stripe.invoiceId);
          p.invoiceUrl = invoice.invoice_pdf || null;
        } catch {}
      }
    }
  }

  return payments;
};

// Stripe webhook handlers
const handleWebhook = async (event) => {
  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
      await handleSubscriptionUpdated(event.data.object);
      break;
    case 'customer.subscription.deleted':
      await handleSubscriptionDeleted(event.data.object);
      break;
    case 'invoice.payment_succeeded':
      await handlePaymentSucceeded(event.data.object);
      break;
    case 'invoice.payment_failed':
      await handlePaymentFailed(event.data.object);
      break;
  }
};

const handleSubscriptionUpdated = async (subscription) => {
  const { userId, planId } = subscription.metadata || {};

  // Find existing or create new DB subscription
  let sub = await Subscription.findOne({ 'stripe.subscriptionId': subscription.id });

  if (!sub && userId && planId && subscription.status === 'active') {
    // New subscription just became active — cancel old ones and create
    await Subscription.updateMany(
      { user: userId, status: 'active' },
      { status: 'cancelled', cancelledAt: new Date() },
    );
    sub = await Subscription.create({
      user: userId,
      plan: planId,
      status: 'active',
      stripe: {
        subscriptionId: subscription.id,
        customerId: subscription.customer,
      },
    });
  }

  if (!sub) return;

  sub.status = subscription.status === 'active' ? 'active'
    : subscription.status === 'past_due' ? 'past_due'
    : subscription.status === 'trialing' ? 'trialing'
    : subscription.status === 'incomplete' ? 'active' // still setting up
    : sub.status;
  sub.currentPeriodStart = new Date(subscription.current_period_start * 1000);
  sub.currentPeriodEnd = new Date(subscription.current_period_end * 1000);
  if (subscription.canceled_at) sub.cancelledAt = new Date(subscription.canceled_at * 1000);
  await sub.save();
};

const handleSubscriptionDeleted = async (subscription) => {
  await Subscription.findOneAndUpdate(
    { 'stripe.subscriptionId': subscription.id },
    { status: 'cancelled', cancelledAt: new Date() },
  );
};

const handlePaymentSucceeded = async (invoice) => {
  const sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription });
  if (!sub) return;

  await Payment.create({
    user: sub.user,
    subscription: sub._id,
    amount: invoice.amount_paid,
    currency: invoice.currency,
    status: 'succeeded',
    stripe: {
      paymentIntentId: invoice.payment_intent,
      invoiceId: invoice.id,
    },
    description: `Payment for ${invoice.lines?.data?.[0]?.description || 'subscription'}`,
  });
};

const handlePaymentFailed = async (invoice) => {
  const sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription });
  if (!sub) return;

  await Payment.create({
    user: sub.user,
    subscription: sub._id,
    amount: invoice.amount_due,
    currency: invoice.currency,
    status: 'failed',
    stripe: {
      paymentIntentId: invoice.payment_intent,
      invoiceId: invoice.id,
    },
    description: 'Payment failed',
  });
};

module.exports = { getPlans, getSubscription, createCheckoutSession, confirmSubscription, cancelSubscription, resumeSubscription, getPaymentMethods, getPayments, handleWebhook };

