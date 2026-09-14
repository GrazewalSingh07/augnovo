const express = require('express');
const { Offer } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

router.get('/', async (_req, res) => {
  const offers = await Offer.find().sort({ startsAt: -1 }).lean();
  res.json(offers);
});

router.post('/', async (req, res) => {
  const { title, description, ctaText, ctaUrl, style, couponCode, monthlyDiscount, yearlyDiscount, showCurrentAsDiscounted, appliesTo, startsAt, expiresAt, isActive } = req.body;
  if (!title || !startsAt || !expiresAt) return res.status(400).json({ message: 'title, startsAt, and expiresAt are required' });
  if (new Date(expiresAt) <= new Date(startsAt)) return res.status(400).json({ message: 'expiresAt must be after startsAt' });
  const hasRealDiscount = !showCurrentAsDiscounted && (Number(monthlyDiscount) > 0 || Number(yearlyDiscount) > 0);
  if (hasRealDiscount && !couponCode?.trim()) return res.status(400).json({ message: 'A coupon code is required when offering a real discount.' });

  const offer = await Offer.create({
    title, description, ctaText, ctaUrl, style,
    couponCode: couponCode || '',
    monthlyDiscount: monthlyDiscount ? Number(monthlyDiscount) : 0,
    yearlyDiscount: yearlyDiscount ? Number(yearlyDiscount) : 0,
    showCurrentAsDiscounted: !!showCurrentAsDiscounted,
    appliesTo: appliesTo || [],
    startsAt: new Date(startsAt),
    expiresAt: new Date(expiresAt),
    isActive: isActive !== false,
  });
  res.status(201).json(offer);
});

router.put('/:id', async (req, res) => {
  const offer = await Offer.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!offer) return res.status(404).json({ message: 'Offer not found' });
  res.json(offer);
});

router.delete('/:id', async (req, res) => {
  const offer = await Offer.findById(req.params.id);
  if (!offer) return res.status(404).json({ message: 'Offer not found' });
  if (offer.isActive) {
    offer.isActive = false;
    await offer.save();
    return res.json({ message: 'Offer deactivated. Delete again to remove permanently.' });
  }
  await offer.deleteOne();
  res.json({ message: 'Offer permanently deleted' });
});

module.exports = router;
