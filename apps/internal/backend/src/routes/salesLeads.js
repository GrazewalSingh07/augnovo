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
  // Only workflow fields are editable — identity fields come from the inquiry
  const updates = {};
  if (req.body.status !== undefined) updates.status = req.body.status;
  if (req.body.notes !== undefined) updates.notes = req.body.notes;
  const lead = await SalesLead.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
  if (!lead) return res.status(404).json({ message: 'Lead not found' });
  res.json(lead);
});

module.exports = router;
