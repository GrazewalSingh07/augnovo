/**
 * Plan seed — upserts plans in MongoDB and creates Razorpay subscription plans.
 * Run: node apps/backend/src/seeds/plans.js
 * Re-running is safe (upserts by slug, skips existing Razorpay plans).
 */
require('dotenv').config({ path: require('path').join(__dirname, '../../../../.env') });
const { connect, mongoose } = require('@augnovo/db/src/connection');
const { Plan } = require('@augnovo/db');
const Razorpay = require('razorpay');

const CURRENCY = (process.env.RAZORPAY_CURRENCY || 'INR').toUpperCase();
const USD_TO_INR = parseFloat(process.env.USD_TO_INR || '84');

const toRzpAmount = (priceUsd) => CURRENCY === 'INR'
  ? Math.round(priceUsd * USD_TO_INR * 100)
  : Math.round(priceUsd * 100);

const rzp = process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
  ? new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET })
  : null;

const PLANS = [
  {
    name: 'Free',
    slug: 'free',
    price: 0,
    isFree: true,
    sortOrder: 0,
    limits: {
      projects: 1,
      bots: 1,
      tokensPerMonth: 50000,
      creditsPerMonth: 50,
      knowledgeSources: 2,
      storageMB: 15,
      pagesPerCrawl: 10,
      teamMembers: 1,
    },
    features: {
      model: 'haiku',
      analytics: 'none',
      support: 'community',
      slaGuarantee: false,
      customBranding: false,
      customDomain: false,
      clientPortal: false,
      teamEnabled: false,
    },
  },
  {
    name: 'Starter',
    slug: 'starter',
    price: 49,
    isFree: false,
    sortOrder: 1,
    limits: {
      projects: 3,
      bots: 3,
      tokensPerMonth: 500000,
      creditsPerMonth: 500,
      knowledgeSources: 8,
      storageMB: 100,
      pagesPerCrawl: 50,
      teamMembers: 1,
    },
    features: {
      model: 'haiku',
      analytics: 'basic',
      support: 'email',
      slaGuarantee: false,
      customBranding: false,
      customDomain: false,
      clientPortal: false,
      teamEnabled: false,
    },
  },
  {
    name: 'Pro',
    slug: 'pro',
    price: 80,
    isFree: false,
    sortOrder: 2,
    limits: {
      projects: 8,
      bots: 8,
      tokensPerMonth: 2000000,
      creditsPerMonth: 2000,
      knowledgeSources: 25,
      storageMB: 300,
      pagesPerCrawl: 200,
      teamMembers: 3,
    },
    features: {
      model: 'sonnet',
      analytics: 'advanced',
      support: 'priority',
      slaGuarantee: false,
      customBranding: true,
      customDomain: false,
      clientPortal: false,
      teamEnabled: true,
    },
  },
  {
    name: 'Business',
    slug: 'business',
    price: 199,
    isFree: false,
    sortOrder: 3,
    limits: {
      projects: 20,
      bots: 20,
      tokensPerMonth: 8000000,
      creditsPerMonth: 8000,
      knowledgeSources: 75,
      storageMB: 1024,
      pagesPerCrawl: 500,
      teamMembers: 10,
    },
    features: {
      model: 'sonnet',
      analytics: 'advanced',
      support: 'dedicated',
      slaGuarantee: true,
      customBranding: true,
      customDomain: true,
      clientPortal: true,
      teamEnabled: true,
    },
  },
];

async function createRzpPlan(plan, interval) {
  if (!rzp) return null;
  const priceUsd = interval === 'yearly' ? Math.round(plan.price * 12 * 0.8) : plan.price;
  try {
    const rzpPlan = await rzp.plans.create({
      period: interval === 'yearly' ? 'yearly' : 'monthly',
      interval: 1,
      item: {
        name: `${plan.name} Plan (${interval})`,
        amount: toRzpAmount(priceUsd),
        currency: CURRENCY,
        description: `Augnovo ${plan.name} — ${interval} subscription`,
      },
      notes: { slug: plan.slug, interval },
    });
    console.log(`  ✓ Razorpay ${interval} plan created: ${rzpPlan.id}`);
    return rzpPlan.id;
  } catch (err) {
    console.warn(`  ⚠ Razorpay plan creation failed: ${err.message}`);
    return null;
  }
}

async function seed() {
  await connect(process.env.MONGO_URI || process.env.MONGODB_URI);
  console.log('Connected to MongoDB');

  for (const planData of PLANS) {
    const existing = await Plan.findOne({ slug: planData.slug });
    let doc;

    if (existing) {
      Object.assign(existing, planData);
      doc = await existing.save();
      console.log(`Updated: ${planData.name}`);
    } else {
      doc = await Plan.create(planData);
      console.log(`Created: ${planData.name}`);
    }

    // Create Razorpay plans for paid tiers
    if (!planData.isFree && rzp) {
      if (!doc.razorpay?.monthlyPlanId) {
        const id = await createRzpPlan(planData, 'monthly');
        if (id) await Plan.findByIdAndUpdate(doc._id, { 'razorpay.monthlyPlanId': id });
      } else {
        console.log(`  ↷ Razorpay monthly plan already exists: ${doc.razorpay.monthlyPlanId}`);
      }
      if (!doc.razorpay?.yearlyPlanId) {
        const id = await createRzpPlan(planData, 'yearly');
        if (id) await Plan.findByIdAndUpdate(doc._id, { 'razorpay.yearlyPlanId': id });
      } else {
        console.log(`  ↷ Razorpay yearly plan already exists: ${doc.razorpay.yearlyPlanId}`);
      }
    }
  }

  console.log('\n✅ Plans seeded successfully');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
