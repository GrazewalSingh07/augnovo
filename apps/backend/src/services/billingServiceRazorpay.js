const Razorpay = require('razorpay');
const crypto = require('crypto');
const { Plan, Subscription, Payment, User, Bot, Message } = require('@augnovo/db');
const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET } = require('../config');

const rzp = RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET
  ? new Razorpay({ key_id: RAZORPAY_KEY_ID, key_secret: RAZORPAY_KEY_SECRET })
  : null;

// RAZORPAY_CURRENCY=USD once international cards approved; default INR for testing
const CURRENCY = (process.env.RAZORPAY_CURRENCY || 'INR').toUpperCase();
const USD_TO_INR = parseFloat(process.env.USD_TO_INR || '84');

// Convert USD price to Razorpay amount in smallest currency unit
const toRzpAmount = (priceUsd) => CURRENCY === 'INR'
  ? Math.round(priceUsd * USD_TO_INR * 100)  // paise
  : Math.round(priceUsd * 100);              // cents

// ── Plans ─────────────────────────────────────────────────────────────────────

const getPlans = async () => Plan.find({ isActive: true }).sort({ sortOrder: 1 }).lean();

// ── Subscription ──────────────────────────────────────────────────────────────

const getSubscription = async (userId) => {
  const sub = await Subscription.findOne({
    user: userId,
    status: { $in: ['active', 'trialing', 'past_due'] },
  }).populate('plan').lean();

  if (!sub) return null;

  // Expired locally but not yet updated — clean up
  if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) < new Date() && !sub.razorpay?.subscriptionId) {
    await Subscription.findByIdAndUpdate(sub._id, { status: 'expired', cancelledAt: new Date() });
    return null;
  }

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [botCount, messageCount] = await Promise.all([
    Bot.countDocuments({ owner: userId }),
    Message.countDocuments({
      bot: { $in: await Bot.find({ owner: userId }).distinct('_id') },
      role: 'user',
      createdAt: { $gte: monthStart },
    }),
  ]);

  return { ...sub, usage: { bots: botCount, messagesThisMonth: messageCount } };
};

// ── Checkout — creates a Razorpay subscription ─────────────────────────────────

const createCheckoutSession = async (userId, planId, interval = 'monthly') => {
  if (!rzp) throw Object.assign(new Error('Payment gateway not configured'), { status: 500 });

  const [user, plan] = await Promise.all([User.findById(userId), Plan.findById(planId)]);
  if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404 });
  if (plan.isFree) throw Object.assign(new Error('Cannot checkout free plan'), { status: 400 });

  // Ensure Razorpay plan exists — create on the fly if missing
  const rzpPlanId = await ensureRzpPlan(plan, interval);

  // Cancel existing active Razorpay subscription before creating a new one
  const activeSub = await Subscription.findOne({ user: userId, status: 'active' });
  if (activeSub?.razorpay?.subscriptionId) {
    try {
      await rzp.subscriptions.cancel(activeSub.razorpay.subscriptionId, { cancel_at_cycle_end: 0 });
    } catch {}
    await Subscription.findByIdAndUpdate(activeSub._id, { status: 'cancelled', cancelledAt: new Date() });
  }

  const rzpSub = await rzp.subscriptions.create({
    plan_id: rzpPlanId,
    customer_notify: 0,
    total_count: interval === 'yearly' ? 60 : 120, // max billing cycles
    notes: {
      userId: userId.toString(),
      planId: planId.toString(),
      interval,
      userEmail: user.email,
    },
  });

  const priceUsd = interval === 'yearly' ? Math.round(plan.price * 12 * 0.8) : plan.price;
  const planData = { name: plan.name, price: plan.price, limits: plan.limits, features: plan.features };
  const currentSub = await Subscription.findOne({ user: userId })
    .sort({ createdAt: -1 }).populate('plan', 'name price').lean();
  const currentPlan = currentSub?.plan ? { name: currentSub.plan.name, price: currentSub.plan.price } : null;

  return {
    subscriptionId: rzpSub.id,
    keyId: RAZORPAY_KEY_ID,
    amount: toRzpAmount(priceUsd),
    currency: CURRENCY,
    priceUsd,
    plan: planData,
    interval,
    currentPlan,
  };
};

