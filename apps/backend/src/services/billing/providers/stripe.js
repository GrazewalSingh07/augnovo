const Stripe = require('stripe');
const PaymentProvider = require('./base');
const { Plan, Subscription, Payment, User, Bot, Message } = require('@augnovo/db');
const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, DASHBOARD_URL } = require('../../../config');
const { sendEmail, escapeHtml } = require('../../../utils/email');
const { invalidateEntitlements } = require('../../entitlementsService');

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
      status: { $in: ['active', 'trialing', 'past_due', 'incomplete'] },
    }).populate('plan').populate('pendingPlanChange.planId', 'name price slug').lean();
    if (!sub) return null;

    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const [botCount, messageCount] = await Promise.all([
      Bot.countDocuments({ owner: userId, deletedAt: null }),
      Message.countDocuments({
        bot: { $in: await Bot.find({ owner: userId }).distinct('_id') },
        role: 'user',
        createdAt: { $gte: monthStart },
      }),
    ]);

    return { ...sub, cancelAtPeriodEnd: sub.cancelAtPeriodEnd || false, usage: { bots: botCount, messagesThisMonth: messageCount } };
  }

  // ── Checkout (new subscription or upgrade/downgrade) ─────────────────────────

  async createCheckoutSession(userId, planId, interval = 'monthly', couponId = null) {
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
    if (activeSub?.stripe?.subscriptionId) {
      const existingStripeSub = await stripe.subscriptions.retrieve(activeSub.stripe.subscriptionId);
      const currentItemId = existingStripeSub.items.data[0]?.id;
      const currentPriceId = existingStripeSub.items.data[0]?.price?.id;

      if (currentPriceId === priceId) {
        throw Object.assign(new Error('Already subscribed to this plan'), { status: 400 });
      }

      const currentPlanDoc = await Plan.findById(activeSub.plan);
      const isDowngrade = plan.price < (currentPlanDoc?.price || 0);

      // ── Downgrade: schedule for next renewal, don't touch Stripe yet ───────
      // User keeps current features until the period ends. At renewal webhook,
      // we apply the new price in Stripe before the invoice is generated.
      if (isDowngrade) {
        const renewalDate = activeSub.currentPeriodEnd
          ? new Date(activeSub.currentPeriodEnd)
          : new Date(existingStripeSub.current_period_end * 1000);

        await Subscription.findByIdAndUpdate(activeSub._id, {
          pendingPlanChange: {
            planId,
            priceId,
            interval,
            type: 'downgrade',
            effectiveDate: renewalDate,
          },
        });

        return {
          provider: this.name,
          isScheduledDowngrade: true,
          effectiveDate: renewalDate,
          plan: planData,
          currentPlan: currentPlan ? { name: currentPlan.name, price: currentPlan.price } : null,
        };
      }

      // ── Upgrade: immediate effect with proration ──────────────────────────
      // Clear any pending downgrade since user is upgrading now.
      await Subscription.findByIdAndUpdate(activeSub._id, {
        $unset: { pendingPlanChange: 1 },
      });

      const updatedSub = await stripe.subscriptions.update(activeSub.stripe.subscriptionId, {
        items: [{ id: currentItemId, price: priceId }],
        proration_behavior: 'always_invoice',
        expand: ['latest_invoice.payment_intent'],
        metadata: { userId: userId.toString(), planId: planId.toString(), interval },
      });

      await Subscription.findByIdAndUpdate(activeSub._id, {
        plan: planId,
        interval,
        currentPeriodStart: new Date(updatedSub.current_period_start * 1000),
        currentPeriodEnd: new Date(updatedSub.current_period_end * 1000),
      });

      const pi = updatedSub.latest_invoice?.payment_intent;
      const invoice = updatedSub.latest_invoice;

      // Auto-charged on saved card — record payment inline
      if (pi && pi.status === 'succeeded') {
        const dupe = await Payment.findOne({ 'stripe.paymentIntentId': pi.id });
        if (!dupe) {
          await Payment.create({
            user: userId, subscription: activeSub._id,
            amount: pi.amount, amountUsd: plan?.price || 0,
            currency: pi.currency, status: 'succeeded',
            stripe: { paymentIntentId: pi.id, invoiceId: invoice?.id || null },
            periodStart: new Date(updatedSub.current_period_start * 1000),
            periodEnd: new Date(updatedSub.current_period_end * 1000),
            description: `Upgrade to ${plan.name} — ${interval}`,
          });
        }
        return {
          provider: this.name, subscriptionId: updatedSub.id,
          clientSecret: null, plan: planData, interval,
          currentPlan: currentPlan ? { name: currentPlan.name, price: currentPlan.price } : null,
          isUpgrade: true,
        };
      }

      // Requires card confirmation (3DS or no saved card)
      if (pi && pi.client_secret) {
        return {
          provider: this.name, subscriptionId: updatedSub.id,
          clientSecret: pi.client_secret, plan: planData, interval,
          currentPlan: currentPlan ? { name: currentPlan.name, price: currentPlan.price } : null,
          isUpgrade: true,
        };
      }

      return {
        provider: this.name, subscriptionId: updatedSub.id,
        clientSecret: null, plan: planData, interval,
        currentPlan: currentPlan ? { name: currentPlan.name, price: currentPlan.price } : null,
        isUpgrade: true,
      };
    }

    // ── New subscription ─────────────────────────────────────────────────────
    // Apply coupon discount via a Stripe coupon if provided
    let stripeCouponId = null;
    if (couponId) {
      const { Coupon } = require('@augnovo/db');
      const coupon = await Coupon.findById(couponId);
      if (coupon?.isActive) {
        const dur = coupon.duration || 'once';
        const stripeCoupon = await stripe.coupons.create({
          ...(coupon.type === 'percentage'
            ? { percent_off: coupon.value }
            : { amount_off: Math.round(coupon.value * 100), currency: 'gbp' }),
          duration: dur,
          ...(dur === 'repeating' && coupon.durationInMonths ? { duration_in_months: coupon.durationInMonths } : {}),
          name: coupon.code,
        });
        stripeCouponId = stripeCoupon.id;
        // Mark coupon as used
        await Coupon.findByIdAndUpdate(couponId, {
          $inc: { usedCount: 1 },
          $addToSet: { usedBy: userId },
        });
      }
    }

    const subParams = {
      customer: customerId,
      items: [{ price: priceId }],
      payment_behavior: 'default_incomplete',
      payment_settings: { save_default_payment_method: 'on_subscription' },
      expand: ['latest_invoice.payment_intent'],
      metadata: { userId: userId.toString(), planId: planId.toString(), interval },
    };
    if (stripeCouponId) subParams.discounts = [{ coupon: stripeCouponId }];

    const stripeSub = await stripe.subscriptions.create(subParams);
    const pi = stripeSub.latest_invoice?.payment_intent;

    // Coupon made invoice £0 — Stripe auto-paid it, no payment_intent created.
    // Activate in DB immediately so confirm() is not needed.
    if (!pi) {
      await Subscription.updateMany({ user: userId, status: 'active' }, { status: 'cancelled', cancelledAt: new Date() });
      await Subscription.create({
        user: userId, plan: planId, status: 'active', interval,
        stripe: { subscriptionId: stripeSub.id, customerId: stripeSub.customer },
        currentPeriodStart: new Date(stripeSub.current_period_start * 1000),
        currentPeriodEnd: new Date(stripeSub.current_period_end * 1000),
      });
      invalidateEntitlements(userId);
      return {
        provider: this.name,
        subscriptionId: stripeSub.id,
        clientSecret: null,
        plan: planData,
        interval,
        currentPlan: null,
      };
    }

    return {
      provider: this.name,
      subscriptionId: stripeSub.id,
      clientSecret: pi.client_secret,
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
      invalidateEntitlements(existing.user);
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

    invalidateEntitlements(userId);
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

  // ── Upgrade preview — proration without executing ───────────────────────────
  async previewUpgrade(userId, planId, interval = 'monthly') {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
    const [plan, activeSub] = await Promise.all([
      Plan.findById(planId),
      Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } }),
    ]);
    if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404 });

    const priceId = interval === 'yearly' ? plan.stripe?.yearlyPriceId : plan.stripe?.monthlyPriceId;
    const currentPlan = activeSub ? await Plan.findById(activeSub.plan).select('name price').lean() : null;
    const isDowngrade = currentPlan && plan.price < currentPlan.price;

    let proratedAmount = null;
    if (activeSub?.stripe?.subscriptionId && priceId && !isDowngrade) {
      try {
        const existingSub = await stripe.subscriptions.retrieve(activeSub.stripe.subscriptionId);
        const currentItemId = existingSub.items.data[0]?.id;
        const invoice = await stripe.invoices.retrieveUpcoming({
          customer: existingSub.customer,
          subscription: activeSub.stripe.subscriptionId,
          subscription_items: [{ id: currentItemId, price: priceId }],
          subscription_proration_behavior: 'always_invoice',
        });
        proratedAmount = invoice.amount_due / 100;
      } catch {}
    }

    return {
      plan: { name: plan.name, price: plan.price, limits: plan.limits, features: plan.features },
      currentPlan: currentPlan ? { name: currentPlan.name, price: currentPlan.price } : null,
      isDowngrade,
      proratedAmount,
      interval,
      hasExistingSubscription: !!activeSub?.stripe?.subscriptionId,
    };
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

  // ── Cancel pending plan change ────────────────────────────────────────────────

  async cancelPlanChange(userId) {
    const sub = await Subscription.findOne({ user: userId, status: 'active' });
    if (!sub?.pendingPlanChange?.planId) {
      throw Object.assign(new Error('No pending plan change to cancel'), { status: 404 });
    }
    await Subscription.findByIdAndUpdate(sub._id, { $unset: { pendingPlanChange: 1 } });
    return { message: 'Plan change cancelled — your current plan will continue' };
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
      case 'checkout.session.completed':
        await this._onCheckoutCompleted(event.data.object); break;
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
    if (s.status === 'incomplete_expired') {
      sub.status = 'cancelled';
      sub.cancelledAt = new Date();
      await sub.save();
      return;
    }
    sub.status = s.status === 'active' ? 'active'
      : s.status === 'past_due' ? 'past_due'
      : s.status === 'trialing' ? 'trialing'
      : s.status === 'incomplete' ? 'incomplete'
      : sub.status;
    sub.cancelAtPeriodEnd = s.cancel_at_period_end;
    sub.currentPeriodStart = new Date(s.current_period_start * 1000);
    sub.currentPeriodEnd = new Date(s.current_period_end * 1000);
    if (s.canceled_at) sub.cancelledAt = new Date(s.canceled_at * 1000);
    // Update plan if metadata changed (upgrade/downgrade path)
    if (planId && planId !== sub.plan?.toString()) sub.plan = planId;
    if (interval) sub.interval = interval;
    await sub.save();
    invalidateEntitlements(sub.user);
  }

  async _onSubscriptionDeleted(s) {
    const sub = await Subscription.findOneAndUpdate(
      { 'stripe.subscriptionId': s.id },
      { status: 'cancelled', cancelledAt: new Date() },
      { new: true },
    );
    if (sub) {
      invalidateEntitlements(sub.user);
      this._sendRenewalEmail(sub.user, 'cancelled', null, sub.currentPeriodEnd).catch(() => {});
    }
  }

  async _onPaymentSucceeded(invoice) {
    if (!invoice.subscription) return;

    const sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription });
    if (!sub) return;

    // For the first payment, activate the subscription in case confirm() was never called
    // (user closed the tab before redirect). Idempotent — dedup check below handles doubles.
    if (invoice.billing_reason === 'subscription_create' && sub.status !== 'active') {
      sub.status = 'active';
    }

    const stripeSub = await stripe.subscriptions.retrieve(invoice.subscription);

    // Apply pending downgrade if it was due at this renewal
    if (sub.pendingPlanChange?.planId && sub.pendingPlanChange?.effectiveDate) {
      const effectiveDate = new Date(sub.pendingPlanChange.effectiveDate);
      if (effectiveDate <= new Date()) {
        const { planId, priceId, interval: newInterval } = sub.pendingPlanChange;
        try {
          const currentItemId = stripeSub.items.data[0]?.id;
          // Swap to the new (lower) price — no immediate invoice (renewal already processed)
          await stripe.subscriptions.update(sub.stripe.subscriptionId, {
            items: [{ id: currentItemId, price: priceId }],
            proration_behavior: 'none',
            metadata: { planId: planId.toString(), interval: newInterval },
          });
          sub.plan = planId;
          sub.interval = newInterval;
        } catch (err) {
          console.error('[billing] failed to apply pending downgrade:', err.message);
        }
        sub.pendingPlanChange = undefined;
      }
    }

    // Update period dates — belt-and-suspenders alongside customer.subscription.updated
    sub.status = 'active';
    sub.currentPeriodStart = new Date(stripeSub.current_period_start * 1000);
    sub.currentPeriodEnd = new Date(stripeSub.current_period_end * 1000);
    sub.creditAlert50Sent = false;   // reset alerts for new billing period
    sub.creditAlert90Sent = false;
    sub.creditAlert100Sent = false;
    sub.bonusCredits = 0;           // bonus credits reset each period
    await sub.save();
    invalidateEntitlements(sub.user);

    // Record payment (idempotent)
    const dupe = await Payment.findOne({ 'stripe.invoiceId': invoice.id });
    if (!dupe) {
      const plan = await Plan.findById(sub.plan);
      await Payment.create({
        user: sub.user, subscription: sub._id,
        amount: invoice.amount_paid, amountUsd: plan?.price || 0,
        currency: invoice.currency, status: 'succeeded',
        stripe: { paymentIntentId: invoice.payment_intent, invoiceId: invoice.id },
        invoiceUrl: invoice.hosted_invoice_url || invoice.invoice_pdf || null,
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

  // ── Credit top-up checkout ────────────────────────────────────────────────────

  async buyCredits(userId, couponCode = null, amountDollars = 50) {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
    const user = await User.findById(userId);
    if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
    const customerId = await this._ensureCustomer(user, userId);

    const CREDITS_PER_DOLLAR = 20;
    const credits = Math.floor(amountDollars * CREDITS_PER_DOLLAR);

    const sessionParams = {
      customer: customerId,
      payment_method_types: ['card'],
      mode: 'payment',
      line_items: [{
        price_data: {
          currency: 'gbp',
          unit_amount: Math.round(amountDollars * 100),
          product_data: { name: `${credits.toLocaleString()} Augnovo Credits` },
        },
        quantity: 1,
      }],
      success_url: `${DASHBOARD_URL || 'https://app.augnovo.com'}/billing?credits=success`,
      cancel_url:  `${DASHBOARD_URL || 'https://app.augnovo.com'}/billing`,
      invoice_creation: { enabled: true },
      metadata: { userId: userId.toString(), type: 'credit_topup', credits: String(credits), couponCode: couponCode || '' },
    };

    // Apply coupon discount if provided — do NOT mark as used yet, only on payment success
    if (couponCode) {
      const { Coupon } = require('@augnovo/db');
      const coupon = await Coupon.findOne({ code: couponCode.toUpperCase().trim(), isActive: true });
      if (coupon && !(coupon.usedBy.map(String).includes(String(userId)))) {
        const stripeCoupon = await stripe.coupons.create({
          ...(coupon.type === 'percentage'
            ? { percent_off: coupon.value }
            : { amount_off: Math.round(coupon.value * 100), currency: 'gbp' }),
          duration: 'once', name: coupon.code,
        });
        sessionParams.discounts = [{ coupon: stripeCoupon.id }];
      }
    }

    const session = await stripe.checkout.sessions.create(sessionParams);
    return { url: session.url };
  }

  async _onCheckoutCompleted(session) {
    if (session.metadata?.type !== 'credit_topup') return;
    const { userId, credits, couponCode } = session.metadata;
    if (!userId || !credits) return;

    const creditsToAdd = parseInt(credits, 10);
    await Subscription.findOneAndUpdate(
      { user: userId, status: 'active' },
      { $inc: { bonusCredits: creditsToAdd } },
    );

    // Mark coupon as used only now that payment succeeded
    if (couponCode) {
      const { Coupon } = require('@augnovo/db');
      await Coupon.findOneAndUpdate(
        { code: couponCode.toUpperCase().trim() },
        { $inc: { usedCount: 1 }, $addToSet: { usedBy: userId } },
      );
    }

    // Fetch invoice URL if Stripe created one
    let invoiceUrl = null;
    if (session.invoice) {
      try {
        const inv = await stripe.invoices.retrieve(session.invoice);
        invoiceUrl = inv.invoice_pdf || inv.hosted_invoice_url || null;
      } catch {}
    }

    await Payment.create({
      user: userId,
      amount: session.amount_total,
      amountUsd: session.amount_total / 100,
      currency: session.currency,
      status: 'succeeded',
      stripe: { paymentIntentId: session.payment_intent, invoiceId: session.invoice || null },
      invoiceUrl,
      description: `Credit top-up — ${creditsToAdd.toLocaleString()} credits`,
    });

    this._sendCreditTopupEmail(userId, creditsToAdd).catch(() => {});
  }

  async _sendCreditTopupEmail(userId, credits) {
    const user = await User.findById(userId).select('email name').lean();
    if (!user?.email) return;
    const portalUrl = DASHBOARD_URL ? `${DASHBOARD_URL}/billing` : 'https://app.augnovo.com/billing';
    await sendEmail({
      to: user.email,
      subject: `${credits.toLocaleString()} credits added to your Augnovo account`,
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:32px 20px;color:#1a1a2e;">
          <h2 style="margin:0 0 16px 0;font-size:18px;">Credits added successfully</h2>
          <p>Hi ${user.name || 'there'},</p>
          <p><strong>${credits.toLocaleString()} credits</strong> have been added to your account and are available immediately.</p>
          <p><a href="${portalUrl}" style="color:#7C3AED;">View your billing →</a></p>
        </div>
      `,
    });
  }

  // ── Credit usage alerts (50%, 90%, 100%) ──────────────────────────────────────

  async sendCreditAlerts() {
    const { TokenUsage } = require('@augnovo/db');
    const subs = await Subscription.find({
      status: 'active',
      $or: [{ creditAlert50Sent: false }, { creditAlert90Sent: false }, { creditAlert100Sent: false }],
    }).populate('plan');
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

    for (const sub of subs) {
      const planLimit = sub.plan?.limits?.creditsPerMonth;
      if (!planLimit || planLimit >= 999999999) continue;
      const totalLimit = planLimit + (sub.bonusCredits || 0);

      const usage = await TokenUsage.aggregate([
        { $match: { user: sub.user, createdAt: { $gte: monthStart } } },
        { $group: { _id: null, total: { $sum: '$credits' } } },
      ]);
      const used = usage[0]?.total || 0;
      const pct = used / totalLimit;

      if (pct >= 1 && sub.creditAlert100Sent === false) {
        await sub.updateOne({ creditAlert100Sent: true });
        this._sendCreditAlertEmail(sub.user, used, totalLimit, 100).catch(() => {});
      } else if (pct >= 0.9 && sub.creditAlert90Sent === false) {
        await sub.updateOne({ creditAlert90Sent: true });
        this._sendCreditAlertEmail(sub.user, used, totalLimit, 90).catch(() => {});
      } else if (pct >= 0.5 && sub.creditAlert50Sent === false) {
        await sub.updateOne({ creditAlert50Sent: true });
        this._sendCreditAlertEmail(sub.user, used, totalLimit, 50).catch(() => {});
      }
    }
  }

  async _sendCreditAlertEmail(userId, used, limit, threshold) {
    const user = await User.findById(userId).select('email name').lean();
    if (!user?.email) return;
    const portalUrl = DASHBOARD_URL ? `${DASHBOARD_URL}/billing` : 'https://app.augnovo.com/billing';
    const pct = Math.min(Math.round((used / limit) * 100), 100);

    const isExhausted = threshold === 100;
    const subject = isExhausted
      ? 'Your Augnovo credits are used up for this month'
      : `You've used ${pct}% of your Augnovo credits this month`;
    const headline = isExhausted ? 'You\'ve used all your credits' : `You've used ${pct}% of your credits`;
    const body = isExhausted
      ? `You've used all <strong>${limit.toLocaleString()} credits</strong> for this month. Your chatbots are now responding with a fallback message asking visitors to contact you directly. Top up to restore full responses.`
      : `You've used <strong>${used.toLocaleString()} of ${limit.toLocaleString()} credits</strong> (${pct}%) this month.${threshold === 90 ? ' Top up now to avoid your chatbots switching to fallback responses.' : ''}`;

    await sendEmail({
      to: user.email,
      subject,
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:32px 20px;color:#1a1a2e;">
          <h2 style="margin:0 0 16px 0;font-size:18px;">${headline}</h2>
          <p>Hi ${escapeHtml(user.name || 'there')},</p>
          <p>${body}</p>
          <p style="margin-top:20px;">
            <a href="${portalUrl}?buy=credits" style="background:#7C3AED;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none;font-weight:600;">
              ${isExhausted ? 'Buy credits to resume' : 'Buy more credits'}
            </a>
          </p>
          <p style="margin-top:12px;font-size:13px;color:#666;">Or <a href="${portalUrl}" style="color:#7C3AED;">upgrade your plan</a> for a higher monthly allowance.</p>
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
      invoiceUrl: invoice.hosted_invoice_url || invoice.invoice_pdf || null,
      periodStart: new Date(stripeSub.current_period_start * 1000),
      periodEnd: new Date(stripeSub.current_period_end * 1000),
      description: `${plan?.name || 'Plan'} — ${sub.interval || 'monthly'} (first payment)`,
    });
  }
}

module.exports = new StripeProvider();
