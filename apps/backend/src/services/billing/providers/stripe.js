const Stripe = require('stripe');
const PaymentProvider = require('./base');
const { Plan, Subscription, Payment, User, Bot, Message, Addon, Project, PortalLink } = require('@augnovo/db');
const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, DASHBOARD_URL } = require('../../../config');
const { sendBrandedEmail, escapeHtml } = require('../../../utils/email');
const { invalidateEntitlements } = require('../../entitlementsService');
const { validateCoupon, computeDiscount, consumeCoupon, reserveCoupon, releaseCoupon } = require('../../../utils/coupons');

// True only when a coupon wipes the whole charge AND never lapses, so the
// add-on can never produce an invoice. Everything else — including a 3-month
// free trial — will bill eventually and therefore needs a card on file.
const coveredForever = (coupon) =>
  !!coupon
  && coupon.type === 'percentage'
  && Number(coupon.value) >= 100
  && (coupon.duration || 'once') === 'forever';
const { monthlyWindowStart } = require('../../../utils/billingPeriod');
const { createPaymentOnce, claimCreditsGrant } = require('../paymentLedger');

const stripe = STRIPE_SECRET_KEY ? new Stripe(STRIPE_SECRET_KEY) : null;

// Webhook payloads render at the ACCOUNT's API version. On newer accounts
// (2025-03-31+) current_period_start/end moved OFF the Subscription onto its
// items — reading them from the top level yields undefined and
// `new Date(undefined * 1000)` = Invalid Date, which crashes the save and
// makes Stripe retry the event forever. Read from either location; return
// null (never an invalid Date) when absent so callers can skip the update.
const subPeriods = (s) => {
  const item = s?.items?.data?.[0];
  const start = s?.current_period_start ?? item?.current_period_start ?? null;
  const end = s?.current_period_end ?? item?.current_period_end ?? null;
  return {
    start: start ? new Date(start * 1000) : null,
    end: end ? new Date(end * 1000) : null,
  };
};

// A subscription carries the plan item plus zero or more add-on items
// (prices stamped with metadata.addon by seeds/addons.js). Plan swaps must
// only ever touch the plan item — never assume items.data[0] is the plan.
const isAddonItem = (item) => !!item?.price?.metadata?.addon;
// Test plans (test-starter, test-pro, test) are the only ones that may hold
// £1 test add-ons.
const isTestPlan = (slug) => !!slug && String(slug).startsWith('test');

// Renewal non-payment: bots keep answering this long after the first failed
// charge; the one automatic retry runs at the end of it; failure cancels.
// Mirrored in widgetService (chat gate) and jobs/addonLifecycle (retry).
const PAST_DUE_GRACE_HOURS = 24;

// £1 of top-up = 1,800 credits — shared by the purchase, the quote
// (routes/billing.js) and the refund sync.
const CREDITS_PER_DOLLAR = 1800;
const { enterpriseTerms } = require('../../../utils/enterpriseTerms');
const planItemOf = (stripeSub) => (stripeSub?.items?.data || []).find((i) => !isAddonItem(i)) || stripeSub?.items?.data?.[0];
const addonItemsOf = (stripeSub) => (stripeSub?.items?.data || []).filter(isAddonItem);

class StripeProvider extends PaymentProvider {
  get name() { return 'stripe'; }

  // ── Plans ───────────────────────────────────────────────────────────────────

  async getPlans() {
    // Public: never ship Stripe/Razorpay ids or internal rate settings
    return Plan.find({ isActive: true }).select('-stripe -razorpay -overage -tokenRate -overageCapGBP').sort({ sortOrder: 1 }).lean();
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

    const { enterprise, stripe: stripeIds, razorpay, usageBilledTokens, usageBilledWindowStart, ...safe } = sub;
    let pastDue = null;
    if (sub.status === 'past_due' && sub.pastDueSince) {
      const since = new Date(sub.pastDueSince);
      const deadline = new Date(since.getTime() + PAST_DUE_GRACE_HOURS * 3600 * 1000);
      pastDue = {
        since,
        botsStopAt: deadline,
        retryAt: deadline,
        retried: (sub.paymentRetries?.count || 0) > 0,
        removes: await this.whatCancellationRemoves(userId, sub),
      };
    }
    // What the coupon on this plan actually does at renewal: the customer
    // must read "renews on <date>" together with "free until <date>, card
    // not charged" — not infer it.
    const discount = sub.couponUsed && stripeIds?.subscriptionId
      ? await this._planDiscountInfo(sub, stripeIds.subscriptionId).catch((e) => { console.error('[billing] plan discount info failed:', e.message); return null; })
      : null;
    return {
      ...safe,
      pastDue,
      discount,
      // Internal-only fields stay internal (billing notes, who assigned it, gateway ids)
      enterprise: enterprise ? { customBotLimit: enterprise.customBotLimit, customCreditLimit: enterprise.customCreditLimit, customStorageMBLimit: enterprise.customStorageMBLimit, customTeamLimit: enterprise.customTeamLimit } : undefined,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd || false,
      usage: { bots: botCount, messagesThisMonth: messageCount },
    };
  }

  // The plan coupon's terms as Stripe will apply them: when the discount
  // ends (Stripe's own `end` on the item discount for repeating coupons),
  // and what the next invoice will actually charge (Stripe's preview), so
  // the billing page can say "free until 4 January, then £69/month".
  async _planDiscountInfo(sub, stripeSubscriptionId) {
    const { Coupon } = require('@augnovo/db');
    const coupon = await Coupon.findById(sub.couponUsed).lean();
    if (!coupon) return null;
    const stripeSub = await stripe.subscriptions.retrieve(stripeSubscriptionId, { expand: ['items.data.discounts', 'discounts'] });
    const item = planItemOf(stripeSub) || stripeSub.items?.data?.[0];
    const sd = (item?.discounts || []).concat(stripeSub.discounts || []).map((d) => (typeof d === 'object' ? d : null)).find(Boolean) || stripeSub.discount || null;
    const duration = coupon.duration || 'once';
    let endsAt = null;
    if (sd?.end) endsAt = new Date(sd.end * 1000);
    else if (duration === 'repeating' && coupon.durationInMonths) {
      const d = new Date(sub.currentPeriodStart || sub.createdAt || Date.now());
      d.setMonth(d.getMonth() + coupon.durationInMonths);
      endsAt = d;
    } else if (duration === 'once') endsAt = sub.currentPeriodEnd || null;
    let nextCharge = null;
    try {
      const preview = stripe.invoices.createPreview
        ? await stripe.invoices.createPreview({ subscription: stripeSubscriptionId })
        : await stripe.invoices.retrieveUpcoming({ subscription: stripeSubscriptionId });
      nextCharge = (preview?.amount_due ?? 0) / 100;
    } catch (e) { /* no upcoming invoice (cancelling) — leave null */ }
    const stillApplies = !!sd && (duration === 'forever' || !endsAt || endsAt.getTime() > Date.now());
    return {
      code: coupon.code,
      type: coupon.type,
      value: coupon.value,
      duration,
      months: duration === 'repeating' ? (coupon.durationInMonths || null) : null,
      endsAt,
      active: stillApplies,
      nextCharge,
      free: nextCharge === 0 || (coupon.type === 'percentage' && Number(coupon.value) >= 100 && stillApplies),
    };
  }

  // ── Checkout (new subscription or upgrade/downgrade) ─────────────────────────

  async createCheckoutSession(userId, planId, interval = 'monthly', couponId = null) {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
    // Claim the coupon use before anything reaches Stripe; give it back if
    // the checkout can't be created. Expiry of an unpaid checkout releases
    // it too (incomplete_expired webhook).
    if (couponId) {
      const reserved = await reserveCoupon(couponId, userId);
      if (!reserved) throw Object.assign(new Error('This coupon is no longer available'), { status: 400 });
    }
    try {
      const result = await this._createCheckoutSessionInner(userId, planId, interval, couponId);
      // Stopped at card setup: nothing was created, the use is not taken.
      if (result?.cardRequired && couponId) await releaseCoupon(couponId, userId).catch(() => {});
      return result;
    } catch (e) {
      if (couponId) await releaseCoupon(couponId, userId).catch(() => {});
      throw e;
    }
  }

  // The Stripe coupon behind one of ours (created on first use, reused after).
  // Its duration (once / repeating / forever) is what makes a subscription
  // discount apply to one invoice or keep applying — Stripe enforces it.
  async _ensureStripeCoupon(couponId) {
    const { Coupon } = require('@augnovo/db');
    const coupon = await Coupon.findById(couponId);
    if (!coupon?.isActive) return null;
    let stripeCouponId = coupon.stripeCouponId;
    const dur = coupon.duration || 'once';
    const wantRedeemBy = coupon.expiresAt ? Math.floor(new Date(coupon.expiresAt).getTime() / 1000) : null;
    if (stripeCouponId) {
      try {
        // Stripe coupons are immutable, so a deadline, cap or duration edited
        // in the internal dashboard would otherwise never reach Stripe — and
        // Stripe would keep refusing a coupon we still consider live. Mint a
        // fresh one whenever the mirror has drifted.
        const sc = await stripe.coupons.retrieve(stripeCouponId);
        const drifted = !sc.valid
          || (sc.redeem_by || null) !== wantRedeemBy
          || (sc.max_redemptions || null) !== (coupon.maxUses || null)
          || sc.duration !== dur
          || (dur === 'repeating' && (sc.duration_in_months || null) !== (coupon.durationInMonths || null))
          || (coupon.type === 'percentage' ? sc.percent_off !== coupon.value : sc.amount_off !== Math.round(coupon.value * 100));
        if (drifted) stripeCouponId = null;
      } catch { stripeCouponId = null; }
    }
    if (!stripeCouponId) {
      const stripeCoupon = await stripe.coupons.create({
        ...(coupon.type === 'percentage'
          ? { percent_off: coupon.value }
          : { amount_off: Math.round(coupon.value * 100), currency: 'gbp' }),
        duration: dur,
        ...(dur === 'repeating' && coupon.durationInMonths ? { duration_in_months: coupon.durationInMonths } : {}),
        ...(coupon.maxUses ? { max_redemptions: coupon.maxUses } : {}),
        ...(coupon.expiresAt ? { redeem_by: Math.floor(new Date(coupon.expiresAt).getTime() / 1000) } : {}),
        name: coupon.code,
      });
      stripeCouponId = stripeCoupon.id;
      await Coupon.findByIdAndUpdate(couponId, { stripeCouponId });
    }
    return stripeCouponId;
  }

  // Paid top-up credits belong to the customer, not to one subscription row.
  // Every path that starts a new row (new checkout, £0-coupon checkout, the
  // webhook) moves whatever bonus the old rows held onto the new one — each
  // source row is zeroed atomically so a retry can never carry twice.
  async _carryBonusCredits(userId, newSubId) {
    const sources = await Subscription.find({ user: userId, _id: { $ne: newSubId }, bonusCredits: { $gt: 0 } }).select('_id bonusCredits').lean();
    let carried = 0;
    for (const row of sources) {
      const taken = await Subscription.findOneAndUpdate({ _id: row._id, bonusCredits: { $gt: 0 } }, { $set: { bonusCredits: 0 } });
      if (taken?.bonusCredits > 0) carried += taken.bonusCredits;
    }
    if (carried > 0) {
      await Subscription.updateOne({ _id: newSubId }, { $inc: { bonusCredits: carried } });
      console.log(`[billing] carried ${carried} bonus credits to subscription ${newSubId}`);
    }
    return carried;
  }

  // Creates the local row for a Stripe subscription; if a concurrent path
  // (confirm vs webhook) created it first, returns that row instead.
  async _createSubscriptionRow(data) {
    try {
      return await Subscription.create(data);
    } catch (err) {
      if (err?.code === 11000 && data?.stripe?.subscriptionId) {
        const existing = await Subscription.findOne({ 'stripe.subscriptionId': data.stripe.subscriptionId });
        if (existing) return existing;
      }
      throw err;
    }
  }

