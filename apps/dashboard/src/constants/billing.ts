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
  { feature: 'Chatbots', free: '1', starter: '5', growth: 'Unlimited', enterprise: 'Unlimited' },
  { feature: 'Messages / mo', free: '1,000', starter: '10,000', growth: '100,000', enterprise: 'Custom' },
  { feature: 'Knowledge Sources', free: '5', starter: '50', growth: 'Unlimited', enterprise: 'Unlimited' },
  { feature: 'API Access', free: '—', starter: 'Standard', growth: 'Advanced', enterprise: 'Dedicated Edge' },
  { feature: 'Analytics', free: '—', starter: 'Basic', growth: 'Advanced', enterprise: 'Custom Dashboards' },
  { feature: 'Custom Branding', free: '—', starter: '—', growth: '✓', enterprise: '✓' },
  { feature: 'Team Members', free: '1', starter: '3', growth: '10', enterprise: 'Unlimited' },
  { feature: 'Security', free: 'Standard TLS', starter: 'Standard TLS', growth: 'Role Based Access', enterprise: 'SSO / SAML / VPC' },
] as const;

export const CUSTOM_SOLUTION = {
  title: 'Need a Custom Solution?',
  description: 'Tailored infrastructure, private hosting, dedicated success managers, and enterprise-grade SLAs. Let\'s build a solution that fits your exact requirements.',
  cta: 'Talk to Sales',
};
