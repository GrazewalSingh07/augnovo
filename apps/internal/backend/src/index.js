const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../backend/.env') });
require('express-async-errors');

const express = require('express');
const cors = require('cors');
const { connectDB } = require('@augnovo/db');
const { PORT } = require('./config');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.use(cors());
app.use(express.json());

app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/plans', require('./routes/plans'));
app.use('/api/subscriptions', require('./routes/subscriptions'));
app.use('/api/payments', require('./routes/payments'));
app.use('/api/overview', require('./routes/overview'));
app.use('/api/sales-leads', require('./routes/salesLeads'));
app.use('/api/coupons', require('./routes/coupons'));
app.use('/api/offers', require('./routes/offers'));
app.use('/api/broadcast', require('./routes/broadcast'));

app.use(errorHandler);

connectDB().then(() => {
  app.listen(PORT, () => console.log(`Internal API running on :${PORT}`));
});
