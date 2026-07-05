const express = require('express');
const { TokenUsage } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const botController = require('../controllers/botController');

const router = express.Router();
router.use(protect);

router.get('/', botController.list);
router.post('/', botController.create);
router.get('/:id', botController.getById);
router.put('/:id', botController.update);
router.delete('/:id', botController.remove);
router.post('/:id/regenerate-key', botController.regenerateKey);
router.get('/:id/leads', botController.getLeads);
router.get('/:id/sessions', botController.getSessions);
router.put('/:id/sessions/:sessionId', botController.updateSession);
router.post('/:id/sessions/:sessionId/summary', botController.generateSummary);
router.post('/:id/domains', botController.addDomain);
router.delete('/:id/domains/:domainId', botController.removeDomain);

// Bot token usage
router.get('/:id/token-usage', async (req, res) => {
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const usage = await TokenUsage.aggregate([
    { $match: { bot: require('mongoose').Types.ObjectId.createFromHexString(req.params.id), createdAt: { $gte: monthStart } } },
    { $group: { _id: null, input: { $sum: '$inputTokens' }, output: { $sum: '$outputTokens' }, total: { $sum: '$totalTokens' }, requests: { $sum: 1 } } },
  ]);
  res.json(usage[0] || { input: 0, output: 0, total: 0, requests: 0 });
});

module.exports = router;
