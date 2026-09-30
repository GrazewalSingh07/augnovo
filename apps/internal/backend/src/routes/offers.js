const express = require('express');
const V = require('../../../../backend/src/utils/validate');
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
  try { offerFields({ title, description, ctaText, ctaUrl, style, couponCode, monthlyDiscount, yearlyDiscount, appliesTo }); } catch (e) { return res.status(400).json({ message: e.message }); }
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

// Offer text is shown to every customer (OfferBanner) — cap and validate it,
// and never accept a non-http link.
const offerFields = (b) => {
  const out = {};
  if (b.title !== undefined) out.title = V.str(b.title, 'Title', { max: 120, required: true });
  if (b.description !== undefined) out.description = V.str(b.description, 'Description', { max: 300 });
  if (b.ctaText !== undefined) out.ctaText = V.str(b.ctaText, 'Button text', { max: 40 });
  if (b.ctaUrl !== undefined) out.ctaUrl = V.link(b.ctaUrl, 'Button link');
  if (b.style !== undefined) out.style = V.str(b.style, 'Style', { max: 30 });
  if (b.couponCode !== undefined) out.couponCode = V.str(b.couponCode, 'Coupon code', { max: 30 }).toUpperCase();
  if (b.monthlyDiscount !== undefined) out.monthlyDiscount = V.int(b.monthlyDiscount, 'Monthly discount', { min: 0, max: 100 });
  if (b.yearlyDiscount !== undefined) out.yearlyDiscount = V.int(b.yearlyDiscount, 'Yearly discount', { min: 0, max: 100 });
  if (b.showCurrentAsDiscounted !== undefined) out.showCurrentAsDiscounted = !!b.showCurrentAsDiscounted;
  if (b.appliesTo !== undefined) out.appliesTo = V.strArray(b.appliesTo, 'Applies to', { maxItems: 10, maxLen: 30 });
  if (b.startsAt !== undefined) out.startsAt = new Date(b.startsAt);
  if (b.expiresAt !== undefined) out.expiresAt = new Date(b.expiresAt);
  if (b.isActive !== undefined) out.isActive = !!b.isActive;
  return out;
};

router.put('/:id', async (req, res) => {
  let data;
  try { data = offerFields(req.body); } catch (e) { return res.status(e.status || 400).json({ message: e.message }); }
  const offer = await Offer.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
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
