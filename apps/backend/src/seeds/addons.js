/**
 * Add-on seed — upserts the add-on catalog and creates Stripe products + prices.
 * Run: node apps/backend/src/seeds/addons.js
 * Re-running is safe (upserts by key, skips existing Stripe price IDs).
 *
 * Add-ons are extra items on the customer's plan subscription. Stripe needs
 * every item on a subscription to share one interval and currency, so each
 * add-on has a monthly AND a yearly (12× monthly, no discount) GBP price.
 * Prices carry metadata.addon = key: that is how the billing provider tells
 * an add-on item apart from the plan item on the same subscription.
 */
require('dotenv').config({ path: require('path').join(__dirname, '../../../../.env') });
const { connectDB: connect, mongoose } = require('@augnovo/db/src/connection');
const { Addon } = require('@augnovo/db');
const Stripe = require('stripe');

const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

const ADDONS = [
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
    key: 'customDomain',
    name: 'Custom domain',
    description: 'Serve a project\'s client portal on your own domain with SSL. Billed per project.',
    scope: 'project',
    price: 20,
    featureKey: 'customDomain',
    sortOrder: 2,
  },
];

async function ensureStripe(addon) {
  if (!stripe) return {};
  let productId = addon.stripe?.productId;
  if (!productId) {
    const product = await stripe.products.create({
      name: `Add-on: ${addon.name}`,
      description: addon.description,
      metadata: { addon: addon.key, scope: addon.scope },
    });
    productId = product.id;
    console.log(`  ✓ Stripe product created: ${productId}`);
  } else {
    console.log(`  ↷ Stripe product exists: ${productId}`);
  }
  const ids = { productId };

  if (!addon.stripe?.monthlyPriceId) {
    const price = await stripe.prices.create({
      product: productId,
      unit_amount: addon.price * 100,
      currency: 'gbp',
      recurring: { interval: 'month' },
      nickname: `${addon.name} Monthly`,
      metadata: { addon: addon.key, scope: addon.scope, interval: 'monthly' },
    });
    ids.monthlyPriceId = price.id;
    console.log(`  ✓ Stripe monthly price: ${price.id}`);
  } else {
    ids.monthlyPriceId = addon.stripe.monthlyPriceId;
    console.log(`  ↷ Stripe monthly price exists: ${ids.monthlyPriceId}`);
  }

  if (!addon.stripe?.yearlyPriceId) {
    const price = await stripe.prices.create({
      product: productId,
      unit_amount: addon.price * 12 * 100,
      currency: 'gbp',
      recurring: { interval: 'year' },
      nickname: `${addon.name} Yearly`,
      metadata: { addon: addon.key, scope: addon.scope, interval: 'yearly' },
    });
    ids.yearlyPriceId = price.id;
    console.log(`  ✓ Stripe yearly price: ${price.id}`);
  } else {
    ids.yearlyPriceId = addon.stripe.yearlyPriceId;
    console.log(`  ↷ Stripe yearly price exists: ${ids.yearlyPriceId}`);
  }
  // USD twins for legacy USD subscriptions (same numbers, no FX)
  if (!addon.stripe?.usdMonthlyPriceId) {
    const price = await stripe.prices.create({
      product: productId, unit_amount: addon.price * 100, currency: 'usd',
      recurring: { interval: 'month' }, nickname: `${addon.name} Monthly (USD)`,
      metadata: { addon: addon.key, scope: addon.scope, interval: 'monthly' },
    });
    ids.usdMonthlyPriceId = price.id;
    console.log(`  ✓ Stripe USD monthly price: ${price.id}`);
  } else {
    ids.usdMonthlyPriceId = addon.stripe.usdMonthlyPriceId;
  }
  if (!addon.stripe?.usdYearlyPriceId) {
    const price = await stripe.prices.create({
      product: productId, unit_amount: addon.price * 12 * 100, currency: 'usd',
      recurring: { interval: 'year' }, nickname: `${addon.name} Yearly (USD)`,
      metadata: { addon: addon.key, scope: addon.scope, interval: 'yearly' },
    });
    ids.usdYearlyPriceId = price.id;
    console.log(`  ✓ Stripe USD yearly price: ${price.id}`);
  } else {
    ids.usdYearlyPriceId = addon.stripe.usdYearlyPriceId;
  }
  return ids;
}

async function seed() {
  await connect(process.env.MONGO_URI || process.env.MONGODB_URI);
  console.log('Connected to MongoDB\n');
  for (const data of ADDONS) {
    console.log(`── ${data.name} ─────────────────`);
    const existing = await Addon.findOne({ key: data.key });
    let doc;
    if (existing) {
      Object.assign(existing, data); // keeps existing stripe ids
      doc = await existing.save();
      console.log(`  Updated: ${data.name}`);
    } else {
      doc = await Addon.create(data);
      console.log(`  Created: ${data.name}`);
    }
    const stripeIds = await ensureStripe(doc.toObject());
    if (Object.keys(stripeIds).length) await Addon.findByIdAndUpdate(doc._id, { stripe: stripeIds });
  }
  console.log('\n✅ Add-ons seeded');
  if (!stripe) console.log('⚠  STRIPE_SECRET_KEY not set — Stripe products were not created');
  await mongoose.disconnect();
}

seed().catch((err) => { console.error('Seed failed:', err.message); process.exit(1); });
