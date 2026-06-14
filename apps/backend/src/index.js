require('dotenv').config();
require('express-async-errors');
const express = require('express');
const cors = require('cors');
const { connectDB } = require('@augnovo/db');

const app = express();

connectDB();

app.use(cors({ origin: process.env.DASHBOARD_URL || 'http://localhost:3000', credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/api/auth',        require('./routes/auth'));
app.use('/api/projects',    require('./routes/projects'));
app.use('/api/bots',        require('./routes/bots'));
app.use('/api/bots',        require('./routes/documents'));
app.use('/api/bots',        require('./routes/chat'));
app.use('/api/widget',      require('./routes/widget'));

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({ message: err.message || 'Internal server error' });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));
