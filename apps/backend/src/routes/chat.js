const express = require('express');
const { protect } = require('../middleware/auth');
const chatController = require('../controllers/chatController');

const router = express.Router();
router.use(protect);

router.post('/:botId/chat', chatController.chat);
router.get('/:botId/chat/history', chatController.history);

module.exports = router;
