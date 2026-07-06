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
['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'AWS_S3_BUCKET'].forEach(k => {
  if (!process.env[k]) console.warn(`Warning: ${k} not set — related features will be disabled`);
});

module.exports = {
  PORT: process.env.PORT || 4000,
  JWT_SECRET: process.env.JWT_SECRET,
  AI_SERVICE_URL: process.env.AI_SERVICE_URL || 'http://localhost:8000',
  DASHBOARD_URL: process.env.DASHBOARD_URL || 'http://localhost:3000',
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
};
