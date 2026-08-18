/**
 * Payment gateway provider resolver.
 *
 * Switch provider with a single env var:
 *   PAYMENT_PROVIDER=stripe    (default)
 *   PAYMENT_PROVIDER=razorpay
 *
 * Every provider exposes the same interface defined in providers/base.js —
 * the billing route and the rest of the app never import a specific provider.
 */

const PROVIDERS = {
  stripe:   () => require('./providers/stripe'),
  razorpay: () => require('./providers/razorpay'),
};

const key = (process.env.PAYMENT_PROVIDER || 'stripe').toLowerCase();

if (!PROVIDERS[key]) {
  throw new Error(`Unknown PAYMENT_PROVIDER="${key}". Valid values: ${Object.keys(PROVIDERS).join(', ')}`);
}

const provider = PROVIDERS[key]();
console.log(`[billing] active provider: ${provider.name}`);

module.exports = provider;
