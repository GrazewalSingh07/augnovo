export const CURRENT_PLAN = {
  name: 'Growth Plan',
  price: 499,
  period: 'mo',
  renewalDate: 'June 30, 2026',
  usage: [
    { label: 'Messages', used: '120K', total: '500K', percent: 24 },
    { label: 'Knowledge Sources', used: '18', total: '100', percent: 18 },
    { label: 'Bots', used: '4', total: '20', percent: 20 },
    { label: 'Storage', used: '8GB', total: '50GB', percent: 16 },
  ],
};

export const PLANS = [
  {
    id: 'basic',
    name: 'Basic',
    description: 'Best for personal use.',
    price: 'Free',
    priceNum: 0,
    period: '',
    isCurrent: false,
    features: ['10K Messages/mo', '1 Bot', 'Basic Analytics'],
  },
  {
    id: 'starter',
    name: 'Starter',
    description: 'For large teams & corporations.',
    price: '$20',
    priceNum: 20,
    period: '/ per month',
    isCurrent: false,
    features: ['50K Messages/mo', '5 Bots', 'Basic Analytics'],
  },
  {
    id: 'growth',
    name: 'Growth',
    description: 'Best for business owners.',
    price: '$499',
    priceNum: 499,
    period: '/ per month',
    isCurrent: true,
    features: ['500K Messages/mo', '20 Bots', 'Advanced Analytics', 'Priority Support'],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    description: 'Best for business owners.',
    price: 'Custom',
    priceNum: null,
    period: '',
    isCurrent: false,
    features: ['Unlimited Messages', 'Unlimited Bots', 'SLA Guarantees', 'Dedicated Success Manager'],
  },
] as const;

export const COMPARE_FEATURES = [
  { feature: 'Tokens / mo', free: '50K', starter: '500K', pro: '3M', business: '20M' },
  { feature: 'Chatbots', free: '1', starter: '3', pro: '10', business: '30' },
  { feature: 'Knowledge Sources', free: '3', starter: '10', pro: '50', business: 'Unlimited' },
  { feature: 'Storage', free: '5MB', starter: '50MB', pro: '500MB', business: '2GB' },
  { feature: 'Team Members', free: '—', starter: '—', pro: '—', business: '10' },
  { feature: 'AI Model', free: 'Gemini 2.5 Flash', starter: 'Gemini 2.5 Flash', pro: 'Gemini 2.5 Flash', business: 'Gemini 2.5 Flash' },
  { feature: 'Analytics', free: '—', starter: 'Basic', pro: 'Advanced', business: 'Advanced' },
  { feature: 'Support', free: 'Community', starter: 'Email', pro: 'Priority', business: 'Dedicated' },
  { feature: 'Custom Branding', free: '—', starter: '—', pro: '✓', business: '✓' },
  { feature: 'API Access', free: '—', starter: '—', pro: '✓', business: '✓' },
] as const;

export const CUSTOM_SOLUTION = {
  title: 'Need a Custom Solution?',
  description: 'Tailored infrastructure, private hosting, dedicated success managers, and enterprise-grade SLAs. Let\'s build a solution that fits your exact requirements.',
  cta: 'Talk to Sales',
};
