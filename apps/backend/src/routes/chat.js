const express = require('express');
const rateLimit = require('express-rate-limit');
const { protect } = require('../middleware/auth');
const chatController = require('../controllers/chatController');
const { checkTokenLimit } = require('../services/widgetService');

const router = express.Router();
router.use(protect);

// Dashboard chat burns real LLM tokens — cap the rate per user and enforce
// the same credit ceiling as the widget path (it was previously unmetered).
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?._id || req.ip),
  message: { message: 'Too many messages. Please slow down.' },
});

router.post('/:botId/chat', chatLimiter, async (req, res, next) => {
  try {
    const check = await checkTokenLimit(req.user._id);
    if (!check.allowed) {
      return res.status(402).json({
        message: 'Your monthly AI credits are used up. Top up or upgrade to keep chatting.',
        code: 'PLAN_LIMIT_EXCEEDED',
        feature: 'credits',
      });
    }
  } catch (e) {
    return next(e);
  }
  return chatController.chat(req, res, next);
});
router.get('/:botId/chat/history', chatController.history);

module.exports = router;
