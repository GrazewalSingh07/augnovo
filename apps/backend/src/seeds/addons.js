/**
 * Add-on seed — CREATES missing catalog entries and their Stripe products +
 * prices. Run: node apps/backend/src/seeds/addons.js
 * An add-on that already exists is left ALONE (its price is tied to live
 * Stripe prices); edit it in the internal dashboard instead.
 * Importing this file does NOT run it.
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
    await upsertAddon(Addon, stripe, data, { log: console.log, createOnly: true });
  }
  console.log('\n✅ Add-ons seeded (existing add-ons untouched)');
  if (!stripe) console.log('⚠  STRIPE_SECRET_KEY not set — Stripe products were not created');
  await mongoose.disconnect();
}

// Only when run directly — importing this file must never hit the database.
if (require.main === module) {
  seed().catch((err) => { console.error('Seed failed:', err.message); process.exit(1); });
}

module.exports = { seed };
