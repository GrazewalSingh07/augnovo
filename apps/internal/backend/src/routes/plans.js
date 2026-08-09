const express = require('express');
const Stripe = require('stripe');
const { Plan } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { STRIPE_SECRET_KEY } = require('../config');

// Bump this counter every time a plan changes. The MAIN backend's
// entitlementsService reads it on each request and dumps its per-user cache
// when the counter moves — so admin plan edits show up for logged-in users
// within one request instead of requiring logout/login or waiting 30s.
const mongoose = require('mongoose');
async function bumpPlanRevision() {
  try {
    await mongoose.connection.db.collection('_meta').updateOne(
      { _id: 'planRevision' },
      { $inc: { rev: 1 }, $set: { updatedAt: new Date() } },
      { upsert: true }
    );
  } catch (e) {
    console.warn('[plans] failed to bump plan revision:', e.message);
  }
}

const router = express.Router();
router.use(protect);

const getStripe = () => {
  if (!STRIPE_SECRET_KEY) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
  return new Stripe(STRIPE_SECRET_KEY);
};

// List all plans
router.get('/', async (_req, res) => {
  const plans = await Plan.find().sort({ sortOrder: 1 }).lean();
  res.json(plans);
});

// Create plan — also creates Stripe product + prices
router.post('/', async (req, res) => {
  const data = req.body;
  const stripe = getStripe();

  // Create Stripe product + prices for paid plans
  if (!data.isFree && data.price > 0) {
    const product = await stripe.products.create({
      name: data.name,
      metadata: { slug: data.slug },
    });

    const monthlyPrice = await stripe.prices.create({
      product: product.id,
      unit_amount: Math.round(data.price * 100),
      currency: 'usd',
      recurring: { interval: 'month' },
    });

    const yearlyPrice = await stripe.prices.create({
      product: product.id,
      unit_amount: Math.round(data.price * 12 * 0.8 * 100),
      currency: 'usd',
      recurring: { interval: 'year' },
    });

    data.stripe = {
      productId: product.id,
      monthlyPriceId: monthlyPrice.id,
      yearlyPriceId: yearlyPrice.id,
    };
  }

  const plan = await Plan.create(data);
  res.status(201).json(plan);
});

// Update plan — updates Stripe product name if changed
router.put('/:id', async (req, res) => {
  const existing = await Plan.findById(req.params.id);
  if (!existing) return res.status(404).json({ message: 'Plan not found' });

  const data = req.body;
  const stripe = getStripe();

  // If name changed and has Stripe product, update it
  if (data.name && data.name !== existing.name && existing.stripe?.productId) {
    await stripe.products.update(existing.stripe.productId, { name: data.name });
  }

  // If price changed and has Stripe product, create new prices.
  // Stripe forbids archiving a price that's still the product's default_price,
  // so the sequence is: create new → set product default to new → then archive old.
  if (data.price && data.price !== existing.price && existing.stripe?.productId && !existing.isFree) {
    const monthlyPrice = await stripe.prices.create({
      product: existing.stripe.productId,
      unit_amount: Math.round(data.price * 100),
      currency: 'usd',
      recurring: { interval: 'month' },
    });

    const yearlyPrice = await stripe.prices.create({
      product: existing.stripe.productId,
      unit_amount: Math.round(data.price * 12 * 0.8 * 100),
      currency: 'usd',
      recurring: { interval: 'year' },
    });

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
      ...existing.stripe,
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
