const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../../backend/.env') });

// The internal admin plane controls refunds, plans, subscriptions and
// mass-broadcast email — it must never run on known default credentials.
const isProd = process.env.NODE_ENV === 'production';
const missing = [];
if (!process.env.INTERNAL_JWT_SECRET) missing.push('INTERNAL_JWT_SECRET');
if (!process.env.INTERNAL_ADMIN_USER) missing.push('INTERNAL_ADMIN_USER');
if (!process.env.INTERNAL_ADMIN_PASS) missing.push('INTERNAL_ADMIN_PASS');
if (missing.length) {
  if (isProd) {
    console.error(`[internal] FATAL: missing required env vars in production: ${missing.join(', ')}`);
    process.exit(1);
  } else {
    console.warn(`[internal] WARNING: using insecure dev defaults for: ${missing.join(', ')}`);
  }
}

module.exports = {
  PORT: process.env.INTERNAL_PORT || 4100,
  JWT_SECRET: process.env.INTERNAL_JWT_SECRET || 'internal-secret-change-me',
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  ADMIN_OTP_EMAIL: process.env.INTERNAL_ADMIN_OTP_EMAIL || 'augnovo.com@gmail.com',
  // Comma-separated list of allowed dashboard origins for CORS
  ALLOWED_ORIGINS: (process.env.INTERNAL_DASHBOARD_ORIGINS || 'http://localhost:3100,https://heimdall.augnovo.com')
    .split(',').map((s) => s.trim()).filter(Boolean),
  ADMINS: [
    {
      id: 'admin-1',
      username: process.env.INTERNAL_ADMIN_USER || 'admin',
      password: process.env.INTERNAL_ADMIN_PASS || 'admin123',
      name: 'Admin',
    },
  ],
};
