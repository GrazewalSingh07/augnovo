const express = require('express');
const rateLimit = require('express-rate-limit');
const widgetController = require('../controllers/widgetController');

const router = express.Router();

// Rate limiters per IP
const validateLimiter = rateLimit({
  windowMs: 60 * 1000,     // 1 minute
  max: 30,                  // 30 validate requests per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests. Please try again later.' },
});

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,     // 1 minute
  max: 20,                  // 20 chat messages per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many messages. Please slow down.' },
});

const leadLimiter = rateLimit({
  windowMs: 60 * 1000,     // 1 minute
  max: 5,                   // 5 lead submissions per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many submissions. Please try again later.' },
});

const otpLimiter = rateLimit({
  windowMs: 60 * 1000,     // 1 minute
  max: 5,                   // 5 OTP requests per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests. Please try again later.' },
});

router.post('/chat-auth/request', otpLimiter, widgetController.requestMagicLink);
router.post('/chat-auth/verify', otpLimiter, widgetController.verifyMagicLink);
router.post('/chat-auth/logout', widgetController.logoutChatSession);
router.post('/embed/validate', validateLimiter, widgetController.validateEmbed);
router.post('/:botId/chat', chatLimiter, widgetController.chat);
router.post('/:botId/lead', leadLimiter, widgetController.saveLead);
router.post('/:botId/feedback', leadLimiter, widgetController.submitFeedback);
router.get('/slug/:slug/config', validateLimiter, widgetController.getConfigBySlug);
router.get('/slug/:slug/manifest.webmanifest', validateLimiter, widgetController.getManifestBySlug);

module.exports = router;
