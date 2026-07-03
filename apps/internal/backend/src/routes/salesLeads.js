const express = require('express');
const { SalesLead } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

router.get('/', async (_req, res) => {
  const leads = await SalesLead.find().sort({ createdAt: -1 }).lean();
  res.json(leads);
});

router.put('/:id', async (req, res) => {
  const lead = await SalesLead.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!lead) return res.status(404).json({ message: 'Lead not found' });
  res.json(lead);
});

module.exports = router;
