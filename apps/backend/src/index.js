require('dotenv').config();
require('express-async-errors');
const express = require('express');
const cors = require('cors');
const { connectDB } = require('@augnovo/db');
const { PORT, DASHBOARD_URL } = require('./config');
const errorHandler = require('./middleware/errorHandler');

const app = express();

connectDB();

app.use(cors({
  origin: (origin, cb) => cb(null, true),
  credentials: true,
}));

// Stripe webhook needs raw body — mount before express.json()
app.post('/api/billing/webhook', express.raw({ type: 'application/json' }), require('./routes/billing').webhookHandler);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/', (req, res) => res.json({ status: 'ok' }));
app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/auth',     require('./routes/auth'));
app.use('/api/projects', require('./routes/projects'));
app.use('/api/bots',     require('./routes/bots'));
app.use('/api/bots',     require('./routes/documents'));
app.use('/api/bots',     require('./routes/chat'));
app.use('/api/widget',   require('./routes/widget'));
app.use('/api/billing',  require('./routes/billing'));

app.use(errorHandler);

app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));
