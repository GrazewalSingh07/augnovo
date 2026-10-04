const { Coupon, Plan } = require('@augnovo/db');

// Single source of truth for coupon eligibility. Every path that accepts a
// coupon (checkout, upgrade, credit top-up) must pass through here — routes
// must never trust a couponId from the client without re-validating.
//
// Accepts either a code or a couponId. Returns { coupon } on success, or
// throws an Error with .status = 400/404 and a user-facing message.
async function validateCoupon({ code = null, couponId = null, userId, planId = null, forTopUp = false, forAddon = null }) {
  let coupon = null;
  if (couponId) {
    coupon = await Coupon.findById(couponId);
  } else if (code) {
    coupon = await Coupon.findOne({ code: code.toUpperCase().trim() });
  }

  if (!coupon || !coupon.isActive) {
    throw Object.assign(new Error('Invalid or expired coupon code'), { status: 404 });
  }
  if (coupon.expiresAt && coupon.expiresAt < new Date()) {
    throw Object.assign(new Error('This coupon has expired'), { status: 400 });
  }
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    throw Object.assign(new Error('This coupon has reached its usage limit'), { status: 400 });
  }
  if (userId && coupon.usedBy.some((id) => id.toString() === userId.toString())) {
    // A use is reserved at checkout; only a checkout that actually produced a
    // subscription counts as "used" — an abandoned one may be retried.
    const { Subscription, Payment } = require('@augnovo/db');
    const paid = await Subscription.exists({ user: userId, couponUsed: coupon._id })
      || await Subscription.exists({ user: userId, 'addons.coupon': coupon._id })
      || await Payment.exists({ user: userId, coupon: coupon._id, status: 'succeeded' });
    if (paid) throw Object.assign(new Error('You have already used this coupon'), { status: 400 });
  }
  // The coupon's kind must match what is being bought. Legacy coupons
  // (no kind) are plan coupons.
  const kind = coupon.kind || 'plan';
  const wanted = forTopUp ? 'topup' : forAddon ? 'addon' : 'plan';
  const label = { plan: 'plans', addon: 'add-ons', topup: 'credit top-ups' };
  if (kind !== wanted) {
    throw Object.assign(new Error(`This coupon is for ${label[kind]}, not ${label[wanted]}`), { status: 400 });
  }
  // On an add-on, a scoped coupon must name that add-on's key.
  if (forAddon && coupon.appliesTo.length > 0 && !coupon.appliesTo.includes(forAddon)) {
    throw Object.assign(new Error('This coupon does not apply to this add-on'), { status: 400 });
  }

  if (planId && coupon.appliesTo.length > 0) {
    const plan = await Plan.findById(planId).select('slug').lean();
    if (!plan) throw Object.assign(new Error('Plan not found'), { status: 404 });
    if (!coupon.appliesTo.includes(plan.slug)) {
      throw Object.assign(new Error(`This coupon only applies to: ${coupon.appliesTo.join(', ')}`), { status: 400 });
    }
  }

  return { coupon };
}

// Discount math shared by validate endpoints and checkout paths.
function computeDiscount(coupon, basePrice) {
  const discountAmount = coupon.type === 'percentage'
    ? Math.round(basePrice * coupon.value / 100 * 100) / 100
    : Math.min(coupon.value, basePrice);
  const finalPrice = Math.max(0, Math.round((basePrice - discountAmount) * 100) / 100);
  return { discountAmount, finalPrice };
}

// Mark a coupon as consumed by a user — idempotent per user (webhook retries
// and confirm/webhook races can't double-count) and capped at maxUses so
// concurrent redemptions can't exceed the limit.
async function consumeCoupon(couponId, userId) {
  if (!couponId || !userId) return null;
  return Coupon.findOneAndUpdate(
    {
      _id: couponId,
      usedBy: { $ne: userId },
      $or: [{ maxUses: null }, { $expr: { $lt: ['$usedCount', '$maxUses'] } }],
    },
    { $inc: { usedCount: 1 }, $addToSet: { usedBy: userId } },
    { new: true },
  );
}

// Reserve a use at checkout time (atomic, capped) so N concurrent checkouts
// on a "max 1 use" code can't all reach Stripe with the discount attached.
// consumeCoupon at payment time is then a no-op for this user. Release
// gives the use back when the checkout never completes.
async function reserveCoupon(couponId, userId) {
  const claimed = await consumeCoupon(couponId, userId);
  if (claimed) return claimed;
  // Already reserved by this same user (a retried checkout) — still theirs.
  return Coupon.findOne({ _id: couponId, usedBy: userId });
}

async function releaseCoupon(couponId, userId) {
  if (!couponId || !userId) return null;
  return Coupon.findOneAndUpdate(
    { _id: couponId, usedBy: userId },
    { $inc: { usedCount: -1 }, $pull: { usedBy: userId } },
    { new: true },
  );
}

module.exports = { validateCoupon, computeDiscount, consumeCoupon, reserveCoupon, releaseCoupon };
