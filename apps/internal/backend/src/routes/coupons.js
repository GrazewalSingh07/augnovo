const express = require('express');
const V = require('../../../../backend/src/utils/validate');
const Stripe = require('stripe');
const { Coupon } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

// Stripe is optional — if not configured, coupons work as DB-only
const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

async function syncToStripe(coupon) {
  if (!stripe) return null;
  try {
    const params = {
      id:       coupon.code,
      name:     coupon.description || coupon.code,
      duration: coupon.duration || 'once',
    };
    if (coupon.duration === 'repeating') params.duration_in_months = coupon.durationInMonths;
    if (coupon.type === 'percentage') {
      params.percent_off = coupon.value;
    } else {
      // Stripe uses smallest currency unit (pence)
      params.amount_off = Math.round(coupon.value * 100);
      params.currency = 'gbp';
    }
    if (coupon.expiresAt) params.redeem_by = Math.floor(new Date(coupon.expiresAt).getTime() / 1000);
    if (coupon.maxUses) params.max_redemptions = coupon.maxUses;

    const sc = await stripe.coupons.create(params);
    return sc.id;
  } catch (e) {
    console.error('[stripe-coupon] sync failed:', e.message);
    return null;
  }
}

router.get('/', async (_req, res) => {
  const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();
  res.json(coupons);
});

router.post('/', async (req, res) => {
  const { code, description, type, value, maxUses, appliesTo, isActive, expiresAt, duration, durationInMonths, kind } = req.body;
  if (!code || !type || value === undefined) return res.status(400).json({ message: 'code, type, and value are required' });
  try { couponFields({ code, description, type, value, maxUses, duration, durationInMonths, appliesTo, kind }); } catch (e) { return res.status(400).json({ message: e.message }); }
  if (type === 'percentage' && (value <= 0 || value > 100)) return res.status(400).json({ message: 'Percentage must be 1–100' });
  if (type === 'fixed' && value <= 0) return res.status(400).json({ message: 'Fixed value must be > 0' });

  const coupon = await Coupon.create({
    code: code.toUpperCase().trim(),
    description, type, value,
    maxUses: maxUses || null,
    kind: kind || 'plan',
    appliesTo: appliesTo || [],
    isActive: isActive !== false,
    expiresAt: expiresAt || null,
    duration: duration || 'once',
    durationInMonths: durationInMonths || null,
  });

  // Sync to Stripe in background — don't fail the request if Stripe is down
  const stripeCouponId = await syncToStripe(coupon);
  if (stripeCouponId) {
    coupon.stripeCouponId = stripeCouponId;
    await coupon.save();
  }

  res.status(201).json(coupon);
});

// Only these keys may be edited — never stripeCouponId, usedBy, usedCount.
const couponFields = (b) => {
  const out = {};
  if (b.code !== undefined) out.code = V.str(b.code, 'Code', { max: 30, required: true, pattern: /^[A-Z0-9]+$/i, patternMessage: 'Code may only contain letters and numbers' }).toUpperCase();
  if (b.description !== undefined) out.description = V.str(b.description, 'Description', { max: 200 });
  if (b.type !== undefined) out.type = V.oneOf(b.type, 'Type', ['percentage', 'fixed']);
  if (b.value !== undefined) out.value = Number(b.value);
  if (b.maxUses !== undefined) out.maxUses = b.maxUses === null ? null : V.int(b.maxUses, 'Max uses', { min: 1, max: 1_000_000 });
  if (b.duration !== undefined) out.duration = V.oneOf(b.duration, 'Duration', ['once', 'repeating', 'forever']);
  if (b.durationInMonths !== undefined) out.durationInMonths = b.durationInMonths == null ? null : V.int(b.durationInMonths, 'Duration in months', { min: 1, max: 36 });
  if (b.appliesTo !== undefined) out.appliesTo = V.strArray(b.appliesTo, 'Applies to', { maxItems: 10, maxLen: 40 });
  if (b.kind !== undefined) out.kind = V.oneOf(b.kind, 'Kind', ['plan', 'addon', 'topup']);
  if (b.expiresAt !== undefined) out.expiresAt = b.expiresAt ? new Date(b.expiresAt) : null;
  if (b.isActive !== undefined) out.isActive = !!b.isActive;
  if (out.type === 'percentage' && (out.value <= 0 || out.value > 100)) throw V.bad('Percentage must be 1–100');
  if (out.type === 'fixed' && out.value <= 0) throw V.bad('Fixed value must be > 0');
  return out;
};

router.put('/:id', async (req, res) => {
  let data;
  try { data = couponFields(req.body); } catch (e) { return res.status(e.status || 400).json({ message: e.message }); }
  const coupon = await Coupon.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!coupon) return res.status(404).json({ message: 'Coupon not found' });
  res.json(coupon);
});

router.delete('/:id', async (req, res) => {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) return res.status(404).json({ message: 'Coupon not found' });
  if (coupon.isActive) {
    coupon.isActive = false;
    await coupon.save();
    // Deactivate in Stripe too
    if (stripe && coupon.stripeCouponId) {
      stripe.coupons.del(coupon.stripeCouponId).catch(() => {});
    }
    return res.json({ message: 'Coupon deactivated. Delete again to remove permanently.' });
  }
  await coupon.deleteOne();
  res.json({ message: 'Coupon permanently deleted' });
});

module.exports = router;
