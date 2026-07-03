const express = require('express');
const { Payment } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

// List payments
router.get('/', async (req, res) => {
  const { status, userId, page = 1, limit = 25 } = req.query;
  const filter = {};
  if (status) filter.status = status;
  if (userId) filter.user = userId;

  const [data, total] = await Promise.all([
    Payment.find(filter).populate('user', 'name email').populate('subscription', 'status')
      .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(Number(limit)).lean(),
    Payment.countDocuments(filter),
  ]);
  res.json({ data, total, page: Number(page), pages: Math.ceil(total / limit) });
});

// Record manual payment
router.post('/', async (req, res) => {
  const payment = await Payment.create(req.body);
  res.status(201).json(payment);
});

module.exports = router;
