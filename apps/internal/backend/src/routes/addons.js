const express = require('express');
const Stripe = require('stripe');
const { Addon, Subscription } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { STRIPE_SECRET_KEY } = require('../config');
const V = require('../../../../backend/src/utils/validate');
const { DEFAULT_ADDONS, testCloneOf, ensureStripeForAddon, upsertAddon } = require('../../../../backend/src/seeds/addonCatalog');

const router = express.Router();
router.use(protect);

const getStripe = () => {
  if (!STRIPE_SECRET_KEY) throw Object.assign(new Error('Stripe not configured'), { status: 500 });
  return new Stripe(STRIPE_SECRET_KEY);
};

const FEATURE_KEYS = ['connectors', 'docsConnector', 'customDomain'];

// Only these fields are writable from the admin UI; scope/featureKey/key are
// fixed once the add-on exists because live subscriptions reference them.
const pickFields = (body, { creating }) => {
  const out = {};
  if (creating) {
    out.key = V.str(body.key, 'Key', { max: 40, required: true, pattern: /^[a-zA-Z0-9-]+$/, patternMessage: 'Key may contain letters, digits and dashes only' });
    out.scope = V.oneOf(body.scope, 'Scope', ['account', 'project'], { required: true });
    out.featureKey = V.oneOf(body.featureKey, 'Feature', FEATURE_KEYS, { required: true });
    out.isTest = !!body.isTest || out.key.startsWith('test-');
  }
  if (body.name !== undefined) out.name = V.str(body.name, 'Name', { max: 80, required: true });
  if (body.description !== undefined) out.description = V.str(body.description, 'Description', { max: 300, multiline: true }) || '';
  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price <= 0) throw V.bad('Price must be above 0');
    out.price = Math.round(price * 100) / 100;
  }
  if (body.sortOrder !== undefined) out.sortOrder = V.int(body.sortOrder, 'Sort order', { min: 0, max: 9999 }) ?? 0;
  if (body.isActive !== undefined) out.isActive = !!body.isActive;
  if (body.freeForAll !== undefined) out.freeForAll = !!body.freeForAll;
  return out;
};

// List with how many live subscriptions hold each one
router.get('/', async (_req, res) => {
  const addons = await Addon.find().sort({ sortOrder: 1 }).lean();
  const counts = await Subscription.aggregate([
    { $match: { status: { $in: ['active', 'trialing', 'past_due'] } } },
    { $unwind: '$addons' },
    { $match: { 'addons.status': { $in: ['active', 'cancelling'] } } },
    { $group: { _id: '$addons.key', count: { $sum: 1 } } },
  ]);
  const countMap = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  res.json(addons.map((a) => ({ ...a, subscribers: countMap[a.key] || 0 })));
});

// Create — also creates the Stripe product + monthly/yearly prices
router.post('/', async (req, res) => {
  let data;
  try { data = pickFields(req.body, { creating: true }); } catch (e) { return res.status(e.status || 400).json({ message: e.message }); }
  if (data.price == null || !data.name) return res.status(400).json({ message: 'Name and price are required' });
  if (await Addon.exists({ key: data.key })) return res.status(409).json({ message: `An add-on with key "${data.key}" already exists` });
  const doc = await upsertAddon(Addon, getStripe(), data);
  res.status(201).json(doc);
});

// Seed the four defaults (two real at £20, two £1 test clones). Idempotent:
// existing entries are updated by key and keep their Stripe ids.
router.post('/seed-defaults', async (_req, res) => {
  const stripe = getStripe();
  const results = [];
  for (const data of DEFAULT_ADDONS) {
    const doc = await upsertAddon(Addon, stripe, data);
    results.push({ key: doc.key, price: doc.price, isTest: !!doc.isTest });
  }
  res.json({ message: `${results.length} add-on(s) seeded`, addons: results });
});

// Master switch: every real add-on free for every account (or back to paid).
// Takes effect within a minute (entitlements are cached 30 s per account).
router.post('/free-for-all', async (req, res) => {
  const on = !!req.body?.on;
  const r = await Addon.updateMany({ isTest: { $ne: true } }, { $set: { freeForAll: on } });
  res.json({ on, updated: r.modifiedCount, message: on ? 'All add-ons are now free for every account.' : 'Add-ons are paid again. Existing holders keep what they have.' });
});

// One click: the £1 test clone of a real add-on
router.post('/:id/duplicate-test', async (req, res) => {
  const source = await Addon.findById(req.params.id).lean();
  if (!source) return res.status(404).json({ message: 'Add-on not found' });
  if (source.isTest) return res.status(400).json({ message: 'That is already a test add-on' });
  const clone = testCloneOf(source);
  if (await Addon.exists({ key: clone.key })) return res.status(409).json({ message: `Test clone "${clone.key}" already exists` });
  const doc = await upsertAddon(Addon, getStripe(), clone);
  res.status(201).json(doc);
});

// Update — a price change mints new Stripe prices and archives the old ones.
// Subscriptions already holding the add-on keep paying the price they signed
// up at (their subscription item points at the old price); new purchases get
// the new one.
router.put('/:id', async (req, res) => {
  const existing = await Addon.findById(req.params.id);
  if (!existing) return res.status(404).json({ message: 'Add-on not found' });
  let data;
  try { data = pickFields(req.body, { creating: false }); } catch (e) { return res.status(e.status || 400).json({ message: e.message }); }
  const stripe = getStripe();

  if (existing.stripe?.productId && ((data.name && data.name !== existing.name) || (data.description !== undefined && data.description !== existing.description))) {
    await stripe.products.update(existing.stripe.productId, {
      name: `Add-on: ${data.name || existing.name}`,
      description: (data.description ?? existing.description) || undefined,
    }).catch((e) => console.warn('[addons] product update failed:', e.message));
  }

  if (data.price != null && data.price !== existing.price) {
    const merged = { ...existing.toObject(), ...data };
    const ids = await ensureStripeForAddon(stripe, merged, { forceNewPrices: true });
    for (const old of [existing.stripe?.monthlyPriceId, existing.stripe?.yearlyPriceId]) {
      if (old) await stripe.prices.update(old, { active: false }).catch((e) => console.warn('[addons] could not archive old price:', e.message));
    }
    data.stripe = ids;
  }

  Object.assign(existing, data);
  await existing.save();
  res.json(existing);
});

// First DELETE deactivates (hidden from customers, Stripe product archived);
// a second DELETE on an inactive add-on nobody holds removes it for good.
router.delete('/:id', async (req, res) => {
  const addon = await Addon.findById(req.params.id);
  if (!addon) return res.status(404).json({ message: 'Add-on not found' });
  const holders = await Subscription.countDocuments({ status: { $in: ['active', 'trialing', 'past_due'] }, 'addons.key': addon.key, 'addons.status': { $in: ['active', 'cancelling'] } });

  if (addon.isActive) {
    if (addon.stripe?.productId) {
      await getStripe().products.update(addon.stripe.productId, { active: false }).catch((e) => console.warn('[addons] product archive failed:', e.message));
    }
    addon.isActive = false;
    await addon.save();
    return res.json({ message: holders ? `Add-on deactivated. ${holders} subscription(s) still hold it and keep it until they cancel.` : 'Add-on deactivated. Delete again to remove permanently.' });
  }
  if (holders) return res.status(400).json({ message: `${holders} subscription(s) still hold this add-on — it cannot be removed yet` });
  await addon.deleteOne();
  res.json({ message: 'Add-on permanently deleted' });
});

module.exports = router;
