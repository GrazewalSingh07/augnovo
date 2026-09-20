const express = require('express');
const Stripe = require('stripe');
const { Plan } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { STRIPE_SECRET_KEY } = require('../config');

const router = express.Router();
router.use(protect);

const getStripe = () => {
  if (!STRIPE_SECRET_KEY) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
  return new Stripe(STRIPE_SECRET_KEY);
};

// Only these fields may be written from the admin UI — everything else
// (stripe ids, timestamps) is managed by the server.
const pickPlanFields = (body) => {
  const out = {};
  for (const key of ['name', 'slug', 'price', 'interval', 'sortOrder', 'tokenRate', 'overageCapGBP', 'isActive', 'isFree', 'isEnterprise', 'limits', 'features']) {
    if (body[key] !== undefined) out[key] = body[key];
  }
  // The form edits credits; tokensPerMonth (used by enterprise overage
  // billing) is derived from it: 1 credit = 600 tokens (see utils/credits.js).
  if (out.limits && out.limits.creditsPerMonth != null && out.limits.tokensPerMonth == null) {
    out.limits.tokensPerMonth = Number(out.limits.creditsPerMonth) * 600;
  }
  return out;
};

// All prices are created in GBP — the currency the product sells in
// (seeds, top-ups and the dashboard all render £).
const createStripePrices = async (stripe, productId, price) => {
  const monthlyPrice = await stripe.prices.create({
    product: productId,
    unit_amount: Math.round(price * 100),
    currency: 'gbp',
    recurring: { interval: 'month' },
  });
  const yearlyPrice = await stripe.prices.create({
    product: productId,
    unit_amount: Math.round(price * 12 * 0.8 * 100),
    currency: 'gbp',
    recurring: { interval: 'year' },
  });
  return { monthlyPrice, yearlyPrice };
};

// List all plans
router.get('/', async (_req, res) => {
  const plans = await Plan.find().sort({ sortOrder: 1 }).lean();
  res.json(plans);
});

// Create plan — also creates Stripe product + prices
router.post('/', async (req, res) => {
  const data = pickPlanFields(req.body);
  const stripe = getStripe();

  // Create Stripe product + prices for paid plans (enterprise included —
  // its price is the monthly platform fee)
  let productId = null;
  if (!data.isFree && data.price > 0) {
    const product = await stripe.products.create({
      name: data.name,
      metadata: { slug: data.slug },
    });
    productId = product.id;

    const { monthlyPrice, yearlyPrice } = await createStripePrices(stripe, product.id, data.price);

    data.stripe = {
      productId: product.id,
      monthlyPriceId: monthlyPrice.id,
      yearlyPriceId: yearlyPrice.id,
    };
  }

  let plan;
  try {
    plan = await Plan.create(data);
  } catch (err) {
    // Don't leave orphaned Stripe objects behind if Mongo rejects the plan
    if (productId) {
      await stripe.products.update(productId, { active: false }).catch(() => {});
    }
    throw err;
  }
  res.status(201).json(plan);
});

// Update plan — updates Stripe product name if changed
router.put('/:id', async (req, res) => {
  const existing = await Plan.findById(req.params.id);
  if (!existing) return res.status(404).json({ message: 'Plan not found' });

  const data = pickPlanFields(req.body);
  const stripe = getStripe();

  // If name changed and has Stripe product, update it
  if (data.name && data.name !== existing.name && existing.stripe?.productId) {
    await stripe.products.update(existing.stripe.productId, { name: data.name });
  }

  // If price changed and has Stripe product, create new prices.
  // (`!= null` — a price change TO 0 must not silently skip the sync.)
  // Stripe forbids archiving a price that's still the product's default_price,
  // so the sequence is: create new → set product default to new → then archive old.
  if (data.price != null && data.price !== existing.price && existing.stripe?.productId && !existing.isFree) {
    if (!(data.price > 0)) {
      return res.status(400).json({ message: 'Paid plans need a price above 0 — use the Free flag instead' });
    }
    const { monthlyPrice, yearlyPrice } = await createStripePrices(stripe, existing.stripe.productId, data.price);

    // Switch product's default price to the new monthly price so we can
    // archive the old ones without the "default_price" conflict.
    await stripe.products.update(existing.stripe.productId, {
      default_price: monthlyPrice.id,
    });

    // Now archive old prices — Stripe will allow it since they're no longer default.
    if (existing.stripe.monthlyPriceId) {
      await stripe.prices.update(existing.stripe.monthlyPriceId, { active: false }).catch((e) => {
        console.warn('[plans] Could not archive old monthly price:', e.message);
      });
    }
    if (existing.stripe.yearlyPriceId) {
      await stripe.prices.update(existing.stripe.yearlyPriceId, { active: false }).catch((e) => {
        console.warn('[plans] Could not archive old yearly price:', e.message);
      });
    }

    data.stripe = {
      ...existing.stripe.toObject ? existing.stripe.toObject() : existing.stripe,
      monthlyPriceId: monthlyPrice.id,
      yearlyPriceId: yearlyPrice.id,
    };
  }

  const plan = await Plan.findByIdAndUpdate(req.params.id, data, { new: true });
  res.json(plan);
});

// First DELETE deactivates (hides from customers, archives Stripe product).
// Second DELETE on an already-inactive plan hard-deletes from Mongo — Stripe
// products stay archived either way since Stripe won't let you delete a
// product that ever had a subscription.
router.delete('/:id', async (req, res) => {
  const plan = await Plan.findById(req.params.id);
  if (!plan) return res.status(404).json({ message: 'Plan not found' });

  if (plan.isActive) {
    if (plan.stripe?.productId) {
      const stripe = getStripe();
      await stripe.products.update(plan.stripe.productId, { active: false });
    }
    plan.isActive = false;
    await plan.save();
    return res.json({ message: 'Plan deactivated. Delete again to remove permanently.' });
  }

  await plan.deleteOne();
  res.json({ message: 'Plan permanently deleted' });
});

module.exports = router;