  async _createCheckoutSessionInner(userId, planId, interval = 'monthly', couponId = null) {

    const [user, plan] = await Promise.all([User.findById(userId), Plan.findById(planId)]);
    if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404 });
    if (plan.isFree) throw Object.assign(new Error('Cannot checkout free plan'), { status: 400 });
    if (plan.isEnterprise) throw Object.assign(new Error('Enterprise plans are provisioned by our team — please contact sales.'), { status: 400 });

    const priceId = interval === 'yearly' ? plan.stripe?.yearlyPriceId : plan.stripe?.monthlyPriceId;
    if (!priceId) throw Object.assign(new Error('Stripe price not configured for this plan'), { status: 400 });

    const planData = { name: plan.name, price: plan.price, limits: plan.limits, features: plan.features };
    const activeSub = await Subscription.findOne({ user: userId, status: 'active', 'stripe.subscriptionId': { $ne: null } });
    const currentPlan = activeSub ? await Plan.findById(activeSub.plan).select('name price').lean() : null;

    const customerId = await this._ensureCustomer(user, userId);

    // ── Upgrade / downgrade (existing subscription) ──────────────────────────
    if (activeSub?.stripe?.subscriptionId) {
      const existingStripeSub = await stripe.subscriptions.retrieve(activeSub.stripe.subscriptionId);
      const currentItemId = planItemOf(existingStripeSub)?.id;
      const currentPriceId = planItemOf(existingStripeSub)?.price?.id;

      if (currentPriceId === priceId) {
        throw Object.assign(new Error('Already subscribed to this plan'), { status: 400 });
      }

      const currentPlanDoc = await Plan.findById(activeSub.plan);
      const isDowngrade = plan.price < (currentPlanDoc?.price || 0);

      // ── Downgrade: swap the Stripe price now with no proration ─────────────
      // The subscription item switches to the lower price immediately in
      // Stripe (no charge, no credit), so the NEXT renewal invoice is billed
      // at the new price automatically. Locally the user keeps their current
      // plan's features until the period ends — pendingPlanChange holds the
      // switch, applied by the renewal webhook. Stripe metadata is left on
      // the old plan on purpose so customer.subscription.updated doesn't
      // downgrade local entitlements early.
      if (isDowngrade) {
        const renewalDate = activeSub.currentPeriodEnd
          ? new Date(activeSub.currentPeriodEnd)
          : subPeriods(existingStripeSub).end;

        // Same-interval only: an interval change (yearly→monthly) would make
        // Stripe reset the billing-cycle anchor and re-bill paid-for time.
        // Cross-interval downgrades keep the old behavior (applied by the
        // renewal webhook) instead of touching Stripe now.
        const sameInterval = interval === (activeSub.interval || 'monthly');
        let scheduleId = null;
        // Recorded first: customer.subscription.updated maps the plan from
        // the live price unless a pending change is on record, so writing
        // this after the Stripe swap let a fast webhook downgrade at once.
        await Subscription.findByIdAndUpdate(activeSub._id, {
          pendingPlanChange: {
            planId, priceId, scheduleId: null,
            previousPriceId: currentPriceId || null,
            interval, type: 'downgrade', effectiveDate: renewalDate,
          },
        });
        try {
        if (sameInterval) {
          await stripe.subscriptions.update(activeSub.stripe.subscriptionId, {
            items: [{ id: currentItemId, price: priceId }],
            proration_behavior: 'none',
          });
        } else {
          // Interval change (yearly → monthly): swapping the item at renewal
          // AFTER the renewal invoice was paid would bill a full year of the
          // old plan and then hand over the cheaper one. A subscription
          // schedule switches the price exactly at the period boundary so
          // the next invoice is the new plan at the new interval.
          if (addonItemsOf(existingStripeSub).length) {
            throw Object.assign(new Error('Remove your add-ons before switching between monthly and yearly billing, then schedule the change again.'), { status: 400 });
          }
          const schedule = await stripe.subscriptionSchedules.create({ from_subscription: activeSub.stripe.subscriptionId });
          try {
            const phase0 = schedule.phases[0];
            const carry = {};
            if (phase0.discounts?.length) carry.discounts = phase0.discounts.map((d) => ({ coupon: typeof d.coupon === 'string' ? d.coupon : d.coupon?.id })).filter((d) => d.coupon);
            else if (phase0.coupon) carry.coupon = typeof phase0.coupon === 'string' ? phase0.coupon : phase0.coupon.id;
            await stripe.subscriptionSchedules.update(schedule.id, {
              end_behavior: 'release',
              phases: [
                {
                  items: phase0.items.map((i) => ({ price: typeof i.price === 'string' ? i.price : i.price.id, quantity: i.quantity || 1 })),
                  start_date: phase0.start_date,
                  end_date: phase0.end_date,
                  proration_behavior: 'none',
                  ...carry,
                },
                { items: [{ price: priceId, quantity: 1 }], iterations: 1, proration_behavior: 'none' },
              ],
            });
          } catch (err) {
            // A half-configured schedule would pin the subscription; let go of it.
            await stripe.subscriptionSchedules.release(schedule.id).catch(() => {});
            throw err;
          }
          scheduleId = schedule.id;
          await Subscription.findByIdAndUpdate(activeSub._id, { 'pendingPlanChange.scheduleId': scheduleId });
        }
        } catch (err) {
          await Subscription.findByIdAndUpdate(activeSub._id, { $unset: { pendingPlanChange: 1 } });
          throw err;
        }

        return {
          provider: this.name,
          isScheduledDowngrade: true,
          effectiveDate: renewalDate,
          plan: planData,
          currentPlan: currentPlan ? { name: currentPlan.name, price: currentPlan.price } : null,
        };
      }

      // ── Upgrade: immediate effect with proration ──────────────────────────
      // If a downgrade is pending, the Stripe item is already on the lower
      // price (swapped with no proration). Swap back to the current plan's
      // price first so the upgrade proration credits the price the customer
      // actually paid — then clear the pending downgrade.
      if (activeSub.pendingPlanChange?.priceId) {
        // Prefer the exact price captured when the downgrade was scheduled;
        // the Plan doc's current price IDs may have been rotated by an admin
        // price edit since then (grandfathered subscribers keep their price).
        const paidPriceId = activeSub.pendingPlanChange.previousPriceId
          || (activeSub.interval === 'yearly'
            ? currentPlanDoc?.stripe?.yearlyPriceId
            : currentPlanDoc?.stripe?.monthlyPriceId);
        if (paidPriceId && paidPriceId !== currentPriceId) {
          await stripe.subscriptions.update(activeSub.stripe.subscriptionId, {
            items: [{ id: currentItemId, price: paidPriceId }],
            proration_behavior: 'none',
          });
        }
      }
      // Stripe will not mix monthly and yearly items on one subscription.
      if (interval !== (activeSub.interval || 'monthly') && addonItemsOf(existingStripeSub).length) {
        throw Object.assign(new Error('Remove your add-ons before switching between monthly and yearly billing, then upgrade again.'), { status: 400 });
      }
      // A coupon on an upgrade: scoped to the NEW plan, attached to the plan
      // item (never the subscription, which would discount add-ons too). Its
      // Stripe duration decides whether it is one invoice or recurring.
      let upgradeCouponId = null;
      if (couponId) {
        await validateCoupon({ couponId, userId, planId });
        if (!(await this._hasPaymentMethod(existingStripeSub))) {
          return this._cardFirstForCoupon(customerId, couponId, planId, interval, planData);
        }
        upgradeCouponId = await this._ensureStripeCoupon(couponId);
      }
      if (activeSub.pendingPlanChange?.scheduleId) {
        await stripe.subscriptionSchedules.release(activeSub.pendingPlanChange.scheduleId).catch((e) => {
          throw Object.assign(new Error(`Could not release the scheduled plan change: ${e.message}`), { status: 502 });
        });
      }
      await Subscription.findByIdAndUpdate(activeSub._id, {
        $unset: { pendingPlanChange: 1 },
      });

      // pending_if_incomplete: the proration is charged now; if the card
      // fails or the bank wants the cardholder, Stripe HOLDS the plan change
      // (nothing applied, subscription still active) until the invoice is
      // paid. Our plan is written only once the change actually applied.
      const updatedSub = await stripe.subscriptions.update(activeSub.stripe.subscriptionId, {
        items: [{ id: currentItemId, price: priceId, ...(upgradeCouponId ? { discounts: [{ coupon: upgradeCouponId }] } : {}) }],
        proration_behavior: 'always_invoice',
        payment_behavior: 'pending_if_incomplete',
        expand: ['latest_invoice.payment_intent'],
      });
      // Metadata is not part of a pending update — set it separately so
      // confirm() knows which plan this payment is for.
      await stripe.subscriptions.update(activeSub.stripe.subscriptionId, {
        metadata: { userId: userId.toString(), planId: planId.toString(), interval, ...(couponId ? { couponId: couponId.toString() } : {}) },
      }).catch((e) => console.error('[billing] upgrade metadata update failed:', e.message));

      const pi = updatedSub.latest_invoice?.payment_intent;
      const invoice = updatedSub.latest_invoice;
      const applied = !updatedSub.pending_update;

      if (applied) {
        await Subscription.findByIdAndUpdate(activeSub._id, {
          plan: planId,
          interval,
          currentPeriodStart: subPeriods(updatedSub).start || new Date(),
          currentPeriodEnd: subPeriods(updatedSub).end,
          ...(couponId ? { couponUsed: couponId } : {}),
        });
        invalidateEntitlements(userId);
      }

      // Auto-charged on saved card — record payment inline (deduped against
      // the invoice.payment_succeeded webhook racing this same charge)
      if (applied && pi && pi.status === 'succeeded') {
        await createPaymentOnce({
          user: userId, subscription: activeSub._id,
          amount: pi.amount, amountUsd: plan?.price || 0,
          currency: pi.currency, status: 'succeeded',
          stripe: { paymentIntentId: pi.id, invoiceId: invoice?.id || null },
          periodStart: subPeriods(updatedSub).start,
          periodEnd: subPeriods(updatedSub).end,
          description: `Upgrade to ${plan.name} — ${interval}`,
          dedupeKey: `stripe:pi:${pi.id}`,
        });
        return {
          provider: this.name, subscriptionId: updatedSub.id,
          clientSecret: null, plan: planData, interval,
          currentPlan: currentPlan ? { name: currentPlan.name, price: currentPlan.price } : null,
          isUpgrade: true,
        };
      }

      // Requires card confirmation (3DS or no saved card): the change is
      // pending in Stripe until this intent succeeds; confirm() then writes
      // the plan. If it is never paid, Stripe drops the change in 23 hours.
      if (pi && pi.client_secret) {
        return {
          provider: this.name, subscriptionId: updatedSub.id,
          clientSecret: pi.client_secret, plan: planData, interval,
          currentPlan: currentPlan ? { name: currentPlan.name, price: currentPlan.price } : null,
          isUpgrade: true, pendingPayment: !applied,
        };
      }
      if (!applied) {
        // Held by Stripe without a confirmable intent (card declined outright)
        throw Object.assign(new Error('Your card was declined for the upgrade charge. Update your card and try again.'), { status: 402, code: 'CARD_DECLINED' });
      }

      return {
        provider: this.name, subscriptionId: updatedSub.id,
        clientSecret: null, plan: planData, interval,
        currentPlan: currentPlan ? { name: currentPlan.name, price: currentPlan.price } : null,
        isUpgrade: true,
      };
    }

    // ── New subscription ─────────────────────────────────────────────────────
    // Apply coupon discount via a Stripe coupon if provided. The coupon is
    // validated by the route and is NOT marked used here — consumption happens
    // on first successful payment (confirm / invoice.payment_succeeded), so an
    // abandoned checkout doesn't burn a one-time coupon.
    const defaultPm = await this._customerDefaultPaymentMethod(customerId);
    if (couponId && !defaultPm) {
      return this._cardFirstForCoupon(customerId, couponId, planId, interval, planData);
    }
    const stripeCouponId = couponId ? await this._ensureStripeCoupon(couponId) : null;

    const subParams = {
      customer: customerId,
      // The card collected up front (or already on file) backs every
      // renewal and add-on, including after a free period ends.
      ...(defaultPm ? { default_payment_method: defaultPm } : {}),
      // The coupon is attached to the PLAN item, never the subscription:
      // a subscription-level discount would also apply to add-on items.
      items: [{ price: priceId, ...(stripeCouponId ? { discounts: [{ coupon: stripeCouponId }] } : {}) }],
      payment_behavior: 'default_incomplete',
      payment_settings: { save_default_payment_method: 'on_subscription' },
      expand: ['latest_invoice.payment_intent'],
      metadata: {
        userId: userId.toString(),
        planId: planId.toString(),
        interval,
        ...(couponId ? { couponId: couponId.toString() } : {}),
      },
    };

    const stripeSub = await stripe.subscriptions.create(subParams);
    const pi = stripeSub.latest_invoice?.payment_intent;

    // Coupon made invoice £0 — Stripe auto-paid it, no payment_intent created.
    // Activate in DB immediately so confirm() is not needed. This is the one
    // path where the coupon is consumed right away: the (free) invoice is
    // already settled.
    if (!pi) {
      await Subscription.updateMany({ user: userId, status: 'active' }, { status: 'cancelled', cancelledAt: new Date() });
      const zeroSub = await this._createSubscriptionRow({
        user: userId, plan: planId, status: 'active', interval,
        couponUsed: couponId || null,
        stripe: { subscriptionId: stripeSub.id, customerId: stripeSub.customer },
        currentPeriodStart: subPeriods(stripeSub).start || new Date(),
        currentPeriodEnd: subPeriods(stripeSub).end,
      });
      await this._carryBonusCredits(userId, zeroSub._id);
      if (couponId) await consumeCoupon(couponId, userId);
      invalidateEntitlements(userId);
      // A card is always on file by now (collected before the coupon could
      // be applied), so the free invoice settles and renewals are covered.
      return {
        provider: this.name,
        subscriptionId: stripeSub.id,
        clientSecret: null,
        setupUrl: null,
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

    // Only a settled payment may activate anything. An unpaid or failed
    // intent returns null — the webhook remains the source of truth.
    if (pi.status !== 'succeeded') {
      throw Object.assign(new Error('Payment has not completed'), { status: 402 });
    }

    const invoice = await stripe.invoices.retrieve(pi.invoice);
    if (!invoice?.subscription) return null;

    const stripeSub = await stripe.subscriptions.retrieve(invoice.subscription);
    const { planId, interval, couponId } = stripeSub.metadata || {};

    // A replayed payment_intent from the first checkout stays "succeeded"
    // forever — it must never resurrect a subscription Stripe has since
    // cancelled or marked past due. Stripe's live status is the authority.
    if (!['active', 'trialing'].includes(stripeSub.status)) {
      throw Object.assign(new Error('This subscription is no longer active'), { status: 402 });
    }
    if (invoice.status !== 'paid') {
      throw Object.assign(new Error('Payment has not completed'), { status: 402 });
    }

    // The subscription must belong to the caller — either via the metadata we
    // stamped at creation, or via the caller's Stripe customer id.
    const metaUserId = stripeSub.metadata?.userId;
    if (metaUserId && metaUserId !== userId.toString()) {
      throw Object.assign(new Error('Subscription does not belong to this account'), { status: 403 });
    }
    if (!metaUserId) {
      const callerCustomerId = await this._getCustomerId(userId);
      const subCustomerId = typeof stripeSub.customer === 'string' ? stripeSub.customer : stripeSub.customer?.id;
      if (!callerCustomerId || callerCustomerId !== subCustomerId) {
        throw Object.assign(new Error('Subscription does not belong to this account'), { status: 403 });
      }
    }

    // Check if we already have this subscription in DB
    const existing = await Subscription.findOne({ 'stripe.subscriptionId': stripeSub.id });
    if (existing) {
      existing.status = 'active';
      existing.plan = planId || existing.plan;
      existing.interval = interval || existing.interval;
      if (couponId && !existing.couponUsed) existing.couponUsed = couponId;
      { const p = subPeriods(stripeSub); if (p.start) existing.currentPeriodStart = p.start; if (p.end) existing.currentPeriodEnd = p.end; }
      await existing.save();
      if (couponId) await consumeCoupon(couponId, existing.user);
      invalidateEntitlements(existing.user);
      await this._recordPaymentIfNew(existing, invoice, stripeSub, pi);
      return existing;
    }

    // New subscription activation
    await Subscription.updateMany({ user: userId, status: 'active' }, { status: 'cancelled', cancelledAt: new Date() });
    await this._cancelOtherStripeSubs(stripeSub.customer, stripeSub.id);

    const sub = await this._createSubscriptionRow({
      user: userId, plan: planId || null, status: 'active',
      interval: interval || 'monthly',
      couponUsed: couponId || null,
      stripe: { subscriptionId: stripeSub.id, customerId: stripeSub.customer },
      currentPeriodStart: subPeriods(stripeSub).start || new Date(),
      currentPeriodEnd: subPeriods(stripeSub).end,
    });
    await this._carryBonusCredits(userId, sub._id);

    if (couponId) await consumeCoupon(couponId, userId);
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
    // With a pending downgrade, the Stripe item is already on the lower
    // price, so retrieveUpcoming would credit the wrong amount and overstate
    // the quote — return no number rather than a wrong one (checkout itself
    // swaps back first and charges correctly).
    const hasPendingChange = !!activeSub?.pendingPlanChange?.priceId;
    if (activeSub?.stripe?.subscriptionId && priceId && !isDowngrade && !hasPendingChange) {
      try {
        const existingSub = await stripe.subscriptions.retrieve(activeSub.stripe.subscriptionId);
        const currentItemId = planItemOf(existingSub)?.id;
        const invoice = await stripe.invoices.retrieveUpcoming({
          customer: existingSub.customer,
          subscription: activeSub.stripe.subscriptionId,
          subscription_items: [{ id: currentItemId, price: priceId }],
          subscription_proration_behavior: 'always_invoice',
        });
        // The upcoming invoice also carries the NEXT renewal line; only the
        // proration lines are charged today.
        const prorated = (invoice.lines?.data || []).filter((l) => l.proration).reduce((sum, l) => sum + l.amount, 0);
        proratedAmount = Math.max(0, prorated) / 100;
      } catch (err) {
        console.error('[billing] previewUpgrade proration failed:', err.message);
      }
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

    // The Stripe item was already swapped to the lower price when the
    // downgrade was scheduled — swap it back so renewal bills the kept plan.
    // Use the exact price the customer was on (previousPriceId), never the
    // Plan doc's current IDs, which may have been rotated by a price edit.
    if (stripe && sub.pendingPlanChange.scheduleId) {
      // If Stripe will not release the schedule, the downgrade is still
      // going to happen at period end — say so instead of pretending it is gone.
      try {
        await stripe.subscriptionSchedules.release(sub.pendingPlanChange.scheduleId);
      } catch (e) {
        const gone = e?.code === 'resource_missing' || /released|canceled|completed/i.test(e?.message || '');
        if (!gone) throw Object.assign(new Error(`Could not cancel the scheduled plan change: ${e.message}`), { status: 502 });
      }
      await Subscription.findByIdAndUpdate(sub._id, { $unset: { pendingPlanChange: 1 } });
      return { message: 'Plan change cancelled — your current plan will continue' };
    }
    if (stripe && sub.stripe?.subscriptionId) {
      let keptPriceId = sub.pendingPlanChange.previousPriceId;
      if (!keptPriceId) {
        const currentPlanDoc = await Plan.findById(sub.plan);
        keptPriceId = sub.interval === 'yearly'
          ? currentPlanDoc?.stripe?.yearlyPriceId
          : currentPlanDoc?.stripe?.monthlyPriceId;
      }
      if (keptPriceId) {
        const stripeSub = await stripe.subscriptions.retrieve(sub.stripe.subscriptionId);
        const itemId = planItemOf(stripeSub)?.id;
        if (itemId && planItemOf(stripeSub)?.price?.id !== keptPriceId) {
          await stripe.subscriptions.update(sub.stripe.subscriptionId, {
            items: [{ id: itemId, price: keptPriceId }],
            proration_behavior: 'none',
          });
        }
      }
    }

    await Subscription.findByIdAndUpdate(sub._id, { $unset: { pendingPlanChange: 1 } });
    return { message: 'Plan change cancelled — your current plan will continue' };
  }

  // ── Add-ons ───────────────────────────────────────────────────────────────────
  // Extra items on the plan subscription. Adding invoices the prorated
  // remainder of the current period immediately; removing takes the item off
  // Stripe at once with no credit and keeps access until the period ends.

  // `removing`: the caller is cancelling/reverting, not buying. A past-due
  // account must still be able to drop an add-on (it only reduces what they
  // owe), and an add-on the plan no longer lists or the catalog deactivated
  // must still be cancellable.
  async _addonContext(userId, key, { removing = false } = {}) {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
    const addon = await Addon.findOne(removing ? { key } : { key, isActive: true }).lean();
    if (!addon) throw Object.assign(new Error('Unknown add-on'), { status: 404 });
    if (!removing && addon.freeForAll) {
      throw Object.assign(new Error('This add-on is included free on every account right now — there is nothing to buy.'), { status: 400, code: 'ADDON_FREE' });
    }
    const sub = await Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] } });
    if (!sub?.stripe?.subscriptionId) {
      throw Object.assign(new Error('Add-ons need a paid plan. Upgrade to Starter or above first.'), { status: 402, code: 'PAID_PLAN_REQUIRED' });
    }
    if (sub.status === 'past_due' && !removing) {
      throw Object.assign(new Error('Settle the outstanding invoice before adding add-ons.'), { status: 402, code: 'PAYMENT_PAST_DUE' });
    }
    const planDoc = await Plan.findById(sub.plan).select('features slug availableAddons').lean();
    // The plan decides which add-ons it sells. One already held may still be
    // changed (cancelled, reactivated, quantity) even if the plan dropped it.
    const alreadyHeld = (sub.addons || []).some((a) => a.key === key);
    if (!removing && !alreadyHeld && !(planDoc?.availableAddons || []).includes(key)) {
      throw Object.assign(new Error('This add-on is not available on your plan.'), { status: 403, code: 'ADDON_NOT_ON_PLAN' });
    }
    // £1 test clones exist only to exercise the flow — they stay on test plans
    // so a real customer can never buy the cheap version of a real add-on.
    if (!removing && addon.isTest && !isTestPlan(planDoc?.slug)) {
      throw Object.assign(new Error('Test add-ons are only available on a test plan.'), { status: 403 });
    }
    // A custom domain only exists on a client portal (Pro and above) — the
    // add-on can't be bought on a plan without one. Test plans are exempt:
    // the whole point is to exercise the flow cheaply.
    if (!removing && addon.featureKey === 'customDomain' && !addon.isTest) {
      if (!planDoc?.features?.clientPortal) {
        throw Object.assign(new Error('The Custom domain add-on needs a plan with the client portal (Pro or above).'), { status: 402, code: 'PLAN_REQUIRED', requiredPlan: 'pro' });
      }
    }
    // Never hold the real and the test version of the same feature at once —
    // two Stripe items granting one thing, billed twice.
    if (!removing) {
      for (const rival of (sub.addons || []).filter((a) => a.key !== key && a.status === 'active')) {
        const rivalAddon = await Addon.findOne({ key: rival.key }).select('featureKey name').lean();
        if (rivalAddon?.featureKey === addon.featureKey) {
          throw Object.assign(new Error(`"${rivalAddon.name}" already provides this — cancel it first.`), { status: 409 });
        }
      }
    }
    const priceId = sub.interval === 'yearly' ? addon.stripe?.yearlyPriceId : addon.stripe?.monthlyPriceId;
    if (!priceId) throw Object.assign(new Error('Add-on price not configured'), { status: 500 });
    let stripeSub = await stripe.subscriptions.retrieve(sub.stripe.subscriptionId);
    // Stripe will not mix currencies on one subscription, and a
    // subscription's currency can never be changed. Add-on prices are GBP;
    // a subscription from before the move to GBP has to be re-created.
    if (!removing && stripeSub.currency && stripeSub.currency !== 'gbp') {
      throw Object.assign(new Error(`Your subscription was set up in ${stripeSub.currency.toUpperCase()} before we moved to GBP, and add-ons are billed in GBP. Email support@augnovo.com and we will move your plan over at no cost.`), { status: 400, code: 'CURRENCY_MISMATCH' });
    }
    // A subscription-level coupon (pre-2026-09-29 checkouts) would discount
    // the add-on proration too — move it onto the plan item before selling.
    if (!removing) stripeSub = await this._isolatePlanDiscount(stripeSub);
    const item = addonItemsOf(stripeSub).find((i) => i.price.metadata.addon === key) || null;
    return { addon, sub, stripeSub, priceId, item };
  }

  // Subscriptions bought with a 100% coupon never collected a card, so any
  // later charge (an add-on today, the renewal later) fails with "no
  // attached payment source". Detect that up front and hand back a Stripe
  // Checkout session in setup mode: the customer adds a card, the webhook
  // makes it the default, and they return to where they were.
  async _hasPaymentMethod(stripeSub) {
    if (stripeSub.default_payment_method) return true;
    const customer = await stripe.customers.retrieve(stripeSub.customer);
    return !!(customer?.invoice_settings?.default_payment_method || customer?.default_source);
  }

  async _cardSetupUrl(customerId, returnTo) {
    const base = DASHBOARD_URL || 'https://app.augnovo.com';
    const safe = typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/billing';
    const join = safe.includes('?') ? '&' : '?';
    const session = await stripe.checkout.sessions.create({
      mode: 'setup',
      customer: customerId,
      payment_method_types: ['card'],
      success_url: `${base}${safe}${join}card=added`,
      cancel_url: `${base}${safe}`,
      metadata: { type: 'card_setup' },
    });
    return session.url;
  }

  // Older subscriptions carry their coupon at subscription level, which
  // Stripe applies to EVERY item — an add-on would inherit the plan's 100%
  // discount. Move it onto the plan item before any add-on item exists.
  async _isolatePlanDiscount(stripeSub) {
    const subDiscounts = (stripeSub.discounts || []).map((d) => (typeof d === 'string' ? null : d));
    const legacy = stripeSub.discount ? [stripeSub.discount] : [];
    const active = [...subDiscounts, ...legacy].filter(Boolean);
    if (!active.length) return stripeSub;
    const coupons = [...new Set(active.map((d) => (typeof d.coupon === 'string' ? d.coupon : d.coupon?.id)).filter(Boolean))];
    const planItem = planItemOf(stripeSub);
    if (!coupons.length || !planItem) return stripeSub;
    try {
      const updated = await stripe.subscriptions.update(stripeSub.id, {
        discounts: [],
        items: [{ id: planItem.id, discounts: coupons.map((c) => ({ coupon: c })) }],
        proration_behavior: 'none',
      });
      console.log(`[billing] moved coupon(s) ${coupons.join(',')} from subscription ${stripeSub.id} onto its plan item`);
      return updated;
    } catch (e) {
      console.error('[billing] could not isolate plan discount:', e.message);
      return stripeSub;
    }
  }

  async _customerDefaultPaymentMethod(customerId) {
    const customer = await stripe.customers.retrieve(customerId);
    const pm = customer?.invoice_settings?.default_payment_method || customer?.default_source || null;
    return pm ? (typeof pm === 'string' ? pm : pm.id) : null;
  }

  // A coupon never lets a subscription start without a card. Nothing is
  // created in Stripe: the customer is sent to card setup and comes back to
  // the same checkout (plan, interval and coupon preserved) to finish.
  async _cardFirstForCoupon(customerId, couponId, planId, interval, planData) {
    const { Coupon } = require('@augnovo/db');
    const coupon = await Coupon.findById(couponId).select('code').lean();
    const returnTo = `/billing/checkout?plan=${planId}&interval=${interval}&coupon=${encodeURIComponent(coupon?.code || '')}`;
    const setupUrl = await this._cardSetupUrl(customerId, returnTo);
    return { provider: this.name, cardRequired: true, setupUrl, clientSecret: null, plan: planData, interval, currentPlan: null };
  }

  async _requirePaymentMethod(stripeSub, returnTo) {
    if (await this._hasPaymentMethod(stripeSub)) return;
    const setupUrl = await this._cardSetupUrl(stripeSub.customer, returnTo);
    throw Object.assign(new Error('Add a card to your account before adding paid add-ons.'), { status: 402, code: 'PAYMENT_METHOD_REQUIRED', setupUrl });
  }

  // A customer must never carry two live Stripe subscriptions (an
  // abandoned incomplete one, or the old plan while a new checkout was
  // used instead of the upgrade path). Cancel every other one when a
  // subscription activates — no invoice, no proration.
  async _cancelOtherStripeSubs(customerId, keepId) {
    if (!stripe || !customerId) return;
    const cid = typeof customerId === 'string' ? customerId : customerId?.id;
    try {
      const list = await stripe.subscriptions.list({ customer: cid, status: 'all', limit: 20 });
      for (const other of list.data) {
        if (other.id === keepId) continue;
        if (!['active', 'trialing', 'past_due', 'incomplete', 'unpaid'].includes(other.status)) continue;
        await stripe.subscriptions.cancel(other.id, { invoice_now: false, prorate: false }).catch((e) =>
          console.error(`[billing] could not cancel superseded sub ${other.id}:`, e.message));
        // Its unpaid invoice (a failed renewal) is not collected — the period
        // is being replaced by the new subscription.
        const open = await stripe.invoices.list({ subscription: other.id, status: 'open', limit: 10 }).catch(() => ({ data: [] }));
        for (const inv of open.data) await stripe.invoices.voidInvoice(inv.id).catch(() => {});
        const locals = await Subscription.find({ 'stripe.subscriptionId': other.id, status: { $ne: 'cancelled' } }).select('_id user').lean();
        await Subscription.updateMany({ 'stripe.subscriptionId': other.id, status: { $ne: 'cancelled' } },
          { $set: { status: 'cancelled', cancelledAt: new Date() } });
        // Its add-ons died with it: the deletion webhook will skip the
        // cascade (already cancelled locally), so run it here.
        for (const l of locals) await this._endAddonsWithSubscription(l).catch((e) => console.error('[billing] add-on cascade on supersede failed:', e.message));
      }
    } catch (e) {
      console.error('[billing] superseded-subscription sweep failed:', e.message);
    }
  }

  // Serialises add-on writes per user so two parallel clicks can't both
  // pass the "not yet active" check and both invoice.
  _addonLocks = new Set();

  async _projectForAddon(userId, projectId) {
    if (!projectId) throw Object.assign(new Error('projectId required for this add-on'), { status: 400 });
    const project = await Project.findOne({ _id: projectId, owner: userId });
    if (!project) throw Object.assign(new Error('Project not found'), { status: 404 });
    return project;
  }

  // Which add-on record grants `featureKey` for this account: the £1 test
  // clone on a test plan, the real one otherwise. Callers that know only the
  // feature (the portal's "attach a domain" flow) go through this.
  async resolveAddonKey(userId, featureKey) {
    const sub = await Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] } }).select('plan').lean();
    const planDoc = sub ? await Plan.findById(sub.plan).select('slug availableAddons').lean() : null;
    const wantTest = isTestPlan(planDoc?.slug);
    const allowed = new Set(planDoc?.availableAddons || []);
    const options = await Addon.find({ featureKey, isActive: true }).lean();
    const hit = options.find((a) => allowed.has(a.key) && !!a.isTest === wantTest)
      || options.find((a) => allowed.has(a.key))
      || options.find((a) => !!a.isTest === wantTest)
      || options.find((a) => !a.isTest);
    return hit?.key || featureKey;
  }

  // The live promotion a customer could still claim on an add-on, if any.
  // Honours every rule the redemption itself will: active, inside its claim
  // window, under its usage cap, the right kind, scoped to this add-on, and
  // not already used by this customer. Returned so the billing page can
  // advertise the offer and its deadline instead of the customer needing to
  // know a code exists.
  async _promosForAddons(userId, keys) {
    const { Coupon } = require('@augnovo/db');
    const out = {};
    if (!keys.length) return out;
    try {
      const now = new Date();
      // A coupon is only ADVERTISED when it is unambiguously a public offer:
      // it names the add-ons it covers and it has a deadline. A blanket,
      // never-expiring 100% code is an internal/testing tool and must stay
      // private — advertising one would give every add-on away. Soonest
      // deadline first, then the deepest discount.
      const coupons = await Coupon.find({
        kind: 'addon',
        isActive: true,
        type: 'percentage',
        expiresAt: { $gt: now },
        'appliesTo.0': { $exists: true },
      }).sort({ expiresAt: 1, value: -1 }).lean();
      for (const c of coupons) {
        if (c.maxUses !== null && c.usedCount >= c.maxUses) continue;
        if ((c.usedBy || []).some((id) => String(id) === String(userId))) continue;
        const scope = (c.appliesTo || []).length ? c.appliesTo : keys;
        for (const key of scope) {
          if (!keys.includes(key) || out[key]) continue;
          out[key] = {
            code: c.code,
            percentOff: c.value,
            freeMonths: (c.duration || 'once') === 'repeating' && Number(c.value) >= 100 ? (c.durationInMonths || null) : null,
            duration: c.duration || 'once',
            claimBy: c.expiresAt || null,
            claimsLeft: c.maxUses === null ? null : Math.max(0, c.maxUses - (c.usedCount || 0)),
          };
        }
      }
    } catch (e) {
      console.error('[billing] add-on promo lookup failed:', e.message);
    }
    return out;
  }

  async getAddons(userId) {
    const [catalog, sub, projects] = await Promise.all([
      Addon.find({ isActive: true }).sort({ sortOrder: 1 }).lean(),
      Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] } }).lean(),
      Project.find({ owner: userId, 'customDomainAddon.status': { $in: ['active', 'cancelling'] } })
        .select('name clientName customDomainAddon').lean(),
    ]);
    const interval = sub?.interval || 'monthly';
    const planDoc = sub ? await Plan.findById(sub.plan).select('features slug availableAddons').lean() : null;
    const hasPortal = !!planDoc?.features?.clientPortal;
    const onTestPlan = isTestPlan(planDoc?.slug);
    // Only add-ons the plan lists (internal dashboard → plan form) are
    // offered, and exactly ONE record per feature: the £1 clone on a test
    // plan, the real one everywhere else. Anything already held stays
    // visible so it can be cancelled.
    const held = new Set((sub?.addons || []).map((x) => x.key));
    const allowed = new Set(planDoc?.availableAddons || []);
    // An add-on made free for everyone is shown on every plan, so the card
    // can say so instead of looking like something to buy.
    const visible = catalog.filter((a) => held.has(a.key) || (a.freeForAll && !a.isTest) || (allowed.has(a.key) && !!a.isTest === onTestPlan));
    // What each held add-on actually costs the customer: the coupon it was
    // claimed with decides whether it is free, for how long, and what it
    // costs afterwards — so the card never says "renews" for something free.
    const { Coupon } = require('@augnovo/db');
    const heldCouponIds = (sub?.addons || []).map((x) => x.coupon).filter(Boolean);
    const heldCoupons = heldCouponIds.length ? await Coupon.find({ _id: { $in: heldCouponIds } }).lean() : [];
    const couponById = new Map(heldCoupons.map((c) => [String(c._id), c]));
    const discountFor = (state) => {
      const c = state?.coupon ? couponById.get(String(state.coupon)) : null;
      if (!c) return null;
      const dur = c.duration || 'once';
      const months = dur === 'repeating' ? (c.durationInMonths || 0) : null;
      let freeUntil = null;
      if (dur === 'once') freeUntil = sub?.currentPeriodEnd || null;
      else if (dur === 'repeating' && state.startedAt && months) {
        const d = new Date(state.startedAt); d.setMonth(d.getMonth() + months); freeUntil = d;
      }
      return { code: c.code, percentOff: c.type === 'percentage' ? c.value : null, duration: dur, freeMonths: months, freeUntil, free: c.type === 'percentage' && Number(c.value) >= 100 };
    };
    // Advertise on add-ons the customer does not hold, and on ones that are
    // ending (status 'cancelling'): claiming the offer there brings the
    // add-on back with the coupon on it. Never on an active one.
    const stateOf = (key) => (sub?.addons || []).find((x) => x.key === key) || null;
    const promos = interval === 'yearly'
      ? {} // repeating free-months offers are monthly-only (see _assertCouponFitsInterval)
      : await this._promosForAddons(userId, visible.filter((a) => !held.has(a.key) || stateOf(a.key)?.status === 'cancelling').map((a) => a.key));
    return {
      planSlug: planDoc?.slug || 'free',
      eligible: !!sub?.stripe?.subscriptionId,
      pastDue: sub?.status === 'past_due',
      interval,
      renewsAt: sub?.currentPeriodEnd || null,
      freeFeatures: [...new Set(catalog.filter((a) => a.freeForAll && !a.isTest).map((a) => a.featureKey))],
      addons: visible.map((a) => {
        const state = (sub?.addons || []).find((x) => x.key === a.key) || null;
        const needsPortal = a.featureKey === 'customDomain' && !a.isTest;
        return {
          key: a.key, featureKey: a.featureKey, name: a.name, description: a.description, scope: a.scope, isTest: !!a.isTest,
          freeForAll: !!a.freeForAll,
          // customDomain rides on the client portal → plans that include it (Pro+)
          requiresPlan: needsPortal ? 'business' : null,
          available: needsPortal ? hasPortal : true,
          price: a.price, pricePerInterval: interval === 'yearly' ? a.price * 12 : a.price,
          status: state ? state.status : 'none',
          quantity: state?.quantity || 0,
          endsAt: state?.endsAt || null,
          startedAt: state?.startedAt || null,
          pendingPayment: !!state?.pendingPayment,
          payUrl: state?.pendingPayment ? state.pendingInvoiceUrl || null : null,
          promo: promos[a.key] || null,
          discount: discountFor(state),
        };
      }),
      projects: projects.map((p) => ({
        _id: p._id, name: p.name, clientName: p.clientName,
        status: p.customDomainAddon.status, endsAt: p.customDomainAddon.endsAt, startedAt: p.customDomainAddon.startedAt,
        pendingPayment: !!p.customDomainAddon.pendingPayment,
        payUrl: p.customDomainAddon.pendingPayment ? p.customDomainAddon.pendingInvoiceUrl || null : null,
      })),
    };
  }

  // Quote what adding costs right now (prorated to the period end) without
  // touching the subscription.
  // A repeating coupon counts months from the day it is applied. On a yearly
  // subscription the add-on's first invoice is the proration for the REST OF
  // THE YEAR, so "3 months free" would silently become up to twelve. Such
  // offers are monthly-only.
  _assertCouponFitsInterval(coupon, sub) {
    if (coupon && (coupon.duration || 'once') === 'repeating' && sub?.interval === 'yearly') {
      throw Object.assign(new Error('This offer is for monthly billing only — on a yearly plan it would cover the whole year.'), { status: 400, code: 'COUPON_MONTHLY_ONLY' });
    }
  }

  async previewAddon(userId, key, { projectId, returnTo, couponCode = null } = {}) {
    const { addon, sub, stripeSub, priceId, item } = await this._addonContext(userId, key);
    const coupon = couponCode ? (await validateCoupon({ code: couponCode, userId, forAddon: key })).coupon : null;
    this._assertCouponFitsInterval(coupon, sub);
    // A card is required whenever the add-on will EVER be charged. A
    // time-limited 100% coupon (a free trial) still bills when it lapses, and
    // that charge lands on the whole subscription invoice — so no card then
    // risks the customer's plan, not just the add-on. Only a permanent 100%
    // discount, which never bills, can skip it.
    // A card, always — even for a permanent 100% coupon. No card, no add-on.
    await this._requirePaymentMethod(stripeSub, returnTo);
    const hasCard = true;
    const setupUrl = hasCard ? null : await this._cardSetupUrl(stripeSub.customer, returnTo).catch(() => null);
    let reactivation = false;
    let quantity = 1;
    if (addon.scope === 'account') {
      const state = (sub.addons || []).find((a) => a.key === key);
      if (state?.status === 'active') throw Object.assign(new Error('This add-on is already on your plan'), { status: 400 });
      reactivation = state?.status === 'cancelling';
    } else {
      const project = await this._projectForAddon(userId, projectId);
      if (project.customDomainAddon?.status === 'active') throw Object.assign(new Error('This project already has the add-on'), { status: 400 });
      reactivation = project.customDomainAddon?.status === 'cancelling';
      quantity = (item?.quantity || 0) + 1;
    }
    const periodEnd = subPeriods(stripeSub).end || sub.currentPeriodEnd;
    const perIntervalFull = sub.interval === 'yearly' ? addon.price * 12 : addon.price;
    // A recurring coupon (forever / repeating) discounts renewals too; a
    // once coupon only the charge today.
    const recurring = coupon && coupon.duration !== 'once';
    const perInterval = recurring ? computeDiscount(coupon, perIntervalFull).finalPrice : perIntervalFull;
    // Free months on a repeating 100% coupon — what the modal must say, so a
    // customer is never told "£0/month" for something that bills in month 4.
    const freeMonths = coupon && (coupon.duration || 'once') === 'repeating' && Number(coupon.value) >= 100
      ? (coupon.durationInMonths || null)
      : null;
    const couponInfo = coupon
      ? { code: coupon.code, type: coupon.type, value: coupon.value, duration: coupon.duration || 'once', freeMonths }
      : null;
    if (reactivation) {
      return { amountDueNow: 0, perInterval, fullPerInterval: perIntervalFull, freeMonths, interval: sub.interval, renewsAt: periodEnd, reactivation: true, coupon: couponInfo, hasCard, setupUrl };
    }
    let amountDueNow = null;
    try {
      const upcoming = await stripe.invoices.retrieveUpcoming({
        customer: stripeSub.customer,
        subscription: stripeSub.id,
        subscription_items: [item ? { id: item.id, quantity } : { price: priceId, quantity: 1 }],
        subscription_proration_behavior: 'always_invoice',
      });
      // The upcoming invoice includes the NEXT renewal; only the proration
      // lines are what gets charged now.
      const prorated = (upcoming.lines?.data || []).filter((l) => l.proration).reduce((sum, l) => sum + l.amount, 0);
      amountDueNow = Math.max(0, prorated) / 100;
      if (coupon) amountDueNow = computeDiscount(coupon, amountDueNow).finalPrice;
    } catch (err) {
      console.error('[billing] previewAddon proration failed:', err.message);
    }
    return { amountDueNow, perInterval, fullPerInterval: perIntervalFull, freeMonths, interval: sub.interval, renewsAt: periodEnd, reactivation: false, coupon: couponInfo, hasCard, setupUrl };
  }

  async addAddon(userId, key, { projectId, returnTo, couponCode = null } = {}) {
    const lockKey = String(userId);
    if (this._addonLocks.has(lockKey)) throw Object.assign(new Error('Another add-on change is in progress — try again in a moment'), { status: 409 });
    this._addonLocks.add(lockKey);
    try {
      return await this._addAddonLocked(userId, key, { projectId, returnTo, couponCode });
    } finally {
      this._addonLocks.delete(lockKey);
    }
  }

  // Adds (or bumps) an add-on item with Stripe's pending-update behaviour.
  // The prorated invoice is charged at once; if the bank wants the cardholder
  // (3-D Secure — Indian cards in particular) or the card fails, Stripe does
  // NOT apply the change: the item stays off the subscription, the
  // subscription stays active (no past_due, bots untouched), and the invoice
  // waits on Stripe's hosted page. Paid within 23 hours → Stripe applies the
  // item and fires customer.subscription.pending_update_applied; not paid →
  // customer.subscription.pending_update_expired and the invoice is voided.
  // So nothing is ever usable before it is paid, and the retry window is
  // Stripe's, not ours — our 24h grace + retries are for renewals only.
  async _applyAddonChange(stripeSub, { priceId, item, quantity, stripeCouponId = null }) {
    const params = { proration_behavior: 'always_invoice', payment_behavior: 'pending_if_incomplete' };
    // The coupon sits on the add-on's OWN item, so it never touches the plan.
    if (stripeCouponId) params.discounts = [{ coupon: stripeCouponId }];
    const result = item
      ? await stripe.subscriptionItems.update(item.id, { quantity, ...params })
      : await stripe.subscriptionItems.create({ subscription: stripeSub.id, price: priceId, quantity, ...params });
    const fresh = await stripe.subscriptions.retrieve(stripeSub.id, { expand: ['latest_invoice.payment_intent'] });
    if (!fresh.pending_update) return { applied: true, itemId: result.id };
    const inv = fresh.latest_invoice;
    const pi = inv && typeof inv.payment_intent === 'object' ? inv.payment_intent : null;
    const needsCustomer = pi?.status === 'requires_action' || pi?.status === 'requires_confirmation';
    if (!needsCustomer) {
      // The card was declined outright. Nothing to wait for: void the
      // invoice (which drops Stripe's pending change) and report a failure
      // the customer can retry at once with the same or another card.
      if (inv?.id) await stripe.invoices.voidInvoice(inv.id).catch((e) => console.error('[billing] void after declined add-on failed:', e.message));
      return {
        applied: false, failed: true,
        amountDue: (inv?.amount_due || 0) / 100, currency: inv?.currency || 'gbp',
        declineMessage: pi?.last_payment_error?.message || null,
      };
    }
    return {
      applied: false,
      payUrl: inv?.hosted_invoice_url || null,
      amountDue: (inv?.amount_due || 0) / 100,
      currency: inv?.currency || 'gbp',
      reason: 'authentication_required',
      expiresAt: fresh.pending_update.expires_at ? new Date(fresh.pending_update.expires_at * 1000) : null,
    };
  }

  // A declined add-on charge: 402 with everything the modal needs to show a
  // failed state and let the customer try again or change the card.
  async _addonPaymentFailed(stripeSub, r, returnTo) {
    let setupUrl = null;
    try { setupUrl = await this._cardSetupUrl(stripeSub.customer, returnTo); } catch (e) { console.error('[billing] card setup url failed:', e.message); }
    const amount = r.amountDue != null ? `${r.currency === 'gbp' ? '£' : ''}${Number(r.amountDue).toFixed(2)}` : 'the add-on';
    return Object.assign(
      new Error(`Payment of ${amount} failed${r.declineMessage ? ` — ${r.declineMessage}` : ''}. Nothing was added. Try again, or update your card.`),
      { status: 402, code: 'ADDON_PAYMENT_FAILED', setupUrl, amountDue: r.amountDue },
    );
  }

  async _addAddonLocked(userId, key, { projectId, returnTo, couponCode = null } = {}) {
    const { addon, sub, stripeSub, priceId, item } = await this._addonContext(userId, key);
    const now = new Date();
    // Coupon: validated for THIS add-on and this customer (one use each),
    // applied as a discount on the add-on's Stripe item, consumed on success.
    let coupon = null;
    let stripeCouponId = null;
    if (couponCode) {
      coupon = (await validateCoupon({ code: couponCode, userId, forAddon: key })).coupon;
      stripeCouponId = await this._ensureStripeCoupon(coupon._id);
    }
    const couponId = coupon ? coupon._id : null;
    this._assertCouponFitsInterval(coupon, sub);
    // Same rule as previewAddon: a card, always. No card, no add-on.
    await this._requirePaymentMethod(stripeSub, returnTo);
    const cardAfter = null;

    if (addon.scope === 'account') {
      const state = (sub.addons || []).find((a) => a.key === key);
      if (state?.status === 'active') throw Object.assign(new Error('This add-on is already on your plan'), { status: 400 });
      if (state?.status === 'cancelling') {
        // Still inside the paid period: put the item back with no charge. A
        // coupon claimed on the way back sits on the item from now, so the
        // free months (and the card's first charge) count from today.
        const params = { subscription: stripeSub.id, price: priceId, quantity: 1, proration_behavior: 'none' };
        if (stripeCouponId) params.discounts = [{ coupon: stripeCouponId }];
        const created = await stripe.subscriptionItems.create(params);
        const set = { 'addons.$.status': 'active', 'addons.$.endsAt': null, 'addons.$.stripeItemId': created.id };
        if (couponId) Object.assign(set, { 'addons.$.coupon': couponId, 'addons.$.startedAt': now });
        await Subscription.updateOne({ _id: sub._id, 'addons.key': key }, { $set: set });
        if (couponId) await consumeCoupon(couponId, userId);
      } else {
        const r = await this._applyAddonChange(stripeSub, { priceId, item: null, quantity: 1, stripeCouponId });
        if (r.failed) throw await this._addonPaymentFailed(stripeSub, r, returnTo);
        // Bank wants the cardholder → recorded as pending: grants nothing, no
        // Stripe item until the webhook says the pending update was applied.
        await Subscription.updateOne({ _id: sub._id }, { $push: { addons: { key, quantity: 1, stripeItemId: r.applied ? r.itemId : null, status: 'active', startedAt: now, endsAt: null, pendingPayment: !r.applied, pendingInvoiceUrl: r.applied ? null : r.payUrl, coupon: couponId } } });
        if (couponId) await consumeCoupon(couponId, userId);
        invalidateEntitlements(userId);
        if (!r.applied) return { ok: true, key, status: 'active', paymentRequired: true, ...r, message: this._paymentRequiredMessage(r) };
      }
      invalidateEntitlements(userId);
      return { ok: true, key, status: 'active', ...(cardAfter ? { setupUrl: cardAfter, message: 'Add-on activated. Add a card so it keeps renewing after the free period.' } : {}) };
    }

    const project = await this._projectForAddon(userId, projectId);
    if (project.customDomainAddon?.status === 'active') throw Object.assign(new Error('This project already has the add-on'), { status: 400 });
    const reactivation = project.customDomainAddon?.status === 'cancelling';
    const hasEntry = (sub.addons || []).some((a) => a.key === key);

    if (reactivation) {
      // Still inside the paid period: put the quantity back with no charge.
      const quantity = (item?.quantity || 0) + 1;
      const r = item
        ? await stripe.subscriptionItems.update(item.id, { quantity, proration_behavior: 'none' })
        : await stripe.subscriptionItems.create({ subscription: stripeSub.id, price: priceId, quantity: 1, proration_behavior: 'none' });
      if (hasEntry) await Subscription.updateOne({ _id: sub._id, 'addons.key': key }, { $set: { 'addons.$.quantity': quantity, 'addons.$.stripeItemId': r.id, 'addons.$.status': 'active', 'addons.$.endsAt': null } });
      else await Subscription.updateOne({ _id: sub._id }, { $push: { addons: { key, quantity, stripeItemId: r.id, status: 'active', startedAt: now, endsAt: null } } });
      project.customDomainAddon = { status: 'active', startedAt: project.customDomainAddon?.startedAt || now, endsAt: null, pendingPayment: false, pendingInvoiceUrl: null };
      await project.save();
      invalidateEntitlements(userId);
      return { ok: true, key, status: 'active', projectId: project._id };
    }

    const quantity = (item?.quantity || 0) + 1;
    const r = await this._applyAddonChange(stripeSub, { priceId, item, quantity, stripeCouponId });
    if (r.failed) throw await this._addonPaymentFailed(stripeSub, r, returnTo);
    if (r.applied) {
      if (hasEntry) await Subscription.updateOne({ _id: sub._id, 'addons.key': key }, { $set: { 'addons.$.quantity': quantity, 'addons.$.stripeItemId': r.itemId, 'addons.$.status': 'active', 'addons.$.endsAt': null, ...(couponId ? { 'addons.$.coupon': couponId } : {}) } });
      else await Subscription.updateOne({ _id: sub._id }, { $push: { addons: { key, quantity, stripeItemId: r.itemId, status: 'active', startedAt: now, endsAt: null, coupon: couponId } } });
    } else if (!hasEntry) {
      // First project on this add-on and unpaid: the entry exists only to
      // show "awaiting payment"; quantity/item arrive with the webhook.
      await Subscription.updateOne({ _id: sub._id }, { $push: { addons: { key, quantity: 0, stripeItemId: null, status: 'active', startedAt: now, endsAt: null, pendingPayment: true, pendingInvoiceUrl: r.payUrl, coupon: couponId } } });
    }
    if (couponId) await consumeCoupon(couponId, userId);
    project.customDomainAddon = {
      status: 'active', startedAt: project.customDomainAddon?.startedAt || now, endsAt: null,
      pendingPayment: !r.applied, pendingInvoiceUrl: r.applied ? null : r.payUrl,
    };
    await project.save();
    invalidateEntitlements(userId);
    if (!r.applied) return { ok: true, key, status: 'active', projectId: project._id, paymentRequired: true, ...r, message: this._paymentRequiredMessage(r) };
    return { ok: true, key, status: 'active', projectId: project._id, ...(cardAfter ? { setupUrl: cardAfter, message: 'Add-on activated. Add a card so it keeps renewing after the free period.' } : {}) };
  }

  _paymentRequiredMessage(outcome) {
    const amount = outcome.amountDue != null ? `${outcome.currency === 'gbp' ? '£' : ''}${outcome.amountDue.toFixed(2)}` : 'the prorated amount';
    return outcome.reason === 'authentication_required'
      ? `Your bank needs you to confirm the ${amount} charge. The add-on switches on the moment the payment completes; the request lapses after 23 hours if it is not paid.`
      : `We could not charge your saved card for ${amount}. Pay on the secure page and the add-on switches on at once; the request lapses after 23 hours if it is not paid.`;
  }

  // Cancel at period end, no refund: the Stripe item goes now (so the next
  // invoice excludes it) and local access runs to the end of the paid period.
  // An add-on whose proration invoice was never collected (the bank wanted
  // the cardholder, who never came back) is being cancelled: nothing was paid,
  // so nothing is owed and nothing is kept. Voids that open invoice — the
  // subscription returns to active in Stripe and the webhook clears past_due
  // — and tells the caller to end the add-on now rather than at period end.
  async _voidUnpaidProration(subscriptionId, priceId) {
    try {
      const open = await stripe.invoices.list({ subscription: subscriptionId, status: 'open', limit: 10 });
      let voided = false;
      for (const inv of open.data) {
        if (inv.billing_reason !== 'subscription_update') continue;
        const forThis = (inv.lines?.data || []).some((l) => l.proration && (l.price?.id === priceId || l.pricing?.price_details?.price === priceId));
        if (!forThis) continue;
        await stripe.invoices.voidInvoice(inv.id);
        voided = true;
        console.log(`[billing] voided unpaid add-on invoice ${inv.id} on cancel`);
      }
      if (voided) {
        // Stripe drops the subscription back to active once nothing is open;
        // reflect it now rather than waiting for the webhook.
        const fresh = await stripe.subscriptions.retrieve(subscriptionId);
        if (fresh.status === 'active') {
          await Subscription.updateOne({ 'stripe.subscriptionId': subscriptionId, status: 'past_due' }, { $set: { status: 'active', pastDueSince: null, 'paymentRetries.count': 0 } });
        }
      }
      return voided;
    } catch (err) {
      console.error('[billing] could not void unpaid add-on invoice:', err.message);
      return false;
    }
  }

  async removeAddon(userId, key, { projectId } = {}) {
    const { addon, sub, stripeSub, item, priceId } = await this._addonContext(userId, key, { removing: true });
    const endsAt = subPeriods(stripeSub).end || sub.currentPeriodEnd || new Date();
    const state = (sub.addons || []).find((a) => a.key === key);
    // Never paid for → ends now, invoice voided, nothing owed. Voiding also
    // cancels a Stripe pending update, so a later payment can't re-add it.
    // Account scope: one item per add-on, so an open proration on this price
    // can only be this purchase. Project scope: several projects share one
    // price, so only void when THIS project is the one awaiting payment.
    let unpaid = false;
    if (addon.scope === 'account') {
      unpaid = await this._voidUnpaidProration(stripeSub.id, priceId);
    } else if (projectId) {
      const p = await Project.findOne({ _id: projectId, owner: userId }).select('customDomainAddon').lean();
      if (p?.customDomainAddon?.pendingPayment) unpaid = await this._voidUnpaidProration(stripeSub.id, priceId);
    }

    if (addon.scope === 'account') {
      if (!state || state.status !== 'active') throw Object.assign(new Error('This add-on is not on your plan'), { status: 400 });
      if (item) await stripe.subscriptionItems.del(item.id, { proration_behavior: 'none' });
      if (unpaid || state.pendingPayment) {
        await Subscription.updateOne({ _id: sub._id }, { $pull: { addons: { key } } });
        invalidateEntitlements(userId);
        return { ok: true, key, status: 'none', endedNow: true, message: 'Add-on removed. The unpaid charge for it has been cancelled — nothing is owed.' };
      }
      await Subscription.updateOne({ _id: sub._id, 'addons.key': key }, { $set: { 'addons.$.status': 'cancelling', 'addons.$.endsAt': endsAt, 'addons.$.stripeItemId': null } });
      invalidateEntitlements(userId);
      return { ok: true, key, status: 'cancelling', endsAt };
    }

    const project = await this._projectForAddon(userId, projectId);
    if (project.customDomainAddon?.status !== 'active') throw Object.assign(new Error('This project does not have the add-on'), { status: 400 });
    if (item) {
      const remaining = Math.max(0, (item.quantity || 1) - 1);
      if (remaining === 0) await stripe.subscriptionItems.del(item.id, { proration_behavior: 'none' });
      else await stripe.subscriptionItems.update(item.id, { quantity: remaining, proration_behavior: 'none' });
      const stillActive = await Project.countDocuments({ owner: userId, 'customDomainAddon.status': 'active', _id: { $ne: project._id } });
      if (remaining === 0 || stillActive === 0) {
        await Subscription.updateOne({ _id: sub._id, 'addons.key': key }, { $set: { 'addons.$.status': 'cancelling', 'addons.$.endsAt': endsAt, 'addons.$.stripeItemId': null, 'addons.$.quantity': 0 } });
      } else {
        await Subscription.updateOne({ _id: sub._id, 'addons.key': key }, { $set: { 'addons.$.quantity': remaining } });
      }
    }
    if (unpaid || project.customDomainAddon?.pendingPayment) {
      project.customDomainAddon = { status: 'none', startedAt: null, endsAt: null, pendingPayment: false, pendingInvoiceUrl: null };
      await project.save();
      const left = await Project.countDocuments({ owner: userId, 'customDomainAddon.status': { $in: ['active', 'cancelling'] } });
      if (left === 0) await Subscription.updateOne({ _id: sub._id }, { $pull: { addons: { key } } });
      invalidateEntitlements(userId);
      return { ok: true, key, status: 'none', endedNow: true, projectId: project._id, message: 'Add-on removed. The unpaid charge for it has been cancelled — nothing is owed.' };
    }
    project.customDomainAddon = { status: 'cancelling', startedAt: project.customDomainAddon.startedAt, endsAt };
    await project.save();
    invalidateEntitlements(userId);
    return { ok: true, key, status: 'cancelling', endsAt, projectId: project._id };
  }

  // ── Cancel ────────────────────────────────────────────────────────────────────

  async cancelSubscription(userId) {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
    const sub = await Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] }, 'stripe.subscriptionId': { $ne: null } });
    if (!sub) throw Object.assign(new Error('No active subscription'), { status: 404 });
    try {
      await stripe.subscriptions.update(sub.stripe.subscriptionId, { cancel_at_period_end: true });
    } catch (err) {
      // Treat the sub as gone if Stripe says it doesn't exist, or if it was
      // already canceled on Stripe's side (e.g. from the dashboard while
      // webhooks were down). Any other error (network, auth) must NOT mark
      // the DB cancelled while Stripe keeps billing — surface it for retry.
      let alreadyGone = err?.code === 'resource_missing' || err?.statusCode === 404;
      if (!alreadyGone) {
        try {
          const remote = await stripe.subscriptions.retrieve(sub.stripe.subscriptionId);
          alreadyGone = remote?.status === 'canceled';
        } catch (e2) {
          alreadyGone = e2?.code === 'resource_missing' || e2?.statusCode === 404;
        }
      }
      if (alreadyGone) {
        await Subscription.findByIdAndUpdate(sub._id, { status: 'cancelled', cancelledAt: new Date() });
        invalidateEntitlements(userId);
        return { message: 'Subscription cancelled' };
      }
      console.error('[billing] cancelSubscription failed:', err.message);
      throw Object.assign(new Error('Could not cancel subscription right now — please try again'), { status: 502 });
    }
    sub.cancelAtPeriodEnd = true;
    await sub.save();
    return { message: 'Subscription will cancel at end of billing period', cancelAt: sub.currentPeriodEnd };
  }

  // ── Resume ────────────────────────────────────────────────────────────────────

  async resumeSubscription(userId) {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
    const sub = await Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] }, 'stripe.subscriptionId': { $ne: null } });
    if (!sub) throw Object.assign(new Error('No active subscription'), { status: 404 });
    await stripe.subscriptions.update(sub.stripe.subscriptionId, { cancel_at_period_end: false });
    sub.cancelAtPeriodEnd = false;
    await sub.save();
    return { message: 'Subscription resumed' };
  }

  // ── Non-payment ──────────────────────────────────────────────────────────────
  // Renewal policy: the first failed charge opens a 24-hour window (bots keep
  // answering); one automatic retry runs at the end of it; if that fails the
  // subscription is cancelled at once — plan, add-ons, portals, domains.
  // The unpaid renewal invoice is voided: the period was never delivered.

  async whatCancellationRemoves(userId, sub) {
    const [plan, bots, projectIds, addonDocs] = await Promise.all([
      Plan.findById(sub.plan).select('name').lean(),
      Bot.countDocuments({ owner: userId, deletedAt: null, isActive: true }),
      Project.find({ owner: userId }).distinct('_id'),
      Addon.find({ key: { $in: (sub.addons || []).filter((a) => a.status === 'active' && !a.pendingPayment).map((a) => a.key) } }).select('name').lean(),
    ]);
    const links = await PortalLink.find({ project: { $in: projectIds }, isActive: true }).select('customDomain.domain').lean();
    return {
      plan: plan?.name || 'your plan',
      bots,
      portals: links.length,
      addons: addonDocs.map((a) => a.name),
      customDomains: links.map((l) => l.customDomain?.domain).filter(Boolean),
    };
  }

  async cancelForNonPayment(userId) {
    const sub = await Subscription.findOne({ user: userId, status: 'past_due', 'stripe.subscriptionId': { $ne: null } });
    if (!sub) return { cancelled: false };
    // Stripe is the authority: if it was paid meanwhile (Smart Retry, hosted
    // page), bring our row back instead of cancelling a paying customer.
    const live = await stripe.subscriptions.retrieve(sub.stripe.subscriptionId).catch(() => null);
    if (live && ['active', 'trialing'].includes(live.status)) {
      await Subscription.updateOne({ _id: sub._id }, { $set: { status: 'active', pastDueSince: null, 'paymentRetries.count': 0, 'paymentRetries.lastAt': null } });
      invalidateEntitlements(userId);
      return { cancelled: false, recovered: true };
    }
    let cancelled;
    try {
      cancelled = await stripe.subscriptions.cancel(sub.stripe.subscriptionId, { invoice_now: false, prorate: false });
    } catch (err) {
      const gone = err?.code === 'resource_missing' || err?.statusCode === 404;
      if (!gone) throw err;
      cancelled = { id: sub.stripe.subscriptionId };
    }
    const open = await stripe.invoices.list({ subscription: sub.stripe.subscriptionId, status: 'open', limit: 10 }).catch(() => ({ data: [] }));
    for (const inv of open.data) {
      await stripe.invoices.voidInvoice(inv.id).catch((e) => console.error('[billing] void after non-payment cancel failed:', e.message));
    }
    await this._onSubscriptionDeleted(cancelled);
    console.log(`[billing] subscription ${sub._id} cancelled for non-payment`);
    return { cancelled: true };
  }

  // ── Retry a failed renewal payment ───────────────────────────────────────────
  // Tries to pay the open invoice with the saved card. If that fails (or no
  // card), returns Stripe's hosted invoice page URL so the customer can pay
  // with a different card.

  async retryPayment(userId) {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
    const sub = await Subscription.findOne({
      user: userId,
      status: { $in: ['past_due', 'active'] },
      'stripe.subscriptionId': { $ne: null },
    });
    if (!sub) throw Object.assign(new Error('No subscription found'), { status: 404 });

    const stripeSub = await stripe.subscriptions.retrieve(sub.stripe.subscriptionId, { expand: ['latest_invoice'] });
    const invoice = stripeSub.latest_invoice;
    if (!invoice || invoice.status === 'paid') {
      // A stale failed-payment event may have marked us past due after the
      // customer paid — Stripe says paid, so the row follows.
      if (sub.status === 'past_due' && ['active', 'trialing'].includes(stripeSub.status)) {
        await Subscription.updateOne({ _id: sub._id }, { $set: { status: 'active', pastDueSince: null, 'paymentRetries.count': 0, 'paymentRetries.lastAt': null } });
        invalidateEntitlements(userId);
      }
      return { paid: true, message: 'Your subscription is already paid up.' };
    }
    if (invoice.status !== 'open') {
      throw Object.assign(new Error('No payable invoice found — please contact support'), { status: 400 });
    }

    try {
      const paidInvoice = await stripe.invoices.pay(invoice.id);
      if (paidInvoice.status === 'paid') {
        // Webhook will confirm, but reflect success immediately
        sub.status = 'active';
        sub.pastDueSince = null;
        await sub.save();
        invalidateEntitlements(userId);
        return { paid: true, message: 'Payment successful — your subscription is active again.' };
      }
    } catch (err) {
      // A card decline / bank challenge is a failed payment. Anything else
      // (network, Stripe outage) is NOT — propagate so the caller does not
      // treat it as the customer's failure.
      const paymentFailure = err?.type === 'StripeCardError'
        || ['invoice_payment_intent_requires_action', 'card_declined', 'payment_intent_authentication_failure'].includes(err?.code)
        || /requires_action|declined|authenticat/i.test(err?.message || '');
      if (!paymentFailure) throw err;
      console.error('[billing] retryPayment charge failed:', err.message);
    }

    // Saved card declined or unavailable — hand over Stripe's hosted invoice
    // page, which accepts any card.
    const hosted = invoice.hosted_invoice_url
      || (await stripe.invoices.retrieve(invoice.id)).hosted_invoice_url;
    return {
      paid: false,
      hostedInvoiceUrl: hosted || null,
      message: 'We could not charge your saved card. Pay with another card via the secure invoice page.',
    };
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
      // invoiceUrl is cached on the Payment doc; only fetch the ones missing
      // it (older records from before the field existed), in parallel.
      await Promise.all(payments.map(async (p) => {
        if (!p.invoiceUrl && p.stripe?.invoiceId) {
          try {
            const inv = await stripe.invoices.retrieve(p.stripe.invoiceId);
            p.invoiceUrl = inv.invoice_pdf || inv.hosted_invoice_url || null;
            if (p.invoiceUrl) await Payment.updateOne({ _id: p._id }, { invoiceUrl: p.invoiceUrl });
          } catch {}
        }
      }));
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
      case 'customer.subscription.pending_update_applied': {
        const sub = await Subscription.findOne({ 'stripe.subscriptionId': event.data.object.id }).select('_id stripe').lean();
        if (sub) await this._settlePendingAddons(sub, event.data.object);
        break;
      }
      case 'customer.subscription.pending_update_expired':
        await this._onPendingUpdateExpired(event.data.object); break;
      case 'customer.subscription.deleted':
        await this._onSubscriptionDeleted(event.data.object); break;
      case 'invoice.payment_succeeded':
        await this._onPaymentSucceeded(event.data.object); break;
      case 'invoice.payment_action_required':
      case 'invoice.payment_failed':
        await this._onPaymentFailed(event.data.object); break;
      case 'checkout.session.completed':
        await this._onCheckoutCompleted(event.data.object); break;
      case 'charge.refunded':
        await this._onChargeRefunded(event.data.object); break;
    }
  }

  // ── Webhook handlers ──────────────────────────────────────────────────────────

  async _onSubscriptionUpdated(s) {
    // Stripe does not guarantee delivery order: a stale "active" event can
    // land after a "past_due" one. Always apply the live object.
    try { s = await stripe.subscriptions.retrieve(s.id); } catch (e) { console.error('[billing] live sub fetch failed, using event payload:', e.message); }
    let { userId, planId, interval } = s.metadata || {};
    let sub = await Subscription.findOne({ 'stripe.subscriptionId': s.id });
    // The price on the subscription is the truth for which plan is paid for
    // (a portal-side plan switch never updates our metadata). Only a pending
    // downgrade keeps the local plan ahead of Stripe on purpose.
    const livePriceId = planItemOf(s)?.price?.id;
    if (livePriceId && !sub?.pendingPlanChange?.planId) {
      const byPrice = await Plan.findOne({ $or: [{ 'stripe.monthlyPriceId': livePriceId }, { 'stripe.yearlyPriceId': livePriceId }] }).select('_id stripe').lean();
      if (byPrice) {
        planId = String(byPrice._id);
        interval = byPrice.stripe?.yearlyPriceId === livePriceId ? 'yearly' : 'monthly';
      }
    }

    if (!sub && userId && planId && ['active', 'trialing'].includes(s.status)) {
      await Subscription.updateMany({ user: userId, status: 'active' }, { status: 'cancelled', cancelledAt: new Date() });
      await this._cancelOtherStripeSubs(s.customer, s.id);
      sub = await this._createSubscriptionRow({
        user: userId, plan: planId, status: 'active', interval: interval || 'monthly',
        stripe: { subscriptionId: s.id, customerId: s.customer },
      });
      await this._carryBonusCredits(userId, sub._id);
    }
    if (!sub) {
      if (s.status === 'incomplete_expired' && s.metadata?.couponId && s.metadata?.userId) {
        await releaseCoupon(s.metadata.couponId, s.metadata.userId).catch(() => {});
      }
      return;
    }

    if (s.status === 'incomplete_expired') {
      await Subscription.updateOne(
        { _id: sub._id },
        { $set: { status: 'cancelled', cancelledAt: new Date() } },
      );
      const cId = s.metadata?.couponId; const uId = s.metadata?.userId;
      if (cId && uId) await releaseCoupon(cId, uId).catch(() => {});
      return;
    }

    // Collect all changes into one atomic $set — this handler races
    // invoice.payment_succeeded and checkout.session.completed for the same
    // sub, and a whole-doc save() used to clobber their writes (including a
    // concurrent top-up's $inc bonusCredits).
    const status = s.status === 'active' ? 'active'
      : s.status === 'past_due' ? 'past_due'
      : s.status === 'trialing' ? 'trialing'
      : s.status === 'incomplete' ? 'incomplete'
      : sub.status;
    const set = { status, cancelAtPeriodEnd: s.cancel_at_period_end };
    if (status === 'active') set.pastDueSince = null;
    else if (status === 'past_due' && !sub.pastDueSince) set.pastDueSince = new Date();

    // Enterprise tail billing at the moment the period ADVANCES. For
    // invoice-billed subs, invoice.payment_succeeded arrives only when the
    // customer pays (possibly days later) — by then the window has rolled and
    // the last hours of the old window's overage would escape billing. Bill
    // the closing window's tail here, while sub still holds the OLD period.
    const periods = subPeriods(s);
    const periodAdvanced = periods.start && sub.currentPeriodStart
      && periods.start.getTime() > new Date(sub.currentPeriodStart).getTime();
    if (periodAdvanced) {
      const planDoc = await Plan.findById(sub.plan).lean();
      if (planDoc?.isEnterprise) {
        await this.billEnterpriseUsage(sub, planDoc, { asOf: new Date(periods.start.getTime() - 1) }).catch((err) => {
          console.error(`[billing] enterprise tail billing on period advance failed for sub ${sub._id}:`, err.message);
        });
      }
    }

    if (periods.start) set.currentPeriodStart = periods.start;
    if (periods.end) set.currentPeriodEnd = periods.end;
    if (s.canceled_at) set.cancelledAt = new Date(s.canceled_at * 1000);
    // Update plan if metadata changed (upgrade/downgrade path)
    if (planId && planId !== sub.plan?.toString()) set.plan = planId;
    if (interval) set.interval = interval;
    set.addons = this._syncAddonsFromItems(sub, s);
    await Subscription.updateOne({ _id: sub._id }, { $set: set });
    invalidateEntitlements(sub.user);
  }

  // Stripe's items are the truth for what is being PAID for. Local entries
  // that Stripe no longer has stay only while they're running out a paid
  // period (status 'cancelling' with a future endsAt) — that is how "cancel
  // at period end, no refund" works: the item is removed from Stripe at
  // once so the next invoice excludes it, and access lasts to endsAt.
  _syncAddonsFromItems(sub, stripeSub) {
    const now = Date.now();
    const local = sub.addons || [];
    const next = [];
    for (const item of addonItemsOf(stripeSub)) {
      const key = item.price.metadata.addon;
      const prev = local.find((a) => a.key === key);
      next.push({
        key,
        quantity: item.quantity || 1,
        stripeItemId: item.id,
        status: 'active',
        startedAt: prev?.startedAt || new Date(),
        endsAt: null,
        // Cleared by _settlePendingAddons once Stripe confirms the payment
        pendingPayment: !!prev?.pendingPayment,
        pendingInvoiceUrl: prev?.pendingPayment ? prev.pendingInvoiceUrl || null : null,
        // The coupon it was claimed with — it says whether the add-on is free
        // and it is how one-use-per-customer is enforced. Must survive a
        // re-sync or both are silently lost.
        coupon: prev?.coupon || null,
      });
    }
    for (const a of local) {
      if (next.some((n) => n.key === a.key)) continue;
      // Awaiting payment: Stripe holds it as a pending update, so there is no
      // item yet — keep our entry or the paid add-on can never be settled.
      if (a.pendingPayment) { next.push(a); continue; }
      if (a.status === 'cancelling' && a.endsAt && new Date(a.endsAt).getTime() > now) next.push(a);
    }
    return next;
  }

  async _onSubscriptionDeleted(s) {
    // Only the first caller (webhook or cancelForNonPayment) runs the
    // cascade; a second delivery finds it already cancelled and does nothing.
    const sub = await Subscription.findOneAndUpdate(
      { 'stripe.subscriptionId': s.id, status: { $ne: 'cancelled' } },
      { status: 'cancelled', cancelledAt: new Date(), pastDueSince: null },
      { new: true },
    );
    if (sub) {
      // Enterprise: invoice any unbilled usage immediately as a final invoice
      const plan = await Plan.findById(sub.plan).lean();
      if (plan?.isEnterprise && plan.tokenRate > 0) {
        await this.billEnterpriseUsage(sub, plan, { finalize: true }).catch((err) => {
          console.error(`[billing] final enterprise usage invoice failed for sub ${sub._id}:`, err.message);
        });
      }
      await this._endAddonsWithSubscription(sub);
      this._sendRenewalEmail(sub.user, 'cancelled', null, sub.currentPeriodEnd).catch(() => {});
    }
  }

  // Add-ons die with their subscription: the row's add-on list is cleared
  // and projects flip to 'cancelling' with endsAt = now so the lifecycle job
  // tears down their custom domains. Idempotent.
  async _endAddonsWithSubscription(sub) {
    await Subscription.updateOne({ _id: sub._id }, { $set: { addons: [] } });
    await Project.updateMany(
      { owner: sub.user, 'customDomainAddon.status': { $in: ['active', 'cancelling'] } },
      { $set: { 'customDomainAddon.status': 'cancelling', 'customDomainAddon.endsAt': new Date(), 'customDomainAddon.pendingPayment': false, 'customDomainAddon.pendingInvoiceUrl': null } },
    );
    invalidateEntitlements(sub.user);
  }

  // Sync refunds made from the Stripe dashboard (or chargebacks) so local
  // Payment records stay truthful. Passive bookkeeping only — the product has
  // a no-refund policy and exposes no refund UI.
  async _onChargeRefunded(charge) {
    const piId = charge.payment_intent;
    if (!piId) return;
    const payment = await Payment.findOne({
      'stripe.paymentIntentId': piId,
      amount: { $gt: 0 },
      status: { $in: ['succeeded', 'refunded'] },
    });
    if (!payment) return;

    const totalRefunded = charge.amount_refunded || 0;
    const alreadyRecorded = payment.refundedAmount || 0;
    if (totalRefunded <= alreadyRecorded) return; // already synced

    // CAS on the previously-recorded amount: a concurrent/redelivered event
    // that already advanced refundedAmount makes this a no-op instead of
    // writing a second negative row for the same delta.
    const delta = totalRefunded - alreadyRecorded;
    // When nothing was recorded yet, match 0, null, AND a missing field —
    // legacy rows predate the refundedAmount default, and a bare 0 equality
    // does not match a document where the field is absent.
    const casFilter = alreadyRecorded === 0 ? { $in: [0, null] } : alreadyRecorded;
    const advanced = await Payment.findOneAndUpdate(
      { _id: payment._id, refundedAmount: casFilter },
      {
        $set: {
          refundedAmount: totalRefunded,
          ...(totalRefunded >= payment.amount ? { status: 'refunded' } : {}),
        },
      },
    );
    if (!advanced) return; // lost the race — the winner writes the ledger row

    await createPaymentOnce({
      user: payment.user,
      subscription: payment.subscription,
      amount: -delta,
      amountUsd: -(delta / 100),
      currency: charge.currency || payment.currency,
      status: 'refunded',
      stripe: { paymentIntentId: piId, refundId: charge.refunds?.data?.[0]?.id || null },
      description: 'Refund (synced from Stripe)',
      // Keyed on the cumulative refunded amount: each distinct refund state
      // gets one row; redelivery of the same state collides and no-ops.
      dedupeKey: `stripe:refund:${piId}:${totalRefunded}`,
    });

    // A refunded top-up takes its credits back, pro rata to the amount
    // refunded (floored at zero — spent credits are not chased).
    if (String(payment.dedupeKey || '').startsWith('stripe:topup:') && payment.amount > 0) {
      const grantedCredits = Math.floor((payment.amount / 100) * CREDITS_PER_DOLLAR);
      const claw = Math.round(grantedCredits * (delta / payment.amount));
      if (claw > 0) {
        await Subscription.updateOne(
          { user: payment.user, status: { $in: ['active', 'trialing', 'past_due'] } },
          { $inc: { bonusCredits: -claw } },
        );
        await Subscription.updateMany({ user: payment.user, bonusCredits: { $lt: 0 } }, { $set: { bonusCredits: 0 } });
        invalidateEntitlements(payment.user);
        console.warn(`[billing] refund on top-up ${piId}: clawed back ${claw} credits from user ${payment.user}`);
      }
    }
  }

  // ── Enterprise metered usage ─────────────────────────────────────────────
  // Enterprise plans bill a monthly platform fee (plan.price, a normal Stripe
  // subscription price) which INCLUDES limits.tokensPerMonth tokens. Only
  // usage ABOVE that allowance is billed, at plan.tokenRate £/1M. Overage is
  // pushed daily as PENDING invoice items, which Stripe sweeps into the next
  // subscription invoice — one invoice per month: fee + overage.

  async billAllEnterpriseUsage() {
    if (!stripe) return;
    const subs = await Subscription.find({
      status: { $in: ['active', 'past_due'] },
      'stripe.subscriptionId': { $ne: null },
    }).populate('plan');

    for (const sub of subs) {
      const plan = sub.plan;
      if (!plan?.isEnterprise || !(plan.tokenRate > 0)) continue;
      try {
        await this.billEnterpriseUsage(sub, plan);
      } catch (err) {
        console.error(`[billing] enterprise usage billing failed for sub ${sub._id}:`, err.message);
      }
    }
  }

  // `asOf`: bill the window that contains this instant. The renewal hooks
  // pass the last millisecond of the closing period so its tail (usage after
  // the last cron run) is invoiced before the window marker rolls forward.
  async billEnterpriseUsage(sub, plan, { finalize = false, asOf = null } = {}) {
    const { TokenUsage } = require('@augnovo/db');
    if (!stripe) return;
    const customerId = sub.stripe?.customerId || await this._getCustomerId(sub.user);
    if (!customerId) return;

    // Included allowance and rate: the deal terms set in the internal
    // dashboard when present, the plan's defaults otherwise.
    const { includedTokens, ratePer1M } = enterpriseTerms(sub, plan);
    if (!(ratePer1M > 0)) return;

    const now = asOf ? new Date(asOf) : new Date();
    const windowStart = monthlyWindowStart(sub, now);

    // Overage already invoiced this window — resets when the window rolls
    const sameWindow = sub.usageBilledWindowStart
      && new Date(sub.usageBilledWindowStart).getTime() === windowStart.getTime();
    const alreadyBilled = sameWindow ? (sub.usageBilledTokens || 0) : 0;

    const usage = await TokenUsage.aggregate([
      { $match: { user: sub.user, createdAt: { $gt: windowStart, $lte: now } } },
      { $group: { _id: null, tokens: { $sum: '$totalTokens' } } },
    ]);
    const used = usage[0]?.tokens || 0;
    const overage = Math.max(0, used - includedTokens);
    const deltaTokens = overage - alreadyBilled;
    const pence = Math.round((deltaTokens / 1_000_000) * ratePer1M * 100);

    if (deltaTokens > 0 && pence >= 1) {
      // Claim the delta atomically BEFORE creating the invoice item, guarded
      // on the values we read — cron, renewal webhook, and cancellation can
      // run concurrently, and only one claimant may bill this slice. If the
      // invoice-item call then fails, the slice goes unbilled (undercharge)
      // rather than ever double-charging.
      const claimed = await Subscription.findOneAndUpdate(
        {
          _id: sub._id,
          // `?? null` (not `|| 0`): a null filter matches docs where the field
          // is missing entirely (pre-schema subs) — {field: 0} would not, and
          // those subs would silently never be billed.
          usageBilledTokens: sub.usageBilledTokens ?? null,
          usageBilledWindowStart: sub.usageBilledWindowStart || null,
        },
        {
          usageBilledTokens: alreadyBilled + deltaTokens,
          usageBilledWindowStart: windowStart,
        },
      );
      if (claimed) {
        try {
          await stripe.invoiceItems.create({
            customer: customerId,
            currency: 'gbp',
            amount: pence,
            description: `Usage overage: ${deltaTokens.toLocaleString()} tokens above the ${includedTokens.toLocaleString()} included @ £${ratePer1M.toFixed(2)}/1M`,
          });
        } catch (err) {
          console.error(`[billing] invoice item failed for sub ${sub._id} — ${deltaTokens} tokens NOT billed:`, err.message);
        }
      }
    } else if (!sameWindow) {
      // Roll the window marker even when there's nothing to bill
      await Subscription.updateOne({ _id: sub._id }, {
        usageBilledTokens: 0,
        usageBilledWindowStart: windowStart,
      });
    }
    // deltaTokens > 0 but under a penny: leave the counter alone so the
    // remainder accrues to the next run instead of being rounded away.

    // On cancellation, sweep whatever pending items exist (this run's AND any
    // accrued by earlier cron runs) into a final invoice now — a cancelled
    // subscription produces no future invoice to absorb them, and stale
    // pending items would otherwise attach to an unrelated future invoice.
    if (finalize) {
      const pendingItems = await stripe.invoiceItems.list({ customer: customerId, pending: true, limit: 1 });
      if (pendingItems.data.length > 0) {
        const invoice = await stripe.invoices.create({
          customer: customerId,
          collection_method: 'send_invoice',
          days_until_due: 7,
          pending_invoice_items_behavior: 'include',
          description: 'Final usage invoice',
        });
        await stripe.invoices.finalizeInvoice(invoice.id);
        await stripe.invoices.sendInvoice(invoice.id);
      }
    }
  }

  // Stripe applied a pending add-on (invoice paid): unlock whatever our
  // record holds as pending — but only what is actually on the Stripe
  // subscription now, and with the real item id and quantity.
  async _settlePendingAddons(sub, stripeSub = null) {
    if (!sub) return;
    const fresh = stripeSub || await stripe.subscriptions.retrieve(sub.stripe.subscriptionId);
    if (fresh.pending_update) return; // still waiting on payment
    const items = addonItemsOf(fresh);
    const current = await Subscription.findById(sub._id).select('user addons').lean();
    if (!current) return;
    let changed = false;
    for (const a of current.addons || []) {
      if (!a.pendingPayment) continue;
      const it = items.find((i) => i.price.metadata.addon === a.key);
      if (!it) continue; // not applied (yet)
      await Subscription.updateOne({ _id: sub._id, 'addons.key': a.key }, { $set: { 'addons.$.pendingPayment': false, 'addons.$.pendingInvoiceUrl': null, 'addons.$.stripeItemId': it.id, 'addons.$.quantity': it.quantity || 1 } });
      changed = true;
      console.log(`[billing] add-on ${a.key} applied for sub ${sub._id}`);
    }
    // Project flags are settled on the strength of the Stripe item alone —
    // the sub entry may already have been rebuilt from items by then.
    const domainKeys = (await Addon.find({ featureKey: 'customDomain' }).select('key').lean()).map((a) => a.key);
    if (items.some((i) => domainKeys.includes(i.price.metadata.addon))) {
      const r = await Project.updateMany({ owner: current.user, 'customDomainAddon.pendingPayment': true }, { $set: { 'customDomainAddon.pendingPayment': false, 'customDomainAddon.pendingInvoiceUrl': null } });
      if (r.modifiedCount) { changed = true; console.log(`[billing] custom-domain add-on applied for ${r.modifiedCount} project(s) of sub ${sub._id}`); }
    }
    if (changed) invalidateEntitlements(current.user);
  }

  // Pending add-ons whose bank confirmation was never completed: after this
  // long we stop waiting (Stripe would wait 23h) — the open invoice is
  // voided, which also drops Stripe's pending change, and the entry goes.
  // The customer simply buys again when they are ready.
  async expireStalePendingAddons({ maxAgeMs = 60 * 60 * 1000 } = {}) {
    const cutoff = new Date(Date.now() - maxAgeMs);
    const subs = await Subscription.find({
      'stripe.subscriptionId': { $ne: null },
      $or: [
        { addons: { $elemMatch: { pendingPayment: true, startedAt: { $lte: cutoff } } } },
      ],
    }).select('_id user stripe addons').lean();
    const projects = await Project.find({ 'customDomainAddon.pendingPayment': true, 'customDomainAddon.startedAt': { $lte: cutoff } }).select('owner').lean();
    const owners = new Set([...subs.map((x) => String(x.user)), ...projects.map((p) => String(p.owner))]);
    let dropped = 0;
    for (const owner of owners) {
      const sub = subs.find((x) => String(x.user) === owner)
        || await Subscription.findOne({ user: owner, 'stripe.subscriptionId': { $ne: null }, status: { $in: ['active', 'trialing', 'past_due'] } }).select('_id user stripe addons').lean();
      if (!sub) continue;
      const open = await stripe.invoices.list({ subscription: sub.stripe.subscriptionId, status: 'open', limit: 10 }).catch(() => ({ data: [] }));
      for (const inv of open.data) {
        if (inv.billing_reason === 'subscription_update') await stripe.invoices.voidInvoice(inv.id).catch(() => {});
      }
      await this._onPendingUpdateExpired({ id: sub.stripe.subscriptionId });
      dropped++;
    }
    return dropped;
  }

  // Stripe gave up on an unpaid pending add-on (or its invoice was voided):
  // drop what we recorded as pending and release any domain that was
  // attached on the strength of it.
  async _onPendingUpdateExpired(s) {
    const sub = await Subscription.findOne({ 'stripe.subscriptionId': s.id }).select('user addons').lean();
    if (!sub) return;
    const pending = (sub.addons || []).filter((a) => a.pendingPayment);
    if (pending.length) {
      await Subscription.updateOne({ _id: sub._id }, { $pull: { addons: { pendingPayment: true } } });
    }
    const projects = await Project.find({ owner: sub.user, 'customDomainAddon.pendingPayment': true }).select('_id name').lean();
    for (const p of projects) {
      await Project.updateOne({ _id: p._id }, { $set: { customDomainAddon: { status: 'none', startedAt: null, endsAt: null, pendingPayment: false, pendingInvoiceUrl: null } } });
      const links = await PortalLink.find({ project: p._id, 'customDomain.domain': { $exists: true, $nin: [null, ''] } }).select('_id').lean();
      for (const l of links) {
        await require('../../portalDomainService').removeCustomDomain(l._id, sub.user)
          .catch((e) => console.error('[billing] domain release after expired add-on failed:', e.message));
      }
    }
    if (pending.length || projects.length) {
      invalidateEntitlements(sub.user);
      console.log(`[billing] pending add-on expired unpaid for sub ${sub._id}: ${pending.map((a) => a.key).join(', ') || projects.length + ' project(s)'}`);
    }
  }

  async _onPaymentSucceeded(invoice) {
    if (!invoice.subscription) return;

    let sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription });
    if (!sub && invoice.billing_reason === 'subscription_create') {
      // The invoice-paid event beat the subscription-active event: create
      // the row now so this first payment is not lost.
      await this._onSubscriptionUpdated({ id: invoice.subscription }).catch((e) => console.error('[billing] early create failed:', e.message));
      sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription });
    }
    if (!sub) return;

    const stripeSub = await stripe.subscriptions.retrieve(invoice.subscription);
    if (invoice.billing_reason === 'subscription_update') await this._settlePendingAddons(sub, stripeSub);
    // Never resurrect a subscription Stripe has cancelled (late delivery).
    if (!['active', 'trialing', 'past_due'].includes(stripeSub.status)) return;

    // All subscription-doc changes are collected into one atomic $set —
    // customer.subscription.updated and checkout.session.completed can run
    // concurrently for the same sub, and a whole-doc save() here used to
    // clobber their writes (a top-up's $inc bonusCredits could be lost).
    const set = {
      // Covers the first payment too, in case confirm() was never called
      // (user closed the tab before redirect).
      status: 'active',
      pastDueSince: null, // payment received — grace window over
      'paymentRetries.count': 0,
      'paymentRetries.lastAt': null,
    };
    const unset = {};

    // Apply pending downgrade if it was due at this renewal
    if (sub.pendingPlanChange?.planId && sub.pendingPlanChange?.effectiveDate) {
      const effectiveDate = new Date(sub.pendingPlanChange.effectiveDate);
      if (effectiveDate <= new Date()) {
        const { planId, priceId, interval: newInterval, scheduleId } = sub.pendingPlanChange;
        try {
          if (scheduleId) {
            // The subscription schedule already moved the item at the period
            // boundary; only the metadata and our row need to follow.
            await stripe.subscriptions.update(sub.stripe.subscriptionId, { metadata: { planId: planId.toString(), interval: newInterval } });
          } else {
            const currentItemId = planItemOf(stripeSub)?.id;
            // Swap to the new (lower) price — no immediate invoice (renewal already processed)
            await stripe.subscriptions.update(sub.stripe.subscriptionId, {
              items: [{ id: currentItemId, price: priceId }],
              proration_behavior: 'none',
              metadata: { planId: planId.toString(), interval: newInterval },
            });
          }
          set.plan = planId;
          set.interval = newInterval;
        } catch (err) {
          console.error('[billing] failed to apply pending downgrade:', err.message);
        }
        unset.pendingPlanChange = 1;
      }
    }

    // On renewal, bill the tail of the closing window's overage BEFORE the
    // period dates roll forward (the daily cron last ran up to ~24h ago).
    // These items land on the following invoice — usage bills in arrears.
    if (invoice.billing_reason === 'subscription_cycle') {
      const planDoc = await Plan.findById(sub.plan).lean();
      if (planDoc?.isEnterprise) {
        await this.billEnterpriseUsage(sub, planDoc, { asOf: sub.currentPeriodEnd ? new Date(new Date(sub.currentPeriodEnd).getTime() - 1) : null }).catch((err) => {
          console.error(`[billing] enterprise tail-usage billing failed for sub ${sub._id}:`, err.message);
        });
      }
    }

    // Update period dates — belt-and-suspenders alongside customer.subscription.updated
    {
      const p = subPeriods(stripeSub);
      if (p.start) set.currentPeriodStart = p.start;
      if (p.end) set.currentPeriodEnd = p.end;
    }

    // Reset per-cycle state ONLY on a real renewal. Upgrade proration
    // invoices also fire invoice.payment_succeeded (billing_reason
    // 'subscription_update') and must not wipe credits mid-cycle.
    if (invoice.billing_reason === 'subscription_cycle') {
      set.creditAlert50Sent = false;
      set.creditAlert90Sent = false;
      set.creditAlert100Sent = false;
      // Top-up credits are paid for and roll over — they are only ever
      // consumed by usage or clawed back by a refund.
    }

    // First successful payment consumes the coupon (idempotent per user)
    if (invoice.billing_reason === 'subscription_create' && stripeSub.metadata?.couponId) {
      if (!sub.couponUsed) set.couponUsed = stripeSub.metadata.couponId;
      await consumeCoupon(stripeSub.metadata.couponId, sub.user);
    }

    await Subscription.updateOne(
      { _id: sub._id, status: { $ne: 'cancelled' } },
      Object.keys(unset).length ? { $set: set, $unset: unset } : { $set: set },
    );
    invalidateEntitlements(sub.user);

    // Record payment — the unique dedupeKey makes redeliveries no-ops, and
    // the email goes out only from the delivery that created the row.
    // Legacy rows (pre-dedupeKey) sit outside the unique index — skip them.
    const legacy = await Payment.findOne({ 'stripe.invoiceId': invoice.id, status: 'succeeded', dedupeKey: { $exists: false } }).select('_id').lean();
    if (legacy) return;
    const plan = await Plan.findById(sub.plan);
    const created = await createPaymentOnce({
      user: sub.user, subscription: sub._id,
      amount: invoice.amount_paid, amountUsd: plan?.price || 0,
      currency: invoice.currency, status: 'succeeded',
      stripe: { paymentIntentId: invoice.payment_intent, invoiceId: invoice.id },
      invoiceUrl: invoice.hosted_invoice_url || invoice.invoice_pdf || null,
      periodStart: subPeriods(stripeSub).start,
      periodEnd: subPeriods(stripeSub).end,
      description: `Renewal — ${plan?.name || 'plan'}`,
      // Key on the payment intent when present so this dedupes against the
      // inline upgrade-path write for the same charge (which uses stripe:pi:).
      dedupeKey: invoice.payment_intent
        ? `stripe:pi:${invoice.payment_intent}`
        : `stripe:inv:${invoice.id}:succeeded`,
    });

    if (created) {
      this._sendRenewalEmail(sub.user, 'succeeded', invoice, set.currentPeriodEnd || sub.currentPeriodEnd).catch(() => {});
    }
  }

  async _onPaymentFailed(invoice) {
    if (!invoice.subscription) return;
    // Only a RENEWAL of an already-paid subscription opens the 24-hour grace
    // window (bots keep answering, one retry, then cancellation). A first
    // payment that fails activates nothing — the customer stays on Free —
    // and an add-on or upgrade proration that fails is held by Stripe as a
    // pending update or voided outright, never a past-due subscription.
    if (invoice.billing_reason !== 'subscription_cycle') return;
    const sub = await Subscription.findOne({ 'stripe.subscriptionId': invoice.subscription });
    if (!sub) return;
    // Deliveries are unordered: this failure may already have been paid.
    const live = await stripe.invoices.retrieve(invoice.id).catch(() => null);
    if (live && live.status !== 'open') return;

    // Atomic, targeted writes — never a whole-doc save (concurrent webhooks).
    await Subscription.updateOne({ _id: sub._id, status: { $ne: 'cancelled' } }, { $set: { status: 'past_due' } });
    // Grace window starts at the FIRST failure only.
    await Subscription.updateOne(
      { _id: sub._id, pastDueSince: null },
      { $set: { pastDueSince: new Date() } },
    );
    invalidateEntitlements(sub.user);

    // Keyed per dunning ATTEMPT (attempt_count), not per invoice: Stripe
    // Smart Retries re-fail the same invoice days apart and the customer must
    // be warned each time — while redeliveries of the SAME attempt stay
    // deduped. Legacy rows (pre-dedupeKey) recorded one row per invoice; the
    // customer keeps getting per-attempt emails either way.
    const created = await createPaymentOnce({
      user: sub.user, subscription: sub._id,
      amount: invoice.amount_due, currency: invoice.currency, status: 'failed',
      stripe: { paymentIntentId: invoice.payment_intent, invoiceId: invoice.id },
      description: 'Payment failed — renewal',
      dedupeKey: `stripe:inv:${invoice.id}:failed:${invoice.attempt_count ?? 0}`,
    });

    // Failure email only from the delivery that recorded this attempt
    if (created) this._sendRenewalEmail(sub.user, 'failed', invoice, null).catch(() => {});
  }

  // ── Email notifications ───────────────────────────────────────────────────────

  async _sendRenewalEmail(userId, event, invoice, nextRenewalDate) {
    const user = await User.findById(userId).select('email name').lean();
    if (!user?.email) return;

    const portalUrl = DASHBOARD_URL ? `${DASHBOARD_URL}/billing` : 'https://app.augnovo.com/billing';
    const hi = `Hi ${escapeHtml(user.name || 'there')},`;

    const templates = {
      succeeded: {
        subject: 'Your Augnovo subscription has been renewed',
        heading: 'Subscription renewed',
        intro: `${hi} your Augnovo subscription has been renewed successfully.`,
        bodyHtml: `
          ${invoice ? `<p style="margin:0 0 6px;"><strong>Amount charged:</strong> £${(invoice.amount_paid / 100).toFixed(2)}</p>` : ''}
          ${nextRenewalDate ? `<p style="margin:0;"><strong>Next renewal:</strong> ${new Date(nextRenewalDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>` : ''}`,
        cta: { label: 'View billing details', url: portalUrl },
      },
      failed: {
        subject: 'Action required: Your Augnovo payment failed',
        heading: 'Payment failed',
        intro: `${hi} we were unable to process your Augnovo subscription renewal payment. Please update your payment method to keep your subscription active.`,
        bodyHtml: `
          ${invoice ? `<p style="margin:0 0 10px;"><strong>Amount due:</strong> £${(invoice.amount_due / 100).toFixed(2)}</p>` : ''}
          <p style="margin:0;color:#7c79a0;font-size:13px;">If not updated, your subscription will be cancelled after a few retry attempts.</p>`,
        cta: { label: 'Update payment method', url: portalUrl },
      },
      cancelled: {
        subject: 'Your Augnovo subscription has ended',
        heading: 'Subscription ended',
        intro: `${hi} your Augnovo subscription has ended. Your chatbots, client portals and knowledge uploads are paused until you choose a plan again — nothing is deleted, and everything comes back the moment you resubscribe from the billing page.`,
        cta: { label: 'View plans', url: portalUrl },
      },
    };

    const t = templates[event];
    if (!t) return;

    await sendBrandedEmail({
      to: user.email,
      subject: t.subject,
      preheader: t.intro.replace(/<[^>]*>/g, '').slice(0, 120),
      heading: t.heading,
      intro: t.intro,
      bodyHtml: t.bodyHtml || '',
      cta: t.cta,
      footerNote: 'You received this email about billing on your Augnovo account.',
    });
  }

  // ── Credit top-up checkout ────────────────────────────────────────────────────

  async buyCredits(userId, couponCode = null, amountDollars = 50) {
    if (!stripe) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
    const user = await User.findById(userId);
    if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

    // Bonus credits live on the subscription — without an active one the
    // credits would be paid for but never granted.
    const activeSub = await Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] } });
    if (!activeSub) {
      throw Object.assign(new Error('Credit top-ups need an active plan — please subscribe first'), { status: 400 });
    }

    const customerId = await this._ensureCustomer(user, userId);

    const basePrice = amountDollars;

    // Apply the coupon server-side and charge the discounted amount directly.
    // Credits are granted on the price actually paid — same math as
    // /validate-credit-coupon quotes. Coupon is marked used only on payment
    // success (checkout.session.completed).
    let finalPrice = basePrice;
    let appliedCouponCode = '';
    if (couponCode) {
      const { coupon } = await validateCoupon({ code: couponCode, userId, forTopUp: true });
      finalPrice = computeDiscount(coupon, basePrice).finalPrice;
      appliedCouponCode = coupon.code;
    }
    if (finalPrice <= 0) {
      throw Object.assign(new Error('Discounted amount must be greater than zero'), { status: 400 });
    }

    const credits = Math.floor(finalPrice * CREDITS_PER_DOLLAR);

    const sessionParams = {
      customer: customerId,
      payment_method_types: ['card'],
      mode: 'payment',
      currency: 'gbp',
      adaptive_pricing: { enabled: false },
      line_items: [{
        price_data: {
          currency: 'gbp',
          unit_amount: Math.round(finalPrice * 100),
          product_data: {
            name: `${credits.toLocaleString()} Augnovo Credits${appliedCouponCode ? ` (coupon ${appliedCouponCode})` : ''}`,
          },
        },
        quantity: 1,
      }],
      success_url: `${DASHBOARD_URL || 'https://app.augnovo.com'}/billing?credits=success`,
      cancel_url:  `${DASHBOARD_URL || 'https://app.augnovo.com'}/billing`,
      invoice_creation: { enabled: true },
      metadata: { userId: userId.toString(), type: 'credit_topup', credits: String(credits), couponCode: appliedCouponCode },
    };

    const session = await stripe.checkout.sessions.create(sessionParams);
    return { url: session.url };
  }

  async _onCheckoutCompleted(session) {
    if (session.mode === 'setup' && session.setup_intent) {
      // Card added via _cardSetupUrl: make it the default for the customer
      // and for every live subscription, so renewals and add-ons can charge.
      try {
        const si = await stripe.setupIntents.retrieve(session.setup_intent);
        const pm = si?.payment_method;
        if (pm && session.customer) {
          await stripe.customers.update(session.customer, { invoice_settings: { default_payment_method: pm } });
          const subs = await stripe.subscriptions.list({ customer: session.customer, status: 'all', limit: 20 });
          for (const s of subs.data) {
            if (['active', 'trialing', 'past_due', 'unpaid'].includes(s.status)) {
              await stripe.subscriptions.update(s.id, { default_payment_method: pm });
            }
          }
          console.log(`[billing] card ${pm} set as default for customer ${session.customer}`);
        }
      } catch (err) {
        console.error('[billing] card setup completion failed:', err.message);
      }
      return;
    }
    if (session.metadata?.type !== 'credit_topup') return;
    const { userId, credits, couponCode } = session.metadata;
    if (!userId || !credits) return;

    const creditsToAdd = parseInt(credits, 10);

    // Idempotency: Stripe redelivers this event on any non-2xx/timeout, and
    // two replicas can process the same redelivery concurrently. The Payment
    // row's unique dedupeKey makes the DB the duplicate arbiter, and the
    // creditsGranted claim guarantees exactly one delivery applies the $inc —
    // including the crash case where a previous delivery wrote the row but
    // died before granting.
    const dedupeKey = `stripe:topup:${session.id}`;

    // Legacy guard: top-ups processed before dedupeKey existed wrote rows
    // keyed only by paymentIntentId/invoiceId. Those rows don't participate
    // in the unique index, so a post-deploy redelivery of an old event would
    // otherwise re-grant the credits.
    const legacyFilter = session.payment_intent
      ? { 'stripe.paymentIntentId': session.payment_intent }
      : session.invoice ? { 'stripe.invoiceId': session.invoice } : null;
    if (legacyFilter) {
      const legacy = await Payment.findOne({ ...legacyFilter, dedupeKey: { $exists: false } }).select('_id').lean();
      if (legacy) return;
    }

    let invoiceUrl = null;
    if (session.invoice) {
      try {
        const inv = await stripe.invoices.retrieve(session.invoice);
        invoiceUrl = inv.invoice_pdf || inv.hosted_invoice_url || null;
      } catch {}
    }

    let topupCouponId = null;
    if (couponCode) {
      const { Coupon } = require('@augnovo/db');
      topupCouponId = (await Coupon.findOne({ code: couponCode.toUpperCase().trim() }).select('_id').lean())?._id || null;
    }
    let payment = await createPaymentOnce({
      user: userId,
      amount: session.amount_total,
      amountUsd: session.amount_total / 100,
      currency: session.currency,
      status: 'succeeded',
      stripe: { paymentIntentId: session.payment_intent, invoiceId: session.invoice || null },
      invoiceUrl,
      description: `Credit top-up — ${creditsToAdd.toLocaleString()} credits`,
      dedupeKey,
      creditsGranted: false,
      coupon: topupCouponId,
    });
    if (!payment) {
      payment = await Payment.findOne({ dedupeKey }).select('_id').lean();
      if (!payment) return;
    }
    // Claim-before-grant means at-most-once: a hard crash in the milliseconds
    // between the claim and the $inc loses the grant (redelivery sees
    // "granted" and skips). That window is accepted — the alternative
    // (grant-before-claim) double-credits under concurrent redelivery, which
    // is worse. Thrown errors ARE recoverable: the claim is reverted below so
    // the provider's retry re-attempts the grant.
    if (!(await claimCreditsGrant(payment._id))) return; // credits already granted

    let granted;
    try {
      granted = await Subscription.findOneAndUpdate(
        { user: userId, status: { $in: ['active', 'past_due', 'trialing'] } },
        { $inc: { bonusCredits: creditsToAdd } },
      );
      if (!granted) {
        // Payment settled but no live subscription (cancelled between checkout
        // and webhook). Attach to the most recent sub so the credits are never
        // silently lost, and flag loudly for reconciliation.
        granted = await Subscription.findOneAndUpdate(
          { user: userId },
          { $inc: { bonusCredits: creditsToAdd } },
          { sort: { createdAt: -1 } },
        );
        console.error(`[billing] credit top-up for user ${userId} had no active subscription — ${granted ? 'attached to most recent sub ' + granted._id : 'NO SUBSCRIPTION FOUND, credits unallocated'}`);
      }
    } catch (err) {
      // Release the claim so the webhook retry can grant — then let the
      // handler fail (non-2xx → provider redelivers).
      await Payment.updateOne({ _id: payment._id }, { $set: { creditsGranted: false } }).catch(() => {});
      throw err;
    }
    invalidateEntitlements(userId);

    // Mark coupon as used only now that payment succeeded (idempotent per user)
    if (couponCode) {
      const { Coupon } = require('@augnovo/db');
      const coupon = await Coupon.findOne({ code: couponCode.toUpperCase().trim() }).select('_id').lean();
      if (coupon) await consumeCoupon(coupon._id, userId);
    }

    this._sendCreditTopupEmail(userId, creditsToAdd).catch(() => {});
  }

  async _sendCreditTopupEmail(userId, credits) {
    const user = await User.findById(userId).select('email name').lean();
    if (!user?.email) return;
    const portalUrl = DASHBOARD_URL ? `${DASHBOARD_URL}/billing` : 'https://app.augnovo.com/billing';
    await sendBrandedEmail({
      to: user.email,
      subject: `${credits.toLocaleString()} credits added to your Augnovo account`,
      preheader: `${credits.toLocaleString()} credits have been added to your account.`,
      heading: 'Credits added successfully',
      intro: `Hi ${escapeHtml(user.name || 'there')}, <strong>${credits.toLocaleString()} credits</strong> have been added to your account and are available immediately.`,
      cta: { label: 'View your billing', url: portalUrl },
      footerNote: 'You received this email about billing on your Augnovo account.',
    });
  }

  // ── Credit usage alerts (50%, 90%, 100%) ──────────────────────────────────────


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

    await sendBrandedEmail({
      to: user.email,
      subject,
      preheader: subject,
      heading: headline,
      intro: `Hi ${escapeHtml(user.name || 'there')},`,
      bodyHtml: `
        <p style="margin:0 0 16px;">${body}</p>
        <p style="margin:0;color:#7c79a0;font-size:13px;">Or <a href="${portalUrl}" style="color:#5752D9;">upgrade your plan</a> for a higher monthly allowance.</p>`,
      cta: { label: isExhausted ? 'Buy credits to resume' : 'Buy more credits', url: `${portalUrl}?buy=credits` },
      footerNote: 'You received this email about credit usage on your Augnovo account.',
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
    // Legacy rows (written before dedupeKey existed) don't participate in the
    // unique index — treat them as already-recorded.
    const legacy = await Payment.findOne({ 'stripe.invoiceId': invoice.id, dedupeKey: { $exists: false } }).select('_id').lean();
    if (legacy) return;
    const plan = await Plan.findById(sub.plan);
    const paymentIntentId = pi?.id || invoice.payment_intent;
    // Same key convention as _onPaymentSucceeded, so the confirm() path and
    // the racing invoice.payment_succeeded webhook dedupe against each other.
    await createPaymentOnce({
      user: sub.user, subscription: sub._id,
      amount: pi?.amount || invoice.amount_paid || 0,
      amountUsd: plan?.price || 0,
      currency: pi?.currency || invoice.currency || 'gbp',
      status: 'succeeded',
      stripe: { paymentIntentId, invoiceId: invoice.id },
      invoiceUrl: invoice.hosted_invoice_url || invoice.invoice_pdf || null,
      periodStart: subPeriods(stripeSub).start,
      periodEnd: subPeriods(stripeSub).end,
      description: `${plan?.name || 'Plan'} — ${sub.interval || 'monthly'} (first payment)`,
      dedupeKey: paymentIntentId ? `stripe:pi:${paymentIntentId}` : `stripe:inv:${invoice.id}:succeeded`,
    });
  }
}

module.exports = new StripeProvider();
