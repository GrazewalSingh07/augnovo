const express = require('express');
const widgetController = require('../controllers/widgetController');

const router = express.Router();

router.post('/embed/validate', widgetController.validateEmbed);
router.post('/:botId/chat', widgetController.chat);
router.post('/:botId/lead', widgetController.saveLead);
router.get('/slug/:slug/config', widgetController.getConfigBySlug);

module.exports = router;
