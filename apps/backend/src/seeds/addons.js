/**
 * Add-on seed — upserts the add-on catalog and creates Stripe products + prices.
 * Run: node apps/backend/src/seeds/addons.js
 * Re-running is safe (upserts by key, skips existing Stripe price IDs).
 * The catalog and the Stripe logic live in ./addonCatalog.js, shared with the
 * internal dashboard's "Seed defaults" button.
 */
require('dotenv').config({ path: require('path').join(__dirname, '../../../../.env') });
const { connectDB: connect, mongoose } = require('@augnovo/db/src/connection');
const { Addon } = require('@augnovo/db');
const Stripe = require('stripe');
const { DEFAULT_ADDONS, upsertAddon } = require('./addonCatalog');

const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

async function seed() {
  await connect(process.env.MONGO_URI || process.env.MONGODB_URI);
  console.log('Connected to MongoDB\n');
  for (const data of DEFAULT_ADDONS) {
    console.log(`── ${data.name} ─────────────────`);
    await upsertAddon(Addon, stripe, data, { log: console.log });
  }
  console.log('\n✅ Add-ons seeded');
  if (!stripe) console.log('⚠  STRIPE_SECRET_KEY not set — Stripe products were not created');
  await mongoose.disconnect();
}

seed().catch((err) => { console.error('Seed failed:', err.message); process.exit(1); });
