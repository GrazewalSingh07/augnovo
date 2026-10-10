/**
 * The add-on catalog and the Stripe objects behind it — shared by the seed
 * script (apps/backend/src/seeds/addons.js) and the internal dashboard's
 * Add-ons section, so "seed the defaults" there and the CLI do the same thing.
 *
 * Add-ons are extra items on the customer's plan subscription. Stripe needs
 * every item on a subscription to share one interval and currency, so each
 * add-on has a monthly AND a yearly (12× monthly, no discount) GBP price.
 * Prices carry metadata.addon = key: that is how the billing provider tells
 * an add-on item apart from the plan item on the same subscription.
 */

const DEFAULT_ADDONS = [
  {
    key: 'connectors',
    name: 'Google Sheets connector',
    description: 'Connect live spreadsheets to any bot on your account — prices, stock, trackers, schedules, always current.',
    scope: 'account',
    price: 20,
    featureKey: 'connectors',
    sortOrder: 1,
  },
  {
    key: 'docsConnector',
    name: 'Google Docs connector',
    description: 'Connect Google Docs to any bot on your account — policies, handbooks, guides — re-indexed automatically when the doc changes.',
    scope: 'account',
    price: 20,
    featureKey: 'docsConnector',
    sortOrder: 2,
  },
  {
    key: 'customDomain',
    name: 'Custom domain',
    description: 'Serve a project\'s client portal on your own domain with SSL. Billed per project.',
    scope: 'project',
    price: 20,
    featureKey: 'customDomain',
    sortOrder: 3,
  },
  // ── Test clones ───────────────────────────────────────────────────────────
  // Same featureKey as the real add-on, so entitlements behave identically,
  // but £1 and only offered to accounts on a test plan (see isTestPlan in the
  // Stripe provider). Lets a full purchase be exercised for pennies.
  {
    key: 'test-connectors',
    name: 'Google Sheets connector (Test)',
    description: 'TEST — identical to the Google Sheets connector, billed at £1/month. Only available on test plans.',
    scope: 'account',
    price: 1,
    featureKey: 'connectors',
    isTest: true,
    sortOrder: 90,
  },
  {
    key: 'test-docsConnector',
    name: 'Google Docs connector (Test)',
    description: 'TEST — identical to the Google Docs connector, billed at £1/month. Only available on test plans.',
    scope: 'account',
    price: 1,
    featureKey: 'docsConnector',
    isTest: true,
    sortOrder: 92,
  },
  {
    key: 'test-customDomain',
    name: 'Custom domain (Test)',
    description: 'TEST — identical to the Custom domain add-on, billed at £1/project/month. Only available on test plans.',
    scope: 'project',
    price: 1,
    featureKey: 'customDomain',
    isTest: true,
    sortOrder: 91,
  },
];

// The £1 clone of a real add-on: same scope and featureKey, test key/name.
const testCloneOf = (addon) => ({
  key: `test-${addon.key}`,
  name: `${addon.name} (Test)`,
  description: `TEST — identical to ${addon.name}, billed at £1${addon.scope === 'project' ? '/project' : ''}/month. Only available on test plans.`,
  scope: addon.scope,
  price: 1,
  featureKey: addon.featureKey,
  isTest: true,
  sortOrder: 90 + (addon.sortOrder || 0),
});

// Creates whatever Stripe objects the add-on is missing (product, monthly
// price, yearly price) and returns the full stripe id block. Existing ids are
// kept; pass `forceNewPrices` after a price change to mint new prices (the
// caller archives the old ones).
const ensureStripeForAddon = async (stripe, addon, { forceNewPrices = false, log = () => {} } = {}) => {
  if (!stripe) return addon.stripe || {};
  let productId = addon.stripe?.productId;
  if (!productId) {
    const product = await stripe.products.create({
      name: `Add-on: ${addon.name}`,
      description: addon.description || undefined,
      metadata: { addon: addon.key, scope: addon.scope },
    });
    productId = product.id;
    log(`  ✓ Stripe product created: ${productId}`);
  } else {
    log(`  ↷ Stripe product exists: ${productId}`);
  }
  const ids = { productId, monthlyPriceId: addon.stripe?.monthlyPriceId || null, yearlyPriceId: addon.stripe?.yearlyPriceId || null };

  if (forceNewPrices || !ids.monthlyPriceId) {
    const price = await stripe.prices.create({
      product: productId,
      unit_amount: Math.round(addon.price * 100),
      currency: 'gbp',
      recurring: { interval: 'month' },
      nickname: `${addon.name} Monthly`,
      metadata: { addon: addon.key, scope: addon.scope, interval: 'monthly' },
    });
    ids.monthlyPriceId = price.id;
    log(`  ✓ Stripe monthly price: ${price.id}`);
  }
  if (forceNewPrices || !ids.yearlyPriceId) {
    const price = await stripe.prices.create({
      product: productId,
      unit_amount: Math.round(addon.price * 12 * 100),
      currency: 'gbp',
      recurring: { interval: 'year' },
      nickname: `${addon.name} Yearly`,
      metadata: { addon: addon.key, scope: addon.scope, interval: 'yearly' },
    });
    ids.yearlyPriceId = price.id;
    log(`  ✓ Stripe yearly price: ${price.id}`);
  }
  return ids;
};

// Upsert one catalog entry (by key) and make sure Stripe has its objects.
// Returns the saved document. Used by the seed and by "Seed defaults".
const upsertAddon = async (Addon, stripe, data, { log = () => {}, createOnly = false } = {}) => {
  const existing = await Addon.findOne({ key: data.key });
  let doc;
  if (existing) {
    // Seeds pass createOnly: an add-on already in the catalog is the admin's,
    // and its price is tied to live Stripe prices. Only the internal
    // dashboard's explicit "Seed defaults" overwrites.
    if (createOnly) {
      log(`  Skipped (already exists — edit it in the internal dashboard): ${data.name}`);
      return existing;
    }
    const { stripe: _ignored, ...rest } = data;
    Object.assign(existing, rest); // keeps existing stripe ids
    doc = await existing.save();
    log(`  Updated: ${data.name}`);
  } else {
    doc = await Addon.create(data);
    log(`  Created: ${data.name}`);
  }
  const ids = await ensureStripeForAddon(stripe, doc.toObject(), { log });
  if (ids.productId) {
    doc.stripe = ids;
    await doc.save();
  }
  return doc;
};

module.exports = { DEFAULT_ADDONS, testCloneOf, ensureStripeForAddon, upsertAddon };
