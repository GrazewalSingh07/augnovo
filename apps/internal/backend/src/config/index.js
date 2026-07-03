const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../../backend/.env') });

module.exports = {
  PORT: process.env.INTERNAL_PORT || 4100,
  JWT_SECRET: process.env.INTERNAL_JWT_SECRET || 'internal-secret-change-me',
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  ADMINS: [
    {
      id: 'admin-1',
      username: process.env.INTERNAL_ADMIN_USER || 'admin',
      password: process.env.INTERNAL_ADMIN_PASS || 'admin123',
      name: 'Admin',
    },
  ],
};
