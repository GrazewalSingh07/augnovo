/**
 * Plan seed — CREATES missing plans in MongoDB and their Stripe products +
 * prices. Run: node apps/backend/src/seeds/plans.js
 *
 * A plan that already exists is left ALONE — price, limits, features and
 * Stripe ids all stay as they are. Plans are maintained in the internal
 * dashboard (which also mints new Stripe prices on a price change, since
 * Stripe prices are immutable); this file is only a bootstrap for a fresh
 * environment and must never undo an admin's edit.
 *
 * Importing this file does NOT run it — `PLANS` can be read safely.
 */
require('dotenv').config({ path: require('path').join(__dirname, '../../../../.env') });
const { connectDB: connect, mongoose } = require('@augnovo/db/src/connection');
const { Plan } = require('@augnovo/db');
const Stripe = require('stripe');

const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

const PLANS = [
  {
    name: 'Free',
    slug: 'free',
    price: 0,
    isFree: true,
    sortOrder: 0,
    limits: {
      projects: 1, bots: 1,
      tokensPerMonth: 180000, creditsPerMonth: 300,
      storageMB: 15,
      pagesPerCrawl: 10, teamMembers: 1,
    },
    features: {
      model: 'flash', analytics: 'none', support: 'community',
      slaGuarantee: false, customBranding: false,
      customDomain: false, clientPortal: false, teamEnabled: false, connectors: false,
    },
  },
  {
    name: 'Starter',
    slug: 'starter',
    // Add-ons for sale on this plan (never included) — see internal dashboard
    availableAddons: ['connectors', 'docsConnector'],
    price: 39,
    isFree: false,
    sortOrder: 1,
    limits: {
      projects: 3, bots: 3,
      tokensPerMonth: 60000000, creditsPerMonth: 100000,
      storageMB: 100,
      pagesPerCrawl: 50, teamMembers: 1,
    },
    features: {
      model: 'flash', analytics: 'basic', support: 'email',
      slaGuarantee: false, customBranding: false,
      customDomain: false, clientPortal: false, teamEnabled: false, connectors: false,
    },
  },
  {
    name: 'Pro',
    slug: 'pro',
    // Add-ons for sale on this plan (never included) — see internal dashboard
    availableAddons: ['connectors', 'docsConnector', 'customDomain'],
    price: 69,
    isFree: false,
    sortOrder: 2,
    // Kept in step with the live plan (admins edit it in the internal
    // dashboard) — this seed OVERWRITES an existing plan when it runs.
    limits: {
      projects: 5, bots: 6,
      tokensPerMonth: 120000000, creditsPerMonth: 200000,
      storageMB: 200,
      pagesPerCrawl: 25, teamMembers: 1,
    },
    features: {
      model: 'flash', analytics: 'advanced', support: 'priority',
      slaGuarantee: false, customBranding: true,
      // Client portal (and so the custom-domain add-on) from Pro up; team
      // collaboration stays Business/Enterprise-only
      customDomain: false, clientPortal: true, teamEnabled: false, connectors: false,
    },
  },
  {
    name: 'Business',
    slug: 'business',
    // Add-ons for sale on this plan (never included) — see internal dashboard
    availableAddons: ['connectors', 'docsConnector', 'customDomain'],
    price: 149,
    isFree: false,
    sortOrder: 3,
    limits: {
      projects: 20, bots: 20,
      tokensPerMonth: 300000000, creditsPerMonth: 500000,
      storageMB: 1024,
      pagesPerCrawl: 500, teamMembers: 10,
    },
    features: {
      model: 'flash', analytics: 'advanced', support: 'dedicated',
      slaGuarantee: true, customBranding: true,
      customDomain: false, clientPortal: true, teamEnabled: true, connectors: false,
    },
  },
  {
    // Enterprise template — never listed publicly (isEnterprise plans are
    // filtered from /billing/plans) and assigned only from the internal
    // admin. The £499/mo platform fee INCLUDES the limits below, among them
    // 1.7M credits/mo (~3.4× Business) — sized for ~20% margin at FULL burn;
    // only usage ABOVE tokensPerMonth is metered at tokenRate £/1M (tune per
    // deal by cloning this plan).
    name: 'Enterprise',
    slug: 'enterprise',
    // Add-ons for sale on this plan (never included) — see internal dashboard
    availableAddons: ['connectors', 'docsConnector', 'customDomain'],
    price: 499,
    isFree: false,
    isEnterprise: true,
    sortOrder: 4,
    tokenRate: 10, // £/1M tokens billed on usage ABOVE the included allowance
    overageCapGBP: 500, // pause bots once unbilled overage reaches £500 (tune per deal)
    limits: {
      projects: 25, bots: 25,
      tokensPerMonth: 1020000000, creditsPerMonth: 1700000, // 1.7M credits = 1.02B tokens (~3.4× Business)
      storageMB: 2560, // 2.5 GB
      pagesPerCrawl: 1000, teamMembers: 15,
    },
    features: {
      model: 'flash', analytics: 'advanced', support: 'email',
      slaGuarantee: false, customBranding: true,
      customDomain: false, clientPortal: true, teamEnabled: true, connectors: false,
    },
  },
  // ── Test plans ────────────────────────────────────────────────────────────
  // Identical to Starter and Pro but £1, so a real end-to-end purchase can be
  // exercised (checkout, webhook, entitlements, add-ons) without spending £39.
  // isActive:false keeps them off the customer pricing grid; they are reachable
  // by slug from the internal dashboard.
  {
    name: 'Starter (Test)',
    slug: 'test-starter',
    // Add-ons for sale on this plan (never included) — see internal dashboard
    availableAddons: ['test-connectors', 'test-docsConnector'],
    price: 1,
    isFree: false,
    isActive: false,
    sortOrder: 90,
    limits: {
      projects: 3, bots: 3,
      tokensPerMonth: 60000000, creditsPerMonth: 100000,
      storageMB: 100,
      pagesPerCrawl: 50, teamMembers: 1,
    },
    features: {
      model: 'flash', analytics: 'basic', support: 'email',
      slaGuarantee: false, customBranding: false,
      customDomain: false, clientPortal: false, teamEnabled: false, connectors: false,
    },
  },
  {
    name: 'Pro (Test)',
    slug: 'test-pro',
    // Add-ons for sale on this plan (never included) — see internal dashboard
    availableAddons: ['test-connectors', 'test-docsConnector'],
    price: 1,
    isFree: false,
    isActive: false,
    sortOrder: 91,
    limits: {
      projects: 8, bots: 8,
      tokensPerMonth: 120000000, creditsPerMonth: 200000,
      storageMB: 200,
      pagesPerCrawl: 200, teamMembers: 1,
    },
    features: {
      model: 'flash', analytics: 'advanced', support: 'priority',
      slaGuarantee: false, customBranding: true,
      customDomain: false, clientPortal: false, teamEnabled: false, connectors: false,
    },
  },
];

