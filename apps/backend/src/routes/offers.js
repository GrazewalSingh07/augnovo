const express = require('express');
const { Offer } = require('@augnovo/db');

const router = express.Router();

// Public — no auth required. Returns offers that are currently live.
router.get('/active', async (_req, res) => {
  const now = new Date();
  const offers = await Offer.find({
    isActive: true,
    startsAt: { $lte: now },
    expiresAt: { $gt: now },
  }).sort({ createdAt: -1 }).lean();
  res.json(offers);
});

module.exports = router;
