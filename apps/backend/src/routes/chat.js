const express = require('express');
const rateLimit = require('express-rate-limit');
const { protect } = require('../middleware/auth');
const chatController = require('../controllers/chatController');
const { checkTokenLimit, checkProjectCreditLimit } = require('../services/widgetService');
const { Bot } = require('@augnovo/db');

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
    // Per-project credit allocation applies to the dashboard path too — the
    // widget path already enforced it, so a project at its cap could still
    // burn credits from the owner's dashboard. Owner-scoped on purpose:
    // without it this check leaked other tenants' quota state on public bot
    // ids (non-owners fall through to the controller's 404).
    const bot = await Bot.findOne({ _id: req.params.botId, owner: req.user._id, deletedAt: null }).select('project owner').lean();
    let projCheck = { allowed: true };
    if (bot) {
      projCheck = await checkProjectCreditLimit(bot);
      if (!projCheck.allowed) {
        return res.status(402).json({
          message: "This project's monthly credit allocation is used up.",
          code: 'PROJECT_LIMIT_EXCEEDED',
          feature: 'credits',
        });
      }
    }
    // Reused by the budget reservation so the same queries are not repeated.
    req.creditChecks = { tokenCheck: check, projectCheck: projCheck };
  } catch (e) {
    return next(e);
  }
  return chatController.chat(req, res, next);
});
router.get('/:botId/chat/history', chatController.history);

module.exports = router;
