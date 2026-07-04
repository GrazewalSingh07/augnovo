const express = require('express');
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

module.exports = router;