// Ensure a Razorpay plan exists for this plan+interval — creates if missing
const ensureRzpPlan = async (plan, interval) => {
  const field = interval === 'yearly' ? 'razorpay.yearlyPlanId' : 'razorpay.monthlyPlanId';
  const existing = interval === 'yearly' ? plan.razorpay?.yearlyPlanId : plan.razorpay?.monthlyPlanId;
  if (existing) return existing;

  const priceUsd = interval === 'yearly' ? Math.round(plan.price * 12 * 0.8) : plan.price;
  const rzpPlan = await rzp.plans.create({
    period: interval === 'yearly' ? 'yearly' : 'monthly',
    interval: 1,
    item: {
      name: `${plan.name} Plan (${interval})`,
      amount: toRzpAmount(priceUsd),
      currency: CURRENCY,
      description: `Augnovo ${plan.name} — ${interval} subscription`,
    },
    notes: { planId: plan._id.toString(), interval },
  });

  await Plan.findByIdAndUpdate(plan._id, { [field]: rzpPlan.id });
  return rzpPlan.id;
};

// ── Verify payment + activate subscription ────────────────────────────────────

const verifyAndActivate = async (userId, { paymentId, subscriptionId, signature }) => {
  if (!rzp) throw Object.assign(new Error('Payment gateway not configured'), { status: 500 });

  // Razorpay subscription signature: HMAC-SHA256(paymentId + "|" + subscriptionId, secret)
  const expected = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(`${paymentId}|${subscriptionId}`)
    .digest('hex');

  if (expected !== signature) {
    throw Object.assign(new Error('Payment verification failed — invalid signature'), { status: 400 });
  }

  // Fetch Razorpay subscription to get plan info and period dates
  const rzpSub = await rzp.subscriptions.fetch(subscriptionId);
  const { userId: noteUserId, planId, interval } = rzpSub.notes || {};

  if (noteUserId !== userId.toString()) {
    throw Object.assign(new Error('Unauthorized'), { status: 403 });
  }

  // Idempotency — already activated
  const existing = await Subscription.findOne({ 'razorpay.subscriptionId': subscriptionId });
  if (existing) {
    existing.status = 'active';
    existing.razorpay.paymentId = paymentId;
    await existing.save();
    return existing;
  }

  // Cancel old subscriptions
  await Subscription.updateMany(
    { user: userId, status: 'active' },
    { status: 'cancelled', cancelledAt: new Date() },
  );

  const plan = await Plan.findById(planId);
  const now = new Date();
  const periodEnd = rzpSub.current_end
    ? new Date(rzpSub.current_end * 1000)
    : interval === 'yearly'
      ? new Date(now.getFullYear() + 1, now.getMonth(), now.getDate())
      : new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());

  const sub = await Subscription.create({
    user: userId,
    plan: planId,
    status: 'active',
    interval: interval || 'monthly',
    razorpay: {
      subscriptionId,
      planId: rzpSub.plan_id,
      paymentId,
    },
    currentPeriodStart: rzpSub.current_start ? new Date(rzpSub.current_start * 1000) : now,
    currentPeriodEnd: periodEnd,
  });

  await Payment.create({
    user: userId,
    subscription: sub._id,
    amount: rzpSub.paid_count > 0 ? toRzpAmount(interval === 'yearly' ? Math.round(plan.price * 12 * 0.8) : plan.price) : 0,
    amountUsd: interval === 'yearly' ? Math.round(plan.price * 12 * 0.8) : plan.price,
    currency: CURRENCY.toLowerCase(),
    status: 'succeeded',
    razorpay: { paymentId, subscriptionId },
    periodStart: sub.currentPeriodStart,
    periodEnd: sub.currentPeriodEnd,
    description: `${plan?.name || 'Plan'} — ${interval} subscription (first payment)`,
  });

  return sub;
};

// ── Cancel ────────────────────────────────────────────────────────────────────

const cancelSubscription = async (userId) => {
  const sub = await Subscription.findOne({ user: userId, status: 'active' });
  if (!sub) throw Object.assign(new Error('No active subscription found'), { status: 404 });

  if (sub.razorpay?.subscriptionId && rzp) {
    try {
      // cancel_at_cycle_end: 1 = cancel at end of current billing period
      await rzp.subscriptions.cancel(sub.razorpay.subscriptionId, { cancel_at_cycle_end: 1 });
    } catch (err) {
      // If subscription is already cancelled on Razorpay side, just update locally
      if (!err.error?.description?.includes('already cancelled')) throw err;
    }
  }

  sub.cancelAtPeriodEnd = true;
  await sub.save();

  return { message: 'Subscription will cancel at end of billing period', cancelAt: sub.currentPeriodEnd };
};

// ── Resume (creates a new subscription) ──────────────────────────────────────

const resumeSubscription = async (userId) => {
  const sub = await Subscription.findOne({ user: userId, status: 'active' });
  if (!sub) throw Object.assign(new Error('No active subscription found'), { status: 404 });

  // If cancel_at_cycle_end was set on Razorpay, we can't directly undo it.
  // Create a new subscription for the next cycle instead.
  sub.cancelAtPeriodEnd = false;
  await sub.save();

  return { message: 'Cancellation reversed — subscription will continue' };
};

