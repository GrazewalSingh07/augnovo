require('dotenv').config();
const { connectDB, Plan } = require('@augnovo/db');

const plans = [
  {
    name: 'Basic',
    slug: 'basic',
    price: 0,
    isFree: true,
    sortOrder: 0,
    limits: { bots: 1, messagesPerMonth: 1000, knowledgeSources: 5 },
    features: { analytics: 'basic', prioritySupport: false, slaGuarantee: false, dedicatedSuccessManager: false, customBranding: false },
  },
  {
    name: 'Starter',
    slug: 'starter',
    price: 20,
    sortOrder: 1,
    limits: { bots: 5, messagesPerMonth: 10000, knowledgeSources: 50 },
    features: { analytics: 'basic', prioritySupport: false, slaGuarantee: false, dedicatedSuccessManager: false, customBranding: false },
  },
  {
    name: 'Growth',
    slug: 'growth',
    price: 499,
    sortOrder: 2,
    limits: { bots: 20, messagesPerMonth: 100000, knowledgeSources: 999999 },
    features: { analytics: 'advanced', prioritySupport: true, slaGuarantee: false, dedicatedSuccessManager: false, customBranding: true },
  },
  {
    name: 'Enterprise',
    slug: 'enterprise',
    price: 0,
    sortOrder: 3,
    limits: { bots: 999999, messagesPerMonth: 999999, knowledgeSources: 999999 },
    features: { analytics: 'advanced', prioritySupport: true, slaGuarantee: true, dedicatedSuccessManager: true, customBranding: true },
  },
];

async function seed() {
  await connectDB();
  for (const plan of plans) {
    await Plan.findOneAndUpdate({ slug: plan.slug }, plan, { upsert: true, new: true });
    console.log(`  ✓ ${plan.name}`);
  }
  console.log('\nPlans seeded. Add Stripe price IDs via the internal dashboard.');
  process.exit(0);
}

seed().catch((e) => { console.error(e); process.exit(1); });
