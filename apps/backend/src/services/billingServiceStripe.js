const Stripe = require('stripe');
const { Plan, Subscription, Payment, User, Bot, Message, Coupon, Offer } = require('@augnovo/db');
const { STRIPE_SECRET_KEY, DASHBOARD_URL } = require('../config');
const { sendEmail } = require('../utils/email');

const stripe = STRIPE_SECRET_KEY ? new Stripe(STRIPE_SECRET_KEY) : null;
const ADMIN_EMAIL = 'augnovo.com@gmail.com';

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
      // Mark stale expired subscriptions
      if (['canceled', 'incomplete_expired'].includes(stripeSub.status)) {
        await Subscription.findByIdAndUpdate(sub._id, { status: 'cancelled', cancelledAt: new Date() });
        return null;
      }
    } catch (err) {
      // Stripe customer/subscription doesn't exist — clean up stale record
      if (err.code === 'resource_missing') {
        await Subscription.findByIdAndUpdate(sub._id, { status: 'cancelled', cancelledAt: new Date() });
        return null;
      }
    }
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

const createCheckoutSession = async (userId, planId, interval = 'monthly', couponDbId = null) => {
  if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });

  const user = await User.findById(userId);
  const plan = await Plan.findById(planId);
  if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404 });
  if (plan.isFree) throw Object.assign(new Error('Cannot checkout free plan'), { status: 400 });

  const priceId = interval === 'yearly' ? plan.stripe.yearlyPriceId : plan.stripe.monthlyPriceId;
  if (!priceId) throw Object.assign(new Error('Stripe price not configured for this plan'), { status: 400 });

  const planData = { name: plan.name, price: plan.price, limits: plan.limits, features: plan.features };

  // Get current plan info for upgrade display
  const currentSub = await Subscription.findOne({ user: userId, status: 'active' }).populate('plan', 'name price').lean();
  const currentPlan = currentSub?.plan ? { name: currentSub.plan.name, price: currentSub.plan.price } : null;

  // Find or create Stripe customer. Persist on User so abandoned checkouts
  // don't leak a fresh Stripe customer every click. Fall back to old
  // Subscription.stripe.customerId for legacy users that predate this field.
  let customerId = user.stripeCustomerId;
  if (customerId) {
    try {
      await stripe.customers.retrieve(customerId);
    } catch {
      customerId = null;
    }
  }
  if (!customerId) {
    const legacy = await Subscription.findOne({ user: userId, 'stripe.customerId': { $ne: null } });
    if (legacy?.stripe?.customerId) {
      try {
        await stripe.customers.retrieve(legacy.stripe.customerId);
        customerId = legacy.stripe.customerId;
      } catch {}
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
  // Save on User immediately — before any Stripe Checkout redirect — so an
  // abandoned checkout still leaves us with a persisted customerId.
  if (user.stripeCustomerId !== customerId) {
    user.stripeCustomerId = customerId;
    await user.save();
  }

  // Cancel existing Stripe subscription if upgrading
  const activeSub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
  if (activeSub?.stripe?.subscriptionId) {
    try {
      await stripe.subscriptions.cancel(activeSub.stripe.subscriptionId, { prorate: true });
    } catch {}
    activeSub.status = 'cancelled';
    activeSub.cancelledAt = new Date();
    await activeSub.save();
  }

  // Resolve Stripe coupon ID from our DB coupon if one was provided
  let stripeCouponId = null;
  let couponDoc = null;
  if (couponDbId) {
    couponDoc = await Coupon.findById(couponDbId);
    if (couponDoc?.stripeCouponId) stripeCouponId = couponDoc.stripeCouponId;
  }

  // Find the currently active offer (for attribution tracking)
  const now = new Date();
  const activeOffer = await Offer.findOne({ isActive: true, startsAt: { $lte: now }, expiresAt: { $gt: now } })
    .sort({ createdAt: -1 }).select('_id').lean();

  // Create new subscription — don't clear default payment method so saved cards show
  const stripeSubParams = {
    customer: customerId,
    items: [{ price: priceId }],
    payment_behavior: 'default_incomplete',
    payment_settings: {
      save_default_payment_method: 'on_subscription',
    },
    expand: ['latest_invoice.payment_intent'],
    metadata: {
      userId: userId.toString(),
      planId: planId.toString(),
      couponDbId: couponDbId ? couponDbId.toString() : '',
      offerDbId: activeOffer ? activeOffer._id.toString() : '',
    },
  };
  if (stripeCouponId) stripeSubParams.coupon = stripeCouponId;

  const subscription = await stripe.subscriptions.create(stripeSubParams);

  return {
    subscriptionId: subscription.id,
    clientSecret: subscription.latest_invoice.payment_intent.client_secret,
    plan: planData,
    currentPlan,
  };
};

const cancelSubscription = async (userId) => {
  if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });

  const sub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
  if (!sub) throw Object.assign(new Error('No active subscription found'), { status: 404 });

  try {
    await stripe.subscriptions.update(sub.stripe.subscriptionId, { cancel_at_period_end: true });
  } catch (err) {
    // Subscription already gone on Stripe — just mark cancelled locally
    sub.status = 'cancelled';
    sub.cancelledAt = new Date();
    await sub.save();
    return { message: 'Subscription cancelled' };
  }

  return { message: 'Subscription will cancel at end of billing period', cancelAt: sub.currentPeriodEnd };
};

