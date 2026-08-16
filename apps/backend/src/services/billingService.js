const Razorpay = require('razorpay');
const crypto = require('crypto');
const { Plan, Subscription, Payment, User, Bot, Message } = require('@augnovo/db');
const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET } = require('../config');

const rzp = RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET
  ? new Razorpay({ key_id: RAZORPAY_KEY_ID, key_secret: RAZORPAY_KEY_SECRET })
  : null;

// RAZORPAY_CURRENCY=USD once international cards approved; default INR for testing
const CURRENCY = (process.env.RAZORPAY_CURRENCY || 'INR').toUpperCase();
// Approximate USD→INR rate used only when billing in INR. Update as needed.
const USD_TO_INR = parseFloat(process.env.USD_TO_INR || '84');

const getPlans = async () => {
  return Plan.find({ isActive: true }).sort({ sortOrder: 1 }).lean();
};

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

  // Check if subscription period has expired — mark cancelled if so
  if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) < new Date()) {
    await Subscription.findByIdAndUpdate(sub._id, { status: 'cancelled', cancelledAt: new Date() });
    return null;
  }

  return {
    ...sub,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd || false,
    usage: { bots: botCount, messagesThisMonth: messageCount },
  };
};

const createCheckoutSession = async (userId, planId, interval = 'monthly') => {
  if (!rzp) throw Object.assign(new Error('Payment gateway not configured'), { status: 500 });

  const user = await User.findById(userId);
  const plan = await Plan.findById(planId);
  if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404 });
  if (plan.isFree) throw Object.assign(new Error('Cannot checkout free plan'), { status: 400 });

  const priceUsd = interval === 'yearly'
    ? Math.round(plan.price * 12 * 0.8)
    : plan.price;

  // Razorpay amounts are in smallest currency unit (paise for INR, cents for USD)
  const amount = CURRENCY === 'INR'
    ? Math.round(priceUsd * USD_TO_INR * 100)  // paise
    : Math.round(priceUsd * 100);              // cents

  // Cancel any existing active subscription before creating a new order
  const activeSub = await Subscription.findOne({ user: userId, status: 'active' });
  if (activeSub) {
    activeSub.status = 'cancelled';
    activeSub.cancelledAt = new Date();
    await activeSub.save();
  }

  const order = await rzp.orders.create({
    amount,
    currency: CURRENCY,
    receipt: `sub_${userId}_${Date.now()}`,
    notes: {
      userId: userId.toString(),
      planId: planId.toString(),
      interval,
      userEmail: user.email,
    },
  });

  const planData = { name: plan.name, price: plan.price, limits: plan.limits, features: plan.features };
  const currentSub = await Subscription.findOne({ user: userId, status: { $in: ['active', 'cancelled'] } })
    .sort({ createdAt: -1 }).populate('plan', 'name price').lean();
  const currentPlan = currentSub?.plan ? { name: currentSub.plan.name, price: currentSub.plan.price } : null;

  return {
    orderId: order.id,
    amount,
    currency: CURRENCY,
    priceUsd,           // always USD for display purposes
    keyId: RAZORPAY_KEY_ID,
    plan: planData,
    interval,
    currentPlan,
  };
};

const verifyAndActivate = async (userId, { paymentId, orderId, signature }) => {
  if (!rzp) throw Object.assign(new Error('Payment gateway not configured'), { status: 500 });

  // Verify Razorpay signature: HMAC-SHA256(orderId + "|" + paymentId, secret)
  const expectedSig = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  if (expectedSig !== signature) {
    throw Object.assign(new Error('Payment verification failed — invalid signature'), { status: 400 });
  }

  // Fetch the Razorpay order to get plan info from notes
  const order = await rzp.orders.fetch(orderId);
  const { planId, interval } = order.notes || {};
  if (!planId) throw Object.assign(new Error('Order metadata missing'), { status: 400 });

  const plan = await Plan.findById(planId);
  if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404 });

  // Idempotency — don't double-activate
  const existing = await Subscription.findOne({ 'razorpay.orderId': orderId });
  if (existing) {
    existing.status = 'active';
    await existing.save();
    return existing;
  }

  // Cancel old subscriptions
  await Subscription.updateMany(
    { user: userId, status: 'active' },
    { status: 'cancelled', cancelledAt: new Date() },
  );

  const now = new Date();
  const periodEnd = interval === 'yearly'
    ? new Date(now.getFullYear() + 1, now.getMonth(), now.getDate())
    : new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());

  const sub = await Subscription.create({
    user: userId,
    plan: planId,
    status: 'active',
    razorpay: { orderId, paymentId },
    currentPeriodStart: now,
    currentPeriodEnd: periodEnd,
  });

  await Payment.create({
    user: userId,
    subscription: sub._id,
    amount: order.amount,
    currency: order.currency.toLowerCase(),
    status: 'succeeded',
    razorpay: { orderId, paymentId },
    description: `${plan.name} plan — ${interval}`,
  });

  return sub;
};

const cancelSubscription = async (userId) => {
  const sub = await Subscription.findOne({ user: userId, status: 'active' });
  if (!sub) throw Object.assign(new Error('No active subscription found'), { status: 404 });

  sub.cancelAtPeriodEnd = true;
  await sub.save();

  return { message: 'Subscription will cancel at end of billing period', cancelAt: sub.currentPeriodEnd };
};

const resumeSubscription = async (userId) => {
  const sub = await Subscription.findOne({ user: userId, status: 'active' });
  if (!sub) throw Object.assign(new Error('No active subscription found'), { status: 404 });

  sub.cancelAtPeriodEnd = false;
  await sub.save();

  return { message: 'Subscription resumed' };
};

const getPaymentMethods = async (_userId) => {
  // Razorpay doesn't expose saved cards via API in the same way as Stripe.
  // Card details are handled entirely within Razorpay's hosted checkout.
  return [];
};

const getPayments = async (userId) => {
  return Payment.find({ user: userId }).sort({ createdAt: -1 }).limit(20).lean();
};

// Razorpay webhook handler — verifies X-Razorpay-Signature, handles events
const handleWebhook = async (rawBody, signature) => {
  if (!RAZORPAY_WEBHOOK_SECRET) return;

  const expectedSig = crypto
    .createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');

  if (expectedSig !== signature) {
    const err = new Error('Invalid webhook signature');
    err.status = 400;
    throw err;
  }

  const event = JSON.parse(rawBody);
  if (event.event === 'payment.captured') {
    const payment = event.payload?.payment?.entity;
    if (!payment) return;
    const { userId, planId, interval } = payment.notes || {};
    if (!userId || !planId) return;
    // Idempotent — verifyAndActivate handles duplicate events
    await verifyAndActivate(userId, {
      paymentId: payment.id,
      orderId: payment.order_id,
      signature: '', // Skip re-verification in webhook — signature already verified above
    }).catch(() => {});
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
};
