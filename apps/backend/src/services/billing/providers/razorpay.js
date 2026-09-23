const Razorpay = require('razorpay');
const crypto = require('crypto');
const PaymentProvider = require('./base');
const { Plan, Subscription, Payment, User, Bot, Message } = require('@augnovo/db');
const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET } = require('../../../config');
const { createPaymentOnce } = require('../paymentLedger');

const CURRENCY = (process.env.RAZORPAY_CURRENCY || 'INR').toUpperCase();
const USD_TO_INR = parseFloat(process.env.USD_TO_INR || '84');
const toAmount = (usd) => CURRENCY === 'INR' ? Math.round(usd * USD_TO_INR * 100) : Math.round(usd * 100);

const rzp = RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET
  ? new Razorpay({ key_id: RAZORPAY_KEY_ID, key_secret: RAZORPAY_KEY_SECRET })
  : null;

class RazorpayProvider extends PaymentProvider {
  get name() { return 'razorpay'; }

  async getPlans() {
    return Plan.find({ isActive: true }).sort({ sortOrder: 1 }).lean();
  }

  async getSubscription(userId) {
    const sub = await Subscription.findOne({
      user: userId,
      status: { $in: ['active', 'trialing', 'past_due'] },
    }).populate('plan').lean();
    if (!sub) return null;

    if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) < new Date() && !sub.razorpay?.subscriptionId) {
      await Subscription.findByIdAndUpdate(sub._id, { status: 'expired', cancelledAt: new Date() });
      return null;
    }

    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const [botCount, messageCount] = await Promise.all([
      Bot.countDocuments({ owner: userId }),
      Message.countDocuments({
        bot: { $in: await Bot.find({ owner: userId }).distinct('_id') },
        role: 'user', createdAt: { $gte: monthStart },
      }),
    ]);
    return { ...sub, usage: { bots: botCount, messagesThisMonth: messageCount } };
  }

  async createCheckoutSession(userId, planId, interval = 'monthly') {
    if (!rzp) throw Object.assign(new Error('Razorpay not configured'), { status: 500 });

    const [user, plan] = await Promise.all([User.findById(userId), Plan.findById(planId)]);
    if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404 });
    if (plan.isFree) throw Object.assign(new Error('Cannot checkout free plan'), { status: 400 });

    const rzpPlanId = await this._ensureRzpPlan(plan, interval);
    const activeSub = await Subscription.findOne({ user: userId, status: 'active' });
    if (activeSub?.razorpay?.subscriptionId) {
      try { await rzp.subscriptions.cancel(activeSub.razorpay.subscriptionId, { cancel_at_cycle_end: 0 }); } catch {}
      await Subscription.findByIdAndUpdate(activeSub._id, { status: 'cancelled', cancelledAt: new Date() });
    }

    const rzpSub = await rzp.subscriptions.create({
      plan_id: rzpPlanId,
      customer_notify: 0,
      total_count: interval === 'yearly' ? 60 : 120,
      notes: { userId: userId.toString(), planId: planId.toString(), interval, userEmail: user.email },
    });

    const priceUsd = interval === 'yearly' ? Math.round(plan.price * 12 * 0.8) : plan.price;
    const currentSub = await Subscription.findOne({ user: userId }).sort({ createdAt: -1 }).populate('plan', 'name price').lean();
    const currentPlan = currentSub?.plan ? { name: currentSub.plan.name, price: currentSub.plan.price } : null;

    return {
      provider: this.name,
      subscriptionId: rzpSub.id,
      keyId: RAZORPAY_KEY_ID,
      amount: toAmount(priceUsd),
      currency: CURRENCY,
      priceUsd,
      plan: { name: plan.name, price: plan.price, limits: plan.limits, features: plan.features },
      interval,
      currentPlan,
    };
  }

  async confirm(userId, { paymentId, subscriptionId, signature }) {
    if (!rzp) throw Object.assign(new Error('Razorpay not configured'), { status: 500 });

    const expected = crypto.createHmac('sha256', RAZORPAY_KEY_SECRET)
      .update(`${paymentId}|${subscriptionId}`).digest('hex');
    if (expected !== signature) throw Object.assign(new Error('Invalid payment signature'), { status: 400 });

    const rzpSub = await rzp.subscriptions.fetch(subscriptionId);
    const { userId: noteUserId, planId, interval } = rzpSub.notes || {};
    if (noteUserId !== userId.toString()) throw Object.assign(new Error('Unauthorized'), { status: 403 });

    const existing = await Subscription.findOne({ 'razorpay.subscriptionId': subscriptionId });
    if (existing) {
      existing.status = 'active';
      existing.razorpay.paymentId = paymentId;
      await existing.save();
      return existing;
    }

    await Subscription.updateMany({ user: userId, status: 'active' }, { status: 'cancelled', cancelledAt: new Date() });

    const now = new Date();
    const periodEnd = rzpSub.current_end ? new Date(rzpSub.current_end * 1000)
      : interval === 'yearly' ? new Date(now.getFullYear() + 1, now.getMonth(), now.getDate())
      : new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());

    const plan = await Plan.findById(planId);
    const sub = await Subscription.create({
      user: userId, plan: planId, status: 'active', interval: interval || 'monthly',
      razorpay: { subscriptionId, planId: rzpSub.plan_id, paymentId },
      currentPeriodStart: rzpSub.current_start ? new Date(rzpSub.current_start * 1000) : now,
      currentPeriodEnd: periodEnd,
    });

    const priceUsd = interval === 'yearly' ? Math.round((plan?.price || 0) * 12 * 0.8) : (plan?.price || 0);
    // Same key convention as _onCharged so the confirm path and the racing
    // subscription.charged webhook dedupe against each other.
    await createPaymentOnce({
      user: userId, subscription: sub._id,
      amount: toAmount(priceUsd), amountUsd: priceUsd,
      currency: CURRENCY.toLowerCase(), status: 'succeeded',
      razorpay: { paymentId, subscriptionId },
      periodStart: sub.currentPeriodStart, periodEnd: sub.currentPeriodEnd,
      description: `${plan?.name || 'Plan'} — ${interval} (first payment)`,
      ...(paymentId ? { dedupeKey: `rzp:pay:${paymentId}` } : {}),
    });

    return sub;
  }

  async cancelSubscription(userId) {
    if (!rzp) throw Object.assign(new Error('Razorpay not configured'), { status: 500 });
    const sub = await Subscription.findOne({ user: userId, status: 'active' });
    if (!sub) throw Object.assign(new Error('No active subscription'), { status: 404 });
    if (sub.razorpay?.subscriptionId) {
      try { await rzp.subscriptions.cancel(sub.razorpay.subscriptionId, { cancel_at_cycle_end: 1 }); } catch {}
    }
    sub.cancelAtPeriodEnd = true;
    await sub.save();
    return { message: 'Subscription will cancel at end of billing period', cancelAt: sub.currentPeriodEnd };
  }

  async resumeSubscription(userId) {
    const sub = await Subscription.findOne({ user: userId, status: 'active' });
    if (!sub) throw Object.assign(new Error('No active subscription'), { status: 404 });
    sub.cancelAtPeriodEnd = false;
    await sub.save();
    return { message: 'Cancellation reversed — subscription will continue' };
  }

  async getPaymentMethods(_userId) { return []; }

  async getPayments(userId) {
    return Payment.find({ user: userId }).sort({ createdAt: -1 }).limit(20).lean();
  }

  async handleWebhook(rawBody, signature) {
    // Fail CLOSED: an unset secret must reject webhooks, not accept forgeries
    if (!RAZORPAY_WEBHOOK_SECRET) {
      throw Object.assign(new Error('RAZORPAY_WEBHOOK_SECRET not configured — webhook rejected'), { status: 400 });
    }
    const expected = crypto.createHmac('sha256', RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest('hex');
    const sigBuf = Buffer.from(String(signature || ''));
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw Object.assign(new Error('Invalid webhook signature'), { status: 400 });
    }

    const event = JSON.parse(rawBody);
    const { subscription, payment } = event.payload || {};

    switch (event.event) {
      case 'subscription.activated': await this._onActivated(subscription?.entity); break;
      case 'subscription.charged': await this._onCharged(subscription?.entity, payment?.entity); break;
      case 'subscription.cancelled':
      case 'subscription.completed': await this._onEnded(subscription?.entity); break;
      case 'subscription.halted':
      case 'payment.failed': await this._onFailed(subscription?.entity, payment?.entity); break;
    }
  }

  async _onActivated(rzpSub) {
    if (!rzpSub) return;
    const set = { status: 'active' };
    if (rzpSub.current_start) set.currentPeriodStart = new Date(rzpSub.current_start * 1000);
    if (rzpSub.current_end) set.currentPeriodEnd = new Date(rzpSub.current_end * 1000);
    await Subscription.updateOne({ 'razorpay.subscriptionId': rzpSub.id }, { $set: set });
  }

  async _onCharged(rzpSub, rzpPayment) {
    if (!rzpSub || !rzpPayment) return;
    const sub = await Subscription.findOne({ 'razorpay.subscriptionId': rzpSub.id });
    if (!sub) return;
    const set = {
      status: 'active',
      cancelAtPeriodEnd: false,
      'razorpay.paymentId': rzpPayment.id,
    };
    if (rzpSub.current_start) set.currentPeriodStart = new Date(rzpSub.current_start * 1000);
    if (rzpSub.current_end) set.currentPeriodEnd = new Date(rzpSub.current_end * 1000);
    await Subscription.updateOne({ _id: sub._id }, { $set: set });
    // Unique dedupeKey makes webhook redeliveries no-ops (the old findOne
    // check was a race under concurrent redelivery). Legacy rows written
    // before dedupeKey existed sit outside the unique index — skip them.
    const legacy = await Payment.findOne({ 'razorpay.paymentId': rzpPayment.id, dedupeKey: { $exists: false } }).select('_id').lean();
    if (legacy) return;
    await createPaymentOnce({
      user: sub.user, subscription: sub._id,
      amount: rzpPayment.amount, currency: rzpPayment.currency?.toLowerCase() || 'inr',
      status: 'succeeded', razorpay: { paymentId: rzpPayment.id, subscriptionId: rzpSub.id },
      periodStart: rzpSub.current_start ? new Date(rzpSub.current_start * 1000) : null,
      periodEnd: rzpSub.current_end ? new Date(rzpSub.current_end * 1000) : null,
      description: 'Subscription renewal',
      dedupeKey: `rzp:pay:${rzpPayment.id}`,
    });
  }

  async _onEnded(rzpSub) {
    if (!rzpSub) return;
    await Subscription.findOneAndUpdate({ 'razorpay.subscriptionId': rzpSub.id }, { status: 'cancelled', cancelledAt: new Date() });
  }

  async _onFailed(rzpSub, rzpPayment) {
    if (!rzpSub) return;
    const sub = await Subscription.findOne({ 'razorpay.subscriptionId': rzpSub.id });
    if (!sub) return;
    await Subscription.updateOne({ _id: sub._id }, { $set: { status: 'past_due' } });
    if (rzpPayment) {
      const legacy = await Payment.findOne({ 'razorpay.paymentId': rzpPayment.id, dedupeKey: { $exists: false } }).select('_id').lean();
      if (legacy) return;
      await createPaymentOnce({
        user: sub.user, subscription: sub._id,
        amount: rzpPayment.amount || 0, currency: rzpPayment.currency?.toLowerCase() || 'inr',
        status: 'failed', razorpay: { paymentId: rzpPayment.id, subscriptionId: rzpSub.id },
        description: 'Payment failed',
        dedupeKey: `rzp:payfail:${rzpPayment.id}`,
      });
    }
  }

  async _ensureRzpPlan(plan, interval) {
    const existing = interval === 'yearly' ? plan.razorpay?.yearlyPlanId : plan.razorpay?.monthlyPlanId;
    if (existing) return existing;
    const priceUsd = interval === 'yearly' ? Math.round(plan.price * 12 * 0.8) : plan.price;
    const rzpPlan = await rzp.plans.create({
      period: interval === 'yearly' ? 'yearly' : 'monthly',
      interval: 1,
      item: { name: `${plan.name} (${interval})`, amount: toAmount(priceUsd), currency: CURRENCY },
      notes: { planId: plan._id.toString(), interval },
    });
    const field = interval === 'yearly' ? 'razorpay.yearlyPlanId' : 'razorpay.monthlyPlanId';
    await Plan.findByIdAndUpdate(plan._id, { [field]: rzpPlan.id });
    return rzpPlan.id;
  }
}

module.exports = new RazorpayProvider();