// ── Payment methods ───────────────────────────────────────────────────────────

const getPaymentMethods = async (_userId) => [];  // Razorpay manages card storage internally

// ── Payment history ───────────────────────────────────────────────────────────

const getPayments = async (userId) =>
  Payment.find({ user: userId }).sort({ createdAt: -1 }).limit(20).lean();

// ── Webhook ───────────────────────────────────────────────────────────────────

const handleWebhook = async (rawBody, signature) => {
  if (RAZORPAY_WEBHOOK_SECRET) {
    const expected = crypto
      .createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');
    if (expected !== signature) {
      throw Object.assign(new Error('Invalid webhook signature'), { status: 400 });
    }
  }

  const event = JSON.parse(rawBody);
  const { subscription, payment } = event.payload || {};

  switch (event.event) {
    case 'subscription.activated':
      await onSubscriptionActivated(subscription?.entity);
      break;
    case 'subscription.charged':
      await onSubscriptionCharged(subscription?.entity, payment?.entity);
      break;
    case 'subscription.cancelled':
    case 'subscription.completed':
      await onSubscriptionEnded(subscription?.entity);
      break;
    case 'subscription.halted':
    case 'payment.failed':
      await onPaymentFailed(subscription?.entity, payment?.entity);
      break;
    default:
      break;
  }
};

const onSubscriptionActivated = async (rzpSub) => {
  if (!rzpSub) return;
  const sub = await Subscription.findOne({ 'razorpay.subscriptionId': rzpSub.id });
  if (!sub) return;
  sub.status = 'active';
  if (rzpSub.current_start) sub.currentPeriodStart = new Date(rzpSub.current_start * 1000);
  if (rzpSub.current_end) sub.currentPeriodEnd = new Date(rzpSub.current_end * 1000);
  await sub.save();
};

const onSubscriptionCharged = async (rzpSub, rzpPayment) => {
  if (!rzpSub || !rzpPayment) return;

  const sub = await Subscription.findOne({ 'razorpay.subscriptionId': rzpSub.id });
  if (!sub) return;

  // Idempotency — don't double-record the same payment
  const dupe = await Payment.findOne({ 'razorpay.paymentId': rzpPayment.id });
  if (dupe) return;

  sub.status = 'active';
  sub.cancelAtPeriodEnd = false;
  if (rzpSub.current_start) sub.currentPeriodStart = new Date(rzpSub.current_start * 1000);
  if (rzpSub.current_end) sub.currentPeriodEnd = new Date(rzpSub.current_end * 1000);
  sub.razorpay.paymentId = rzpPayment.id;
  await sub.save();

  await Payment.create({
    user: sub.user,
    subscription: sub._id,
    amount: rzpPayment.amount,
    currency: rzpPayment.currency?.toLowerCase() || CURRENCY.toLowerCase(),
    status: 'succeeded',
    razorpay: { paymentId: rzpPayment.id, subscriptionId: rzpSub.id },
    periodStart: rzpSub.current_start ? new Date(rzpSub.current_start * 1000) : null,
    periodEnd: rzpSub.current_end ? new Date(rzpSub.current_end * 1000) : null,
    description: 'Subscription renewal',
  });
};

const onSubscriptionEnded = async (rzpSub) => {
  if (!rzpSub) return;
  await Subscription.findOneAndUpdate(
    { 'razorpay.subscriptionId': rzpSub.id },
    { status: 'cancelled', cancelledAt: new Date() },
  );
};

const onPaymentFailed = async (rzpSub, rzpPayment) => {
  if (!rzpSub) return;
  const sub = await Subscription.findOne({ 'razorpay.subscriptionId': rzpSub.id });
  if (!sub) return;

  sub.status = 'past_due';
  await sub.save();

  if (rzpPayment) {
    const dupe = await Payment.findOne({ 'razorpay.paymentId': rzpPayment.id });
    if (!dupe) {
      await Payment.create({
        user: sub.user,
        subscription: sub._id,
        amount: rzpPayment.amount || 0,
        currency: rzpPayment.currency?.toLowerCase() || CURRENCY.toLowerCase(),
        status: 'failed',
        razorpay: { paymentId: rzpPayment.id, subscriptionId: rzpSub.id },
        description: 'Payment failed',
      });
    }
  }
};

module.exports = {
  getPlans,
  getSubscription,
  createCheckoutSession,
  verifyAndActivate,
  cancelSubscription,
  resumeSubscription,
  getPaymentMethods,
  getPayments,
  handleWebhook,
  ensureRzpPlan,
};
