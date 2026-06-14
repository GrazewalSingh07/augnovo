const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { Bot } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

router.get('/', async (req, res) => {
  res.json(await Bot.find({ owner: req.user._id }).sort({ createdAt: -1 }));
});

router.post('/', async (req, res) => {
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ message: 'Bot name is required' });
  res.status(201).json(await Bot.create({ owner: req.user._id, name, description }));
});

router.get('/:id', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.id, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  res.json(bot);
});

router.put('/:id', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.id, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  const { name, description, theme } = req.body;
  if (name) bot.name = name;
  if (description !== undefined) bot.description = description;
  if (theme) bot.theme = { ...bot.theme.toObject(), ...theme };
  await bot.save();
  res.json(bot);
});

router.delete('/:id', async (req, res) => {
  const bot = await Bot.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  res.json({ message: 'Bot deleted' });
});

router.post('/:id/regenerate-key', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.id, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  bot.apiKey = uuidv4();
  await bot.save();
  res.json({ apiKey: bot.apiKey });
});

module.exports = router;
