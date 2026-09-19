// Validate required env vars in production
if (process.env.NODE_ENV === 'production') {
  const required = ['JWT_SECRET', 'MONGO_URI', 'BOT_KEY_SECRET'];
  const missing = required.filter(k => !process.env[k]);
  if (missing.length) {
    console.error(`FATAL: Missing required env vars: ${missing.join(', ')}`);
    process.exit(1);
  }
}

// Warn about optional but important vars
['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'AWS_S3_BUCKET'].forEach(k => {
  if (!process.env[k]) console.warn(`Warning: ${k} not set — related features will be disabled`);
});

// Server-to-server auth for the AI service. When set, backend attaches it as a
// Bearer token on every outbound call; AI service verifies. When unset in dev,
// both sides no-op so `npm run dev` still works without any secret plumbing.
if (process.env.NODE_ENV === 'production' && !process.env.AI_SERVICE_TOKEN) {
  console.warn('SECURITY: AI_SERVICE_TOKEN is unset — AI service calls are unauthenticated');
}

module.exports = {
  PORT: process.env.PORT || 4000,
  JWT_SECRET: process.env.JWT_SECRET,
  // Separate secret for client portal JWTs. Falls back to JWT_SECRET so existing
  // sessions keep working until CLIENT_JWT_SECRET is added to .env on EC2.
  CLIENT_JWT_SECRET: process.env.CLIENT_JWT_SECRET || process.env.JWT_SECRET,
  AI_SERVICE_URL: process.env.AI_SERVICE_URL || 'http://localhost:8000',
  AI_SERVICE_TOKEN: process.env.AI_SERVICE_TOKEN || '',
  DASHBOARD_URL: process.env.DASHBOARD_URL || 'http://localhost:3000',
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
  RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
};
