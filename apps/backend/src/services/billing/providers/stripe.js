const Stripe = require('stripe');
const PaymentProvider = require('./base');
const { Plan, Subscription, Payment, User, Bot, Message } = require('@augnovo/db');
const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } = require('../../../config');

const stripe = STRIPE_SECRET_KEY ? new Stripe(STRIPE_SECRET_KEY) : null;

class StripeProvider extends PaymentProvider {
  get name() { return 'stripe'; }

  // ── Plans ───────────────────────────────────────────────────────────────────

  async getPlans() {
    return Plan.find({ isActive: true }).sort({ sortOrder: 1 }).lean();
  }

  // ── Subscription ─────────────────────────────────────────────────────────────

  async getSubscription(userId) {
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

    let cancelAtPeriodEnd = sub.cancelAtPeriodEnd || false;
    if (sub.stripe?.subscriptionId && stripe) {
      try {
        const s = await stripe.subscriptions.retrieve(sub.stripe.subscriptionId);
        cancelAtPeriodEnd = s.cancel_at_period_end;
        if (['canceled', 'incomplete_expired'].includes(s.status)) {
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
  }

  // ── Checkout ─────────────────────────────────────────────────────────────────

  async createCheckoutSession(userId, planId, interval = 'monthly') {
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

    // Find or create Stripe customer
    let customerId = user.stripeCustomerId;
    if (customerId) {
      try { await stripe.customers.retrieve(customerId); } catch { customerId = null; }
    }
    if (!customerId) {
      const legacy = await Subscription.findOne({ user: userId, 'stripe.customerId': { $ne: null } });
      if (legacy?.stripe?.customerId) {
        try { await stripe.customers.retrieve(legacy.stripe.customerId); customerId = legacy.stripe.customerId; } catch {}
      }
    }
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email, name: user.name, metadata: { userId: userId.toString() },
      });
      customerId = customer.id;
    }
    if (user.stripeCustomerId !== customerId) {
      await User.findByIdAndUpdate(userId, { stripeCustomerId: customerId });
    }

    // Cancel existing subscription on upgrade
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
      provider: this.name,
      subscriptionId: stripeSub.id,
      clientSecret: stripeSub.latest_invoice.payment_intent.client_secret,
      plan: planData,
      interval,
      currentPlan,
    };
  }

  // ── Confirm ──────────────────────────────────────────────────────────────────

  async confirm(userId, { paymentIntentId }) {
    if (!stripe) return null;

    const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
    if (!pi?.invoice) return null;

    const invoice = await stripe.invoices.retrieve(pi.invoice);
    if (!invoice?.subscription) return null;

    const stripeSub = await stripe.subscriptions.retrieve(invoice.subscription);
    const { planId, interval } = stripeSub.metadata || {};

    const existing = await Subscription.findOne({ 'stripe.subscriptionId': stripeSub.id });
    if (existing) {
      existing.status = 'active';
      existing.currentPeriodStart = new Date(stripeSub.current_period_start * 1000);
      existing.currentPeriodEnd = new Date(stripeSub.current_period_end * 1000);
      await existing.save();
      return existing;
    }

    await Subscription.updateMany({ user: userId, status: 'active' }, { status: 'cancelled', cancelledAt: new Date() });

    const plan = await Plan.findById(planId);
    const sub = await Subscription.create({
      user: userId, plan: planId || null, status: 'active',
      interval: interval || 'monthly',
      stripe: { subscriptionId: stripeSub.id, customerId: stripeSub.customer },
      currentPeriodStart: new Date(stripeSub.current_period_start * 1000),
      currentPeriodEnd: new Date(stripeSub.current_period_end * 1000),
    });

    await Payment.create({
      user: userId, subscription: sub._id,
      amount: pi.amount, amountUsd: plan?.price || 0,
      currency: pi.currency, status: 'succeeded',
      stripe: { paymentIntentId: pi.id, invoiceId: invoice.id },
      periodStart: sub.currentPeriodStart, periodEnd: sub.currentPeriodEnd,
      description: `${plan?.name || 'Plan'} — ${interval || 'monthly'} (first payment)`,
    });

    return sub;
  }

  // ── Cancel / Resume ───────────────────────────────────────────────────────────

  async cancelSubscription(userId) {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
    const sub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
    if (!sub) throw Object.assign(new Error('No active subscription'), { status: 404 });
    try {
      await stripe.subscriptions.update(sub.stripe.subscriptionId, { cancel_at_period_end: true });
    } catch {
      await Subscription.findByIdAndUpdate(sub._id, { status: 'cancelled', cancelledAt: new Date() });
      return { message: 'Subscription cancelled' };
    }
    sub.cancelAtPeriodEnd = true;
    await sub.save();
    return { message: 'Subscription will cancel at end of billing period', cancelAt: sub.currentPeriodEnd };
  }

  async resumeSubscription(userId) {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
    const sub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
    if (!sub) throw Object.assign(new Error('No active subscription'), { status: 404 });
    await stripe.subscriptions.update(sub.stripe.subscriptionId, { cancel_at_period_end: false });
    sub.cancelAtPeriodEnd = false;
    await sub.save();
    return { message: 'Subscription resumed' };
  }

  // ── Payment methods ───────────────────────────────────────────────────────────

  async getPaymentMethods(userId) {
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
  }

  // ── Payments ─────────────────────────────────────────────────────────────────

  async getPayments(userId) {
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
  }

  // ── Webhook ───────────────────────────────────────────────────────────────────

  async handleWebhook(rawBody, signature) {
    if (!stripe) return;
    let event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, STRIPE_WEBHOOK_SECRET);
    } catch (err) {
      throw Object.assign(new Error(`Webhook error: ${err.message}`), { status: 400 });
    }

    switch (event.type) {
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        await this._onSubscriptionUpdated(event.data.object); break;
      case 'customer.subscription.deleted':
        await this._onSubscriptionDeleted(event.data.object); break;
      case 'invoice.payment_succeeded':
        await this._onPaymentSucceeded(event.data.object); break;
      case 'invoice.payment_failed':
        await this._onPaymentFailed(event.data.object); break;
    }
  }

  async _onSubscriptionUpdated(s) {
    const { userId, planId, interval } = s.metadata || {};
    let sub = await Subscription.findOne({ 'stripe.subscriptionId': s.id });
    if (!sub && userId && planId && ['active', 'trialing'].includes(s.status)) {
      await Subscription.updateMany({ user: userId, status: 'active' }, { status: 'cancelled', cancelledAt: new Date() });
      sub = await Subscription.create({
        user: userId, plan: planId, status: 'active', interval: interval || 'monthly',
        stripe: { subscriptionId: s.id, customerId: s.customer },
      });
    }
    if (!sub) return;
    sub.status = s.status === 'active' ? 'active' : s.status === 'past_due' ? 'past_due'
      : s.status === 'trialing' ? 'trialing' : s.status === 'incomplete' ? 'active' : sub.status;
    sub.cancelAtPeriodEnd = s.cancel_at_period_end;
    sub.currentPeriodStart = new Date(s.current_period_start * 1000);
    sub.currentPeriodEnd = new Date(s.current_period_end * 1000);
    if (s.canceled_at) sub.cancelledAt = new Date(s.canceled_at * 1000);
    await sub.save();
  }

  async _onSubscriptionDeleted(s) {
    await Subscription.findOneAndUpdate({ 'stripe.subscriptionId': s.id }, { status: 'cancelled', cancelledAt: new Date() });
  }

  async _onPaymentSucceeded(invoice) {
    // subscription_create is handled by confirm() — skip to avoid duplicate Payment records
    if (!invoice.subscription || invoice.billing_reason === 'subscription_create') return;
    const sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription });
    if (!sub) return;
    const dupe = await Payment.findOne({ 'stripe.invoiceId': invoice.id });
    if (dupe) return;
    const [stripeSub, plan] = await Promise.all([
      stripe.subscriptions.retrieve(invoice.subscription),
      Plan.findById(sub.plan),
    ]);
    await Payment.create({
      user: sub.user, subscription: sub._id,
      amount: invoice.amount_paid, amountUsd: plan?.price || 0,
      currency: invoice.currency, status: 'succeeded',
      stripe: { paymentIntentId: invoice.payment_intent, invoiceId: invoice.id },
      periodStart: new Date(stripeSub.current_period_start * 1000),
      periodEnd: new Date(stripeSub.current_period_end * 1000),
      description: `Renewal — ${plan?.name || 'plan'}`,
    });
  }

  async _onPaymentFailed(invoice) {
    const sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription });
    if (!sub) return;
    const dupe = await Payment.findOne({ 'stripe.invoiceId': invoice.id });
    if (dupe) return;
    await Payment.create({
      user: sub.user, subscription: sub._id,
      amount: invoice.amount_due, currency: invoice.currency, status: 'failed',
      stripe: { paymentIntentId: invoice.payment_intent, invoiceId: invoice.id },
      description: 'Payment failed',
    });
  }
}

module.exports = new StripeProvider();