async function ensureStripeProduct(plan) {
  if (!stripe) return {};

  // Find or create Stripe product
  let productId = plan.stripe?.productId;
  if (!productId) {
    const product = await stripe.products.create({
      name: `Augnovo ${plan.name}`,
      description: `Augnovo ${plan.name} plan`,
      metadata: { slug: plan.slug },
    });
    productId = product.id;
    console.log(`  ✓ Stripe product created: ${productId}`);
  } else {
    console.log(`  ↷ Stripe product exists: ${productId}`);
  }

  const ids = { productId };

  // Monthly price
  if (!plan.stripe?.monthlyPriceId) {
    const price = await stripe.prices.create({
      product: productId,
      unit_amount: plan.price * 100, // cents
      currency: 'gbp',
      recurring: { interval: 'month' },
      nickname: `${plan.name} Monthly`,
      metadata: { slug: plan.slug, interval: 'monthly' },
    });
    ids.monthlyPriceId = price.id;
    console.log(`  ✓ Stripe monthly price: ${price.id}`);
  } else {
    ids.monthlyPriceId = plan.stripe.monthlyPriceId;
    console.log(`  ↷ Stripe monthly price exists: ${plan.stripe.monthlyPriceId}`);
  }

  // Yearly price (20% off — billed annually) — not created for Enterprise (custom deals only)
  if (!plan.isEnterprise) {
    if (!plan.stripe?.yearlyPriceId) {
      const yearlyAmount = Math.round(plan.price * 12 * 0.8 * 100);
      const price = await stripe.prices.create({
        product: productId,
        unit_amount: yearlyAmount,
        currency: 'gbp',
        recurring: { interval: 'year' },
        nickname: `${plan.name} Yearly`,
        metadata: { slug: plan.slug, interval: 'yearly' },
      });
      ids.yearlyPriceId = price.id;
      console.log(`  ✓ Stripe yearly price: ${price.id}`);
    } else {
      ids.yearlyPriceId = plan.stripe.yearlyPriceId;
      console.log(`  ↷ Stripe yearly price exists: ${plan.stripe.yearlyPriceId}`);
    }
  }

  // Enterprise metered overage prices
  if (plan.isEnterprise && plan.overage) {
    // Token overage — per 1K credits (metered, reported at period end)
    if (!plan.stripe?.tokenOveragePriceId) {
      const p = await stripe.prices.create({
        product: productId,
        currency: 'gbp',
        unit_amount: Math.round(plan.overage.tokenRatePer1KCredits * 100), // pence per 1K credits
        recurring: { interval: 'month', usage_type: 'metered', aggregate_usage: 'last_ever' },
        nickname: 'Enterprise Token Overage (per 1K credits)',
        metadata: { slug: plan.slug, type: 'token_overage' },
      });
      ids.tokenOveragePriceId = p.id;
      console.log(`  ✓ Stripe token overage price: ${p.id}`);
    } else {
      ids.tokenOveragePriceId = plan.stripe.tokenOveragePriceId;
    }

    // Storage overage — per GB/mo
    if (!plan.stripe?.storageOveragePriceId) {
      const p = await stripe.prices.create({
        product: productId,
        currency: 'gbp',
        unit_amount: Math.round(plan.overage.storageRatePerGB * 100),
        recurring: { interval: 'month', usage_type: 'metered', aggregate_usage: 'last_ever' },
        nickname: 'Enterprise Storage Overage (per GB/mo)',
        metadata: { slug: plan.slug, type: 'storage_overage' },
      });
      ids.storageOveragePriceId = p.id;
      console.log(`  ✓ Stripe storage overage price: ${p.id}`);
    } else {
      ids.storageOveragePriceId = plan.stripe.storageOveragePriceId;
    }

    // Bot overage — per extra bot/mo
    if (!plan.stripe?.botOveragePriceId) {
      const p = await stripe.prices.create({
        product: productId,
        currency: 'gbp',
        unit_amount: Math.round(plan.overage.botRatePerBot * 100),
        recurring: { interval: 'month', usage_type: 'metered', aggregate_usage: 'last_ever' },
        nickname: 'Enterprise Extra Bot (per bot/mo)',
        metadata: { slug: plan.slug, type: 'bot_overage' },
      });
      ids.botOveragePriceId = p.id;
      console.log(`  ✓ Stripe bot overage price: ${p.id}`);
    } else {
      ids.botOveragePriceId = plan.stripe.botOveragePriceId;
    }
  }

  return ids;
}

