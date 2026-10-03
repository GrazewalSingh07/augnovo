const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../backend/.env') });
require('express-async-errors');

const express = require('express');
const cors = require('cors');
const { connectDB } = require('@augnovo/db');
const { PORT, ALLOWED_ORIGINS } = require('./config');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);

// Baseline security headers (this app has no helmet dependency)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// Admin plane — only the internal dashboard origins may talk to it
app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true); // same-origin / curl (auth still required)
    cb(null, ALLOWED_ORIGINS.includes(origin));
  },
}));
app.use(express.json({ limit: '200kb' }));
app.use(require('../../../backend/src/middleware/sanitizeInput').sanitizeInput);

app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/plans', require('./routes/plans'));
app.use('/api/addons', require('./routes/addons'));
app.use('/api/subscriptions', require('./routes/subscriptions'));
app.use('/api/payments', require('./routes/payments'));
app.use('/api/overview', require('./routes/overview'));
app.use('/api/sales-leads', require('./routes/salesLeads'));
app.use('/api/coupons', require('./routes/coupons'));
app.use('/api/offers', require('./routes/offers'));
app.use('/api/enterprise', require('./routes/enterprise'));
app.use('/api/broadcast', require('./routes/broadcast'));

app.use(errorHandler);

connectDB().then(() => {
  app.listen(PORT, () => console.log(`Internal API running on :${PORT}`));
});
