const express = require('express');
const { TokenUsage, Subscription } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { requireFeature, requireQuota } = require('../middleware/entitlements');
const projectController = require('../controllers/projectController');
const projectService = require('../services/projectService');
const { monthlyWindowStart } = require('../utils/billingPeriod');

const router = express.Router();
router.use(protect);

router.get('/stats', projectController.getStats);
router.get('/', projectController.list);
router.post('/', requireQuota('projects', 1), projectController.create);
router.get('/:id', projectController.getById);
router.get('/:id/delete-impact', projectController.getDeleteImpact);
router.put('/:id', projectController.update);
router.delete('/:id', projectController.remove);

router.post('/:id/domain', requireFeature('customDomain'), projectController.setDomain);
router.delete('/:id/domain', projectController.removeDomainFromProject);
router.get('/:id/bots', projectController.listBots);
router.post('/:id/bots', requireQuota('bots', 1), projectController.createBot);

router.post('/:projectId/bots/:botId/domains', projectController.addDomain);
router.delete('/:projectId/bots/:botId/domains/:domainId', projectController.removeDomain);
router.put('/:projectId/bots/:botId', projectController.updateBot);
router.delete('/:projectId/bots/:botId', projectController.deleteBot);
router.post('/:projectId/bots/:botId/regenerate-key', projectController.regenerateKey);

// Project token usage
router.get('/:id/token-usage', async (req, res) => {
  await projectService.getById(req.params.id, req.user._id); // ownership check (404s otherwise)

  // Billing-anchored window, same as portal usage and credit enforcement —
  // the owner's meter and the client's portal must agree on the numbers.
  const sub = await Subscription.findOne({
    user: req.user._id,
    status: { $in: ['active', 'trialing', 'past_due'] },
  }).lean();
  const windowStart = monthlyWindowStart(sub);

  const projectId = require('mongoose').Types.ObjectId.createFromHexString(req.params.id);
  const [total, perBot] = await Promise.all([
    TokenUsage.aggregate([
      { $match: { project: projectId, createdAt: { $gte: windowStart } } },
      { $group: { _id: null, input: { $sum: '$inputTokens' }, output: { $sum: '$outputTokens' }, total: { $sum: '$totalTokens' }, credits: { $sum: '$credits' }, requests: { $sum: 1 } } },
    ]),
    TokenUsage.aggregate([
      { $match: { project: projectId, createdAt: { $gte: windowStart } } },
      { $group: { _id: '$bot', total: { $sum: '$totalTokens' }, credits: { $sum: '$credits' }, requests: { $sum: 1 } } },
      { $sort: { total: -1 } },
      { $lookup: { from: 'bots', localField: '_id', foreignField: '_id', as: 'bot' } },
      { $unwind: { path: '$bot', preserveNullAndEmptyArrays: true } },
      { $project: { total: 1, credits: 1, requests: 1, botName: '$bot.name' } },
    ]),
  ]);
  res.json({ windowStart, month: total[0] || { input: 0, output: 0, total: 0, credits: 0, requests: 0 }, perBot });
});

module.exports = router;
