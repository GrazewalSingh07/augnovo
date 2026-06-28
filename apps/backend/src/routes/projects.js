const express = require('express');
const { protect } = require('../middleware/auth');
const projectController = require('../controllers/projectController');

const router = express.Router();
router.use(protect);

router.get('/stats', projectController.getStats);
router.get('/', projectController.list);
router.post('/', projectController.create);
router.get('/:id', projectController.getById);
router.put('/:id', projectController.update);
router.delete('/:id', projectController.remove);

router.post('/:id/domain', projectController.setDomain);
router.delete('/:id/domain', projectController.removeDomainFromProject);
router.get('/:id/bots', projectController.listBots);
router.post('/:id/bots', projectController.createBot);

router.post('/:projectId/bots/:botId/domains', projectController.addDomain);
router.delete('/:projectId/bots/:botId/domains/:domainId', projectController.removeDomain);
router.put('/:projectId/bots/:botId', projectController.updateBot);
router.delete('/:projectId/bots/:botId', projectController.deleteBot);
router.post('/:projectId/bots/:botId/regenerate-key', projectController.regenerateKey);

module.exports = router;
