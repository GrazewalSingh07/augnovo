const Stripe = require('stripe');
const PaymentProvider = require('./base');
const { Plan, Subscription, Payment, User, Bot, Message } = require('@augnovo/db');
const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, DASHBOARD_URL } = require('../../../config');
const { sendEmail, escapeHtml } = require('../../../utils/email');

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

  // ── Checkout (new subscription or upgrade/downgrade) ─────────────────────────

  async createCheckoutSession(userId, planId, interval = 'monthly') {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });

    const [user, plan] = await Promise.all([User.findById(userId), Plan.findById(planId)]);
    if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404 });
    if (plan.isFree) throw Object.assign(new Error('Cannot checkout free plan'), { status: 400 });

    const priceId = interval === 'yearly' ? plan.stripe?.yearlyPriceId : plan.stripe?.monthlyPriceId;
    if (!priceId) throw Object.assign(new Error('Stripe price not configured for this plan'), { status: 400 });

    const planData = { name: plan.name, price: plan.price, limits: plan.limits, features: plan.features };
    const activeSub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
    const currentPlan = activeSub ? await Plan.findById(activeSub.plan).select('name price').lean() : null;

    const customerId = await this._ensureCustomer(user, userId);

    // ── Upgrade / downgrade (existing subscription) ──────────────────────────
    // Use subscriptions.update so Stripe handles proration in-place.
    // This keeps the same subscription ID and charges/credits the difference immediately.
    if (activeSub?.stripe?.subscriptionId) {
      const existingStripeSub = await stripe.subscriptions.retrieve(activeSub.stripe.subscriptionId);
      const currentItemId = existingStripeSub.items.data[0]?.id;
      const currentPriceId = existingStripeSub.items.data[0]?.price?.id;

      // Already on this exact price — nothing to do
      if (currentPriceId === priceId) {
        throw Object.assign(new Error('Already subscribed to this plan'), { status: 400 });
      }

      const updatedSub = await stripe.subscriptions.update(activeSub.stripe.subscriptionId, {
        items: [{ id: currentItemId, price: priceId }],
        proration_behavior: 'always_invoice', // charge/credit the difference immediately
        expand: ['latest_invoice.payment_intent'],
        metadata: { userId: userId.toString(), planId: planId.toString(), interval },
      });

      // Update our DB record immediately (webhook will also update but this is faster)
      await Subscription.findByIdAndUpdate(activeSub._id, {
        plan: planId,
        interval,
        currentPeriodStart: new Date(updatedSub.current_period_start * 1000),
        currentPeriodEnd: new Date(updatedSub.current_period_end * 1000),
      });

      const pi = updatedSub.latest_invoice?.payment_intent;
      const invoice = updatedSub.latest_invoice;

      // Upgrade auto-charged on saved card — pi is already succeeded, no UI needed
      if (pi && pi.status === 'succeeded') {
        const dupe = await Payment.findOne({ 'stripe.paymentIntentId': pi.id });
        if (!dupe) {
          await Payment.create({
            user: userId,
            subscription: activeSub._id,
            amount: pi.amount,
            amountUsd: plan?.price || 0,
            currency: pi.currency,
            status: 'succeeded',
            stripe: { paymentIntentId: pi.id, invoiceId: invoice?.id || null },
            periodStart: new Date(updatedSub.current_period_start * 1000),
            periodEnd: new Date(updatedSub.current_period_end * 1000),
            description: `Upgrade to ${plan.name} — ${interval}`,
          });
        }
        return {
          provider: this.name,
          subscriptionId: updatedSub.id,
          clientSecret: null,
          plan: planData,
          interval,
          currentPlan: currentPlan ? { name: currentPlan.name, price: currentPlan.price } : null,
          isUpgrade: true,
        };
      }

      // Upgrade requires payment confirmation (no saved card / 3DS required)
      if (pi && pi.client_secret) {
        return {
          provider: this.name,
          subscriptionId: updatedSub.id,
          clientSecret: pi.client_secret,
          plan: planData,
          interval,
          currentPlan: currentPlan ? { name: currentPlan.name, price: currentPlan.price } : null,
          isUpgrade: true,
        };
      }

      // Downgrade — credit issued to next invoice, no immediate charge
      return {
        provider: this.name,
        subscriptionId: updatedSub.id,
        clientSecret: null,
        plan: planData,
        interval,
        currentPlan: currentPlan ? { name: currentPlan.name, price: currentPlan.price } : null,
        isDowngrade: true,
      };
    }

    // ── New subscription ─────────────────────────────────────────────────────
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
      currentPlan: null,
    };
  }

  // ── Confirm (called after Stripe redirects back with payment_intent) ────────

  async confirm(userId, { paymentIntentId }) {
    if (!stripe || !paymentIntentId) return null;

    const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
    if (!pi?.invoice) return null;

    const invoice = await stripe.invoices.retrieve(pi.invoice);
    if (!invoice?.subscription) return null;

    const stripeSub = await stripe.subscriptions.retrieve(invoice.subscription);
    const { planId, interval } = stripeSub.metadata || {};

    // Check if we already have this subscription in DB
    const existing = await Subscription.findOne({ 'stripe.subscriptionId': stripeSub.id });
    if (existing) {
      existing.status = 'active';
      existing.plan = planId || existing.plan;
      existing.interval = interval || existing.interval;
      existing.currentPeriodStart = new Date(stripeSub.current_period_start * 1000);
      existing.currentPeriodEnd = new Date(stripeSub.current_period_end * 1000);
      await existing.save();
      // Record payment if not already recorded
      await this._recordPaymentIfNew(existing, invoice, stripeSub, pi);
      return existing;
    }

    // New subscription activation
    await Subscription.updateMany({ user: userId, status: 'active' }, { status: 'cancelled', cancelledAt: new Date() });

    const sub = await Subscription.create({
      user: userId, plan: planId || null, status: 'active',
      interval: interval || 'monthly',
      stripe: { subscriptionId: stripeSub.id, customerId: stripeSub.customer },
      currentPeriodStart: new Date(stripeSub.current_period_start * 1000),
      currentPeriodEnd: new Date(stripeSub.current_period_end * 1000),
    });

    await this._recordPaymentIfNew(sub, invoice, stripeSub, pi);
    return sub;
  }

  // ── Reactivate a cancelled subscription ─────────────────────────────────────
  // Creates a brand-new subscription for the user's last plan.
  // Returns the same shape as createCheckoutSession so the frontend reuses checkout.

  async reactivateSubscription(userId) {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });

    // Find the most recent cancelled subscription to know what plan to restore
    const lastSub = await Subscription.findOne({ user: userId })
      .sort({ createdAt: -1 }).lean();

    if (!lastSub?.plan) throw Object.assign(new Error('No previous subscription found'), { status: 404 });

    return this.createCheckoutSession(userId, lastSub.plan.toString(), lastSub.interval || 'monthly');
  }

  // ── Customer portal (update card, download invoices, manage subscription) ───

  async getPortalUrl(userId) {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });

    const customerId = await this._getCustomerId(userId);
    if (!customerId) throw Object.assign(new Error('No billing account found'), { status: 404 });

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${DASHBOARD_URL || 'https://app.augnovo.com'}/billing`,
    });

    return { url: session.url };
  }

  // ── Cancel ────────────────────────────────────────────────────────────────────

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

  // ── Resume ────────────────────────────────────────────────────────────────────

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
    const customerId = await this._getCustomerId(userId);
    if (!customerId) return [];
    try {
      const methods = await stripe.paymentMethods.list({ customer: customerId, type: 'card' });
      return methods.data.map(m => ({
        id: m.id, brand: m.card.brand, last4: m.card.last4,
        expMonth: m.card.exp_month, expYear: m.card.exp_year, isDefault: false,
      }));
    } catch { return []; }
  }

  // ── Payment history ───────────────────────────────────────────────────────────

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

  // ── Webhook handlers ──────────────────────────────────────────────────────────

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

    const prevStatus = sub.status;
    sub.status = s.status === 'active' ? 'active'
      : s.status === 'past_due' ? 'past_due'
      : s.status === 'trialing' ? 'trialing'
      : s.status === 'incomplete' ? 'active'
      : sub.status;
    sub.cancelAtPeriodEnd = s.cancel_at_period_end;
    sub.currentPeriodStart = new Date(s.current_period_start * 1000);
    sub.currentPeriodEnd = new Date(s.current_period_end * 1000);
    if (s.canceled_at) sub.cancelledAt = new Date(s.canceled_at * 1000);
    // Update plan if metadata changed (upgrade/downgrade path)
    if (planId && planId !== sub.plan?.toString()) sub.plan = planId;
    if (interval) sub.interval = interval;
    await sub.save();
  }

  async _onSubscriptionDeleted(s) {
    const sub = await Subscription.findOneAndUpdate(
      { 'stripe.subscriptionId': s.id },
      { status: 'cancelled', cancelledAt: new Date() },
      { new: true },
    );
    // Notify user of cancellation
    if (sub) {
      this._sendRenewalEmail(sub.user, 'cancelled', null, sub.currentPeriodEnd).catch(() => {});
    }
  }

  async _onPaymentSucceeded(invoice) {
    // subscription_create billing_reason is handled by confirm() — skip to avoid duplicate records
    if (!invoice.subscription || invoice.billing_reason === 'subscription_create') return;

    const sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription });
    if (!sub) return;

    const stripeSub = await stripe.subscriptions.retrieve(invoice.subscription);

    // Update period dates — belt-and-suspenders alongside customer.subscription.updated
    sub.status = 'active';
    sub.currentPeriodStart = new Date(stripeSub.current_period_start * 1000);
    sub.currentPeriodEnd = new Date(stripeSub.current_period_end * 1000);
    await sub.save();

    // Record payment (idempotent)
    const dupe = await Payment.findOne({ 'stripe.invoiceId': invoice.id });
    if (!dupe) {
      const plan = await Plan.findById(sub.plan);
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

    // Send renewal success email
    this._sendRenewalEmail(sub.user, 'succeeded', invoice, sub.currentPeriodEnd).catch(() => {});
  }

  async _onPaymentFailed(invoice) {
    const sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription });
    if (!sub) return;

    sub.status = 'past_due';
    await sub.save();

    const dupe = await Payment.findOne({ 'stripe.invoiceId': invoice.id });
    if (!dupe) {
      await Payment.create({
        user: sub.user, subscription: sub._id,
        amount: invoice.amount_due, currency: invoice.currency, status: 'failed',
        stripe: { paymentIntentId: invoice.payment_intent, invoiceId: invoice.id },
        description: 'Payment failed — renewal',
      });
    }

    // Send renewal failure email
    this._sendRenewalEmail(sub.user, 'failed', invoice, null).catch(() => {});
  }

  // ── Email notifications ───────────────────────────────────────────────────────

  async _sendRenewalEmail(userId, event, invoice, nextRenewalDate) {
    const user = await User.findById(userId).select('email name').lean();
    if (!user?.email) return;

    const portalUrl = DASHBOARD_URL ? `${DASHBOARD_URL}/billing` : 'https://app.augnovo.com/billing';

    const templates = {
      succeeded: {
        subject: 'Your Augnovo subscription has been renewed',
        body: `
          <p>Hi ${escapeHtml(user.name || 'there')},</p>
          <p>Your Augnovo subscription has been renewed successfully.</p>
          ${invoice ? `<p><strong>Amount charged:</strong> $${(invoice.amount_paid / 100).toFixed(2)} ${invoice.currency?.toUpperCase()}</p>` : ''}
          ${nextRenewalDate ? `<p><strong>Next renewal:</strong> ${new Date(nextRenewalDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>` : ''}
          <p><a href="${portalUrl}" style="color:#7C3AED;">View billing details →</a></p>
        `,
      },
      failed: {
        subject: 'Action required: Your Augnovo payment failed',
        body: `
          <p>Hi ${escapeHtml(user.name || 'there')},</p>
          <p>We were unable to process your Augnovo subscription renewal payment.</p>
          ${invoice ? `<p><strong>Amount due:</strong> $${(invoice.amount_due / 100).toFixed(2)} ${invoice.currency?.toUpperCase()}</p>` : ''}
          <p>Please update your payment method to keep your subscription active.</p>
          <p><a href="${portalUrl}" style="color:#7C3AED;font-weight:600;">Update payment method →</a></p>
          <p style="color:#999;font-size:13px;">If not updated, your subscription will be cancelled after a few retry attempts.</p>
        `,
      },
      cancelled: {
        subject: 'Your Augnovo subscription has ended',
        body: `
          <p>Hi ${escapeHtml(user.name || 'there')},</p>
          <p>Your Augnovo subscription has been cancelled and is no longer active.</p>
          <p>You can resubscribe at any time from the billing page.</p>
          <p><a href="${portalUrl}" style="color:#7C3AED;">View plans →</a></p>
        `,
      },
    };

    const t = templates[event];
    if (!t) return;

    await sendEmail({
      to: user.email,
      subject: t.subject,
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:32px 20px;color:#1a1a2e;">
          <h2 style="margin:0 0 16px 0;font-size:18px;">${t.subject}</h2>
          ${t.body}
        </div>
      `,
    });
  }

  // ── Helpers ───────────────────────────────────────────────────────────────────

  async _ensureCustomer(user, userId) {
    let customerId = user.stripeCustomerId;
    if (customerId) {
      try { await stripe.customers.retrieve(customerId); return customerId; } catch { customerId = null; }
    }
    // Check legacy location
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
    return customerId;
  }

  async _getCustomerId(userId) {
    const user = await User.findById(userId).select('stripeCustomerId').lean();
    if (user?.stripeCustomerId) return user.stripeCustomerId;
    const sub = await Subscription.findOne({ user: userId, 'stripe.customerId': { $ne: null } });
    return sub?.stripe?.customerId || null;
  }

  async _recordPaymentIfNew(sub, invoice, stripeSub, pi) {
    if (!invoice?.id) return;
    const dupe = await Payment.findOne({ 'stripe.invoiceId': invoice.id });
    if (dupe) return;
    const plan = await Plan.findById(sub.plan);
    await Payment.create({
      user: sub.user, subscription: sub._id,
      amount: pi?.amount || invoice.amount_paid || 0,
      amountUsd: plan?.price || 0,
      currency: pi?.currency || invoice.currency || 'usd',
      status: 'succeeded',
      stripe: { paymentIntentId: pi?.id || invoice.payment_intent, invoiceId: invoice.id },
      periodStart: new Date(stripeSub.current_period_start * 1000),
      periodEnd: new Date(stripeSub.current_period_end * 1000),
      description: `${plan?.name || 'Plan'} — ${sub.interval || 'monthly'} (first payment)`,
    });
  }
}

module.exports = new StripeProvider();