async function seed() {
  await connect(process.env.MONGO_URI || process.env.MONGODB_URI);
  console.log('Connected to MongoDB\n');

  for (const planData of PLANS) {
    console.log(`── ${planData.name} ─────────────────`);

    const existing = await Plan.findOne({ slug: planData.slug });

    // Never touch a plan that exists: admins own price/limits/features in
    // the internal dashboard, and its Stripe prices belong to live
    // subscriptions. Only genuinely missing plans are created.
    if (existing) {
      console.log(`  Skipped (already exists — edit it in the internal dashboard): ${planData.name}`);
      continue;
    }

    const doc = await Plan.create(planData);
    console.log(`  Created: ${planData.name}`);

    if (!planData.isFree) {
      const stripeIds = await ensureStripeProduct(doc.toObject());
      await Plan.findByIdAndUpdate(doc._id, { stripe: stripeIds });
    }
  }

  console.log('\n✅ Plans seeded (existing plans untouched)');
  if (!stripe) console.log('⚠  STRIPE_SECRET_KEY not set — Stripe products were not created');
  await mongoose.disconnect();
}

// Only when run directly — importing this file must never hit the database.
if (require.main === module) {
  seed().catch((err) => {
    console.error('Seed failed:', err.message);
    process.exit(1);
  });
}

module.exports = { PLANS, seed };