const resumeSubscription = async (userId) => {
  if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });

  const sub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
  if (!sub) throw Object.assign(new Error('No active subscription found'), { status: 404 });

  try {
    await stripe.subscriptions.update(sub.stripe.subscriptionId, { cancel_at_period_end: false });
  } catch (err) {
    throw Object.assign(new Error('Unable to resume subscription'), { status: 400 });
  }

  return { message: 'Subscription resumed' };
};

const getPaymentMethods = async (userId) => {
  if (!stripe) return [];

  const sub = await Subscription.findOne({ user: userId, 'stripe.customerId': { $ne: null } });
  if (!sub?.stripe?.customerId) return [];

  try {
    const methods = await stripe.paymentMethods.list({ customer: sub.stripe.customerId, type: 'card' });
    return methods.data.map(m => ({
      id: m.id,
      brand: m.card.brand,
      last4: m.card.last4,
      expMonth: m.card.exp_month,
      expYear: m.card.exp_year,
      isDefault: false,
    }));
  } catch {
    return [];
  }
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
  const { userId, planId, couponDbId, offerDbId } = subscription.metadata || {};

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
      couponUsed: couponDbId || null,
      offerUsed:  offerDbId  || null,
    });

    // Mark coupon as used (increment count + record user)
    if (couponDbId) {
      Coupon.findByIdAndUpdate(couponDbId, {
        $inc: { usedCount: 1 },
        $addToSet: { usedBy: userId },
      }).catch(() => {});
    }

    // Notify admin of new plan purchase/upgrade
    const [user, plan, coupon, offer] = await Promise.all([
      User.findById(userId).select('name email').lean(),
      Plan.findById(planId).select('name').lean(),
      couponDbId ? Coupon.findById(couponDbId).select('code').lean() : null,
      offerDbId  ? Offer.findById(offerDbId).select('title').lean()  : null,
    ]);
    sendEmail({
      to: ADMIN_EMAIL,
      subject: `💰 New plan purchase — ${plan?.name || planId}`,
      html: `<p><strong>${user?.name || 'Unknown'}</strong> just subscribed to <strong>${plan?.name || planId}</strong>.</p>
             <p>Email: ${user?.email || userId}</p>
             <p>Stripe subscription: ${subscription.id}</p>
             ${coupon ? `<p>Coupon used: <strong>${coupon.code}</strong></p>` : ''}
             ${offer  ? `<p>Offer active: <strong>${offer.title}</strong></p>` : ''}
             <p>Time: ${new Date().toUTCString()}</p>`,
    }).catch(() => {});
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
  const sub = await Subscription.findOneAndUpdate(
    { 'stripe.subscriptionId': subscription.id },
    { status: 'cancelled', cancelledAt: new Date() },
  ).populate('user', 'name email').populate('plan', 'name');

  if (!sub) return;

  const userName = sub.user?.name || 'there';
  const userEmail = sub.user?.email;
  const planName = sub.plan?.name || 'your plan';
  const dashboardUrl = DASHBOARD_URL || 'https://app.augnovo.com';

  // Notify admin
  sendEmail({
    to: ADMIN_EMAIL,
    subject: `❌ Subscription cancelled — ${planName}`,
    html: `<p><strong>${userName}</strong> cancelled their <strong>${planName}</strong> subscription.</p>
           <p>Email: ${userEmail || sub.user}</p>
           <p>Stripe subscription: ${subscription.id}</p>
           <p>Time: ${new Date().toUTCString()}</p>`,
  }).catch(() => {});

  // Notify the customer — their bots are now offline
  if (userEmail) {
    sendEmail({
      to: userEmail,
      subject: `Your Augnovo subscription has ended — your bots are now offline`,
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:40px 24px;color:#1a1a2e;">
          <h2 style="margin:0 0 8px 0;font-size:20px;">Your subscription has ended</h2>
          <p style="color:#555;font-size:14px;margin:0 0 16px 0;">Hi ${userName},</p>
          <p style="color:#555;font-size:14px;margin:0 0 16px 0;">
            Your <strong>${planName}</strong> subscription has been cancelled. As a result,
            <strong>your chat bots are now offline</strong> — users visiting your website or
            using your embedded widget will no longer be able to chat.
          </p>
          <p style="color:#555;font-size:14px;margin:0 0 24px 0;">
            To restore access, reactivate your subscription from your billing page.
          </p>
          <a href="${dashboardUrl}/billing?scrollToPlans=1"
             style="display:inline-block;background:#7C3AED;color:#fff;text-decoration:none;padding:14px 28px;border-radius:10px;font-size:15px;font-weight:600;">
            Reactivate subscription
          </a>
          <p style="color:#999;font-size:12px;margin-top:28px;">
            If you cancelled intentionally, no further action is needed. We're sorry to see you go.
          </p>
        </div>
      `,
    }).catch(() => {});
  }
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
  const sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription })
    .populate('user', 'name email').populate('plan', 'name');
  if (!sub) return;

  await Payment.create({
    user: sub.user?._id || sub.user,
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

  const userName = sub.user?.name || 'there';
  const userEmail = sub.user?.email;
  const planName = sub.plan?.name || 'your plan';
  const amountDue = invoice.amount_due ? `£${(invoice.amount_due / 100).toFixed(2)}` : '';
  const dashboardUrl = DASHBOARD_URL || 'https://app.augnovo.com';

  // Warn customer — Stripe will retry but they need to act fast
  if (userEmail) {
    sendEmail({
      to: userEmail,
      subject: `⚠️ Payment failed for your Augnovo ${planName} subscription`,
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:40px 24px;color:#1a1a2e;">
          <h2 style="margin:0 0 8px 0;font-size:20px;">Payment failed</h2>
          <p style="color:#555;font-size:14px;margin:0 0 16px 0;">Hi ${userName},</p>
          <p style="color:#555;font-size:14px;margin:0 0 16px 0;">
            We couldn't process your payment${amountDue ? ` of <strong>${amountDue}</strong>` : ''} for your
            <strong>${planName}</strong> subscription. We'll retry automatically over the next few days.
          </p>
          <p style="color:#555;font-size:14px;margin:0 0 24px 0;">
            <strong>If the payment isn't resolved, your bots will go offline</strong> and users
            visiting your website or embedded widget will no longer be able to chat.
            Please update your payment method to avoid interruption.
          </p>
          <a href="${dashboardUrl}/billing"
             style="display:inline-block;background:#7C3AED;color:#fff;text-decoration:none;padding:14px 28px;border-radius:10px;font-size:15px;font-weight:600;">
            Update payment method
          </a>
          <p style="color:#999;font-size:12px;margin-top:28px;">
            If you need help, reply to this email and we'll sort it out.
          </p>
        </div>
      `,
    }).catch(() => {});
  }

  // Also notify admin
  sendEmail({
    to: ADMIN_EMAIL,
    subject: `⚠️ Payment failed — ${planName} (${userEmail || sub.user})`,
    html: `<p>Payment failed for <strong>${userName}</strong> (${userEmail}).</p>
           <p>Plan: ${planName}${amountDue ? ` · Amount: ${amountDue}` : ''}</p>
           <p>Invoice: ${invoice.id}</p>`,
  }).catch(() => {});
};

module.exports = { getPlans, getSubscription, createCheckoutSession, confirmSubscription, cancelSubscription, resumeSubscription, getPaymentMethods, getPayments, handleWebhook };

