/**
 * Plan seed — upserts plans in MongoDB and creates Stripe products + prices.
 * Run: node apps/backend/src/seeds/plans.js
 * Re-running is safe (upserts by slug, skips existing Stripe price IDs).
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
      knowledgeSources: 2, storageMB: 15,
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
    price: 39,
    isFree: false,
    sortOrder: 1,
    limits: {
      projects: 3, bots: 3,
      tokensPerMonth: 60000000, creditsPerMonth: 100000,
      knowledgeSources: 8, storageMB: 100,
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
    price: 59,
    isFree: false,
    sortOrder: 2,
    limits: {
      projects: 8, bots: 8,
      tokensPerMonth: 120000000, creditsPerMonth: 200000,
      knowledgeSources: 25, storageMB: 200,
      pagesPerCrawl: 200, teamMembers: 1,
    },
    features: {
      model: 'flash', analytics: 'advanced', support: 'priority',
      slaGuarantee: false, customBranding: true,
      // Team collaboration is Business/Enterprise-only
      customDomain: false, clientPortal: false, teamEnabled: false, connectors: false,
    },
  },
  {
    name: 'Business',
    slug: 'business',
    price: 149,
    isFree: false,
    sortOrder: 3,
    limits: {
      projects: 20, bots: 20,
      tokensPerMonth: 300000000, creditsPerMonth: 500000,
      knowledgeSources: 75, storageMB: 1024,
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
    price: 499,
    isFree: false,
    isEnterprise: true,
    sortOrder: 4,
    tokenRate: 10, // £/1M tokens billed on usage ABOVE the included allowance
    overageCapGBP: 500, // pause bots once unbilled overage reaches £500 (tune per deal)
    limits: {
      projects: 25, bots: 25,
      tokensPerMonth: 1020000000, creditsPerMonth: 1700000, // 1.7M credits = 1.02B tokens (~3.4× Business)
      knowledgeSources: 100, storageMB: 2560, // 2.5 GB
      pagesPerCrawl: 1000, teamMembers: 15,
    },
    features: {
      model: 'flash', analytics: 'advanced', support: 'email',
      slaGuarantee: false, customBranding: true,
      customDomain: true, clientPortal: true, teamEnabled: true, connectors: true,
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

  // Yearly price (20% off — billed annually)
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

  return ids;
}

async function seed() {
  await connect(process.env.MONGO_URI || process.env.MONGODB_URI);
  console.log('Connected to MongoDB\n');

  for (const planData of PLANS) {
    console.log(`── ${planData.name} ─────────────────`);

    const existing = await Plan.findOne({ slug: planData.slug });
    let doc;

    if (existing) {
      // Preserve existing Stripe IDs while updating limits/features
      Object.assign(existing, planData);
      doc = await existing.save();
      console.log(`  Updated: ${planData.name}`);
    } else {
      doc = await Plan.create(planData);
      console.log(`  Created: ${planData.name}`);
    }

    if (!planData.isFree) {
      const stripeIds = await ensureStripeProduct(doc.toObject());
      await Plan.findByIdAndUpdate(doc._id, { stripe: stripeIds });
    }
  }

  console.log('\n✅ Plans seeded successfully');
  if (!stripe) console.log('⚠  STRIPE_SECRET_KEY not set — Stripe products were not created');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
