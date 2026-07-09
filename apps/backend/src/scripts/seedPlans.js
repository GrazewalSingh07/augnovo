require('dotenv').config();
const Stripe = require('stripe');
const { connectDB, Plan } = require('@augnovo/db');

const plans = [
  {
    name: 'Free', slug: 'free', price: 0, isFree: true, sortOrder: 0,
    limits: { projects: 1, bots: 1, tokensPerMonth: 50000, knowledgeSources: 3, storageMB: 10, pagesPerCrawl: 10, teamMembers: 1 },
    features: { model: 'haiku', analytics: 'none', support: 'community', slaGuarantee: false, customBranding: false, apiAccess: false, customDomain: false, clientPortal: false, teamEnabled: false },
  },
  {
    name: 'Starter', slug: 'starter', price: 19, sortOrder: 1,
    limits: { projects: 3, bots: 3, tokensPerMonth: 500000, knowledgeSources: 10, storageMB: 50, pagesPerCrawl: 100, teamMembers: 2 },
    features: { model: 'haiku', analytics: 'basic', support: 'email', slaGuarantee: false, customBranding: false, apiAccess: false, customDomain: false, clientPortal: false, teamEnabled: true },
  },
  {
    name: 'Pro', slug: 'pro', price: 49, sortOrder: 2,
    limits: { projects: 10, bots: 10, tokensPerMonth: 3000000, knowledgeSources: 50, storageMB: 500, pagesPerCrawl: 500, teamMembers: 5 },
    features: { model: 'sonnet', analytics: 'advanced', support: 'priority', slaGuarantee: false, customBranding: true, apiAccess: true, customDomain: true, clientPortal: true, teamEnabled: true },
  },
  {
    name: 'Business', slug: 'business', price: 199, sortOrder: 3,
    limits: { projects: 30, bots: 50, tokensPerMonth: 20000000, knowledgeSources: 999999, storageMB: 5120, pagesPerCrawl: 1000, teamMembers: 20 },
    features: { model: 'sonnet', analytics: 'advanced', support: 'dedicated', slaGuarantee: false, customBranding: true, apiAccess: true, customDomain: true, clientPortal: true, teamEnabled: true },
  },
  {
    name: 'Enterprise', slug: 'enterprise', price: 0, isEnterprise: true, sortOrder: 4, tokenRate: 10,
    limits: { projects: 999999, bots: 999999, tokensPerMonth: 999999999, knowledgeSources: 999999, storageMB: 999999, pagesPerCrawl: 999999, teamMembers: 999999 },
    features: { model: 'sonnet', analytics: 'custom', support: 'dedicated', slaGuarantee: true, customBranding: true, apiAccess: true, customDomain: true, clientPortal: true, teamEnabled: true },
  },
];

async function seed() {
  await connectDB();
  const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

  // Remove old plans not in the new list
  const newSlugs = plans.map(p => p.slug);
  const oldPlans = await Plan.find({ slug: { $nin: newSlugs } });
  for (const old of oldPlans) {
    if (old.stripe?.productId && stripe) {
      try { await stripe.products.update(old.stripe.productId, { active: false }); } catch {}
    }
    await Plan.deleteOne({ _id: old._id });
    console.log(`  Removed: ${old.name}`);
  }

  // Upsert new plans + create Stripe products/prices for paid plans
  for (const plan of plans) {
    const existing = await Plan.findOne({ slug: plan.slug });

    if (existing) {
      // Update fields but keep stripe IDs
      Object.assign(existing, { ...plan, stripe: existing.stripe });
      await existing.save();
      console.log(`  Updated: ${plan.name} (kept Stripe IDs)`);
      continue;
    }

    // New plan — create Stripe product + prices if paid and not enterprise
    let stripeData = { productId: null, monthlyPriceId: null, yearlyPriceId: null };
    if (!plan.isFree && !plan.isEnterprise && plan.price > 0 && stripe) {
      const product = await stripe.products.create({ name: plan.name, metadata: { slug: plan.slug } });
      const monthly = await stripe.prices.create({
        product: product.id, unit_amount: Math.round(plan.price * 100), currency: 'usd', recurring: { interval: 'month' },
      });
      const yearly = await stripe.prices.create({
        product: product.id, unit_amount: Math.round(plan.price * 12 * 0.8 * 100), currency: 'usd', recurring: { interval: 'year' },
      });
      stripeData = { productId: product.id, monthlyPriceId: monthly.id, yearlyPriceId: yearly.id };
      console.log(`  Created Stripe: ${plan.name} → ${product.id}`);
    }

    await Plan.create({ ...plan, stripe: stripeData });
    console.log(`  Created: ${plan.name}`);
  }

  console.log('\nDone.');
  process.exit(0);
}

seed().catch(e => { console.error(e); process.exit(1); });
