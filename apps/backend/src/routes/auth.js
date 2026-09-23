const express = require('express');
const rateLimit = require('express-rate-limit');
const { protect } = require('../middleware/auth');
const authController = require('../controllers/authController');
const otpService = require('../services/otpService');
const { User, Bot, Project, Message, Session, Lead, Document, Subscription, TokenUsage, TeamMember, TeamInvite } = require('@augnovo/db');
const { wrapController } = require('../utils/controllerWrapper');

const router = express.Router();

// OTP endpoints are the highest-risk auth surface — cheap to abuse and each
// call incurs SES/SMS cost. 3 requests per 60s per IP+email combo, returning
// a friendly 429 with retryAfterSeconds the client can render as a countdown.
const otpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 3,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${(req.body?.target || req.body?.email || '').toLowerCase()}`,
  handler: (req, res) => {
    const retryAfterSeconds = Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 1000);
    res.status(429).json({
      message: `Too many requests. Please wait ${retryAfterSeconds}s before requesting another code.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds,
    });
  },
});

// Separate bucket for the CONSUME endpoints (verify-otp, reset-password):
// they must not share otpLimiter's 3/60s send budget, or a resend + one
// mistype would 429 the correct code. Wide enough for honest mistypes
// (otpService already caps 5 wrong guesses per code), tight enough to brake
// cross-target brute-force.
const otpConsumeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${(req.body?.target || req.body?.email || '').toLowerCase()}`,
  handler: (req, res) => {
    const retryAfterSeconds = Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 1000);
    res.status(429).json({
      message: `Too many attempts. Please wait ${Math.ceil(retryAfterSeconds / 60)} minute(s) and try again.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds,
    });
  },
});

// Login is worth rate-limiting too — protects against credential-stuffing.
// Slightly more permissive than OTP since legit users mistype passwords.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${(req.body?.email || '').toLowerCase()}`,
  handler: (req, res) => {
    const retryAfterSeconds = Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 1000);
    res.status(429).json({
      message: `Too many login attempts. Please wait ${Math.ceil(retryAfterSeconds / 60)} minute(s) and try again.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds,
    });
  },
});

// Enumeration/abuse brake for unauthenticated account endpoints
const accountProbeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many requests. Please try again later.' },
});

// Lightweight email availability check — called on blur before sending OTP
router.post('/check-email', accountProbeLimiter, wrapController('auth', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ message: 'Email is required' });
  const { User } = require('@augnovo/db');
  const exists = await User.exists({ email: email.trim().toLowerCase() });
  if (exists) return res.status(409).json({ message: 'An account with this email already exists.' });
  res.json({ available: true });
}));

router.post('/register', accountProbeLimiter, authController.register);
router.post('/login', loginLimiter, authController.login);
router.get('/me', protect, authController.getMe);
router.put('/profile', protect, authController.updateProfile);
router.post('/change-password', protect, authController.changePassword);
router.post('/onboarding-complete', protect, authController.completeOnboarding);
router.post('/profile-setup', protect, wrapController('auth', async (req, res) => {
  const { accountType, orgName, orgLogo, orgWebsite, orgAccentColor, orgDescription } = req.body;
  const user = await User.findById(req.user._id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  if (accountType) user.accountType = accountType;
  if (orgName !== undefined) user.orgName = orgName;
  if (orgLogo !== undefined) user.orgLogo = orgLogo;
  if (orgWebsite !== undefined) user.orgWebsite = orgWebsite;
  if (orgAccentColor !== undefined) user.orgAccentColor = orgAccentColor;
  if (orgDescription !== undefined) user.orgDescription = orgDescription;
  user.profileSetupCompleted = true;
  await user.save();
  res.json({ profileSetupCompleted: true, accountType: user.accountType, orgName: user.orgName });
}));

// DELETE /auth/account — permanently wipes the user and all their data
router.delete('/account', protect, wrapController('auth', async (req, res) => {
  const userId = req.user._id;

  // Collect all bots owned by this user
  const botIds = await Bot.distinct('_id', { owner: userId });

  // Cascade delete all user data in parallel
  await Promise.all([
    Message.deleteMany({ bot: { $in: botIds } }),
    Session.deleteMany({ bot: { $in: botIds } }),
    Lead.deleteMany({ bot: { $in: botIds } }),
    Document.deleteMany({ bot: { $in: botIds } }),
    TeamMember.deleteMany({ user: userId }),
    TeamInvite.deleteMany({ invitedBy: userId }),
    TokenUsage.deleteMany({ user: userId }),
    Subscription.deleteMany({ user: userId }),
    Bot.deleteMany({ owner: userId }),
    Project.deleteMany({ owner: userId }),
  ]);

  await User.deleteOne({ _id: userId });
  res.json({ message: 'Account deleted' });
}));

// Send OTP
router.post('/send-otp', otpLimiter, wrapController('auth', async (req, res) => {
  const { target, type, purpose } = req.body;
  if (!target || !type || !purpose) return res.status(400).json({ message: 'target, type, and purpose are required' });

  // For registration, block OTP if email is already taken — no point sending a code
  // that will fail at the register step anyway.
  if (purpose === 'register' && type === 'email') {
    const existing = await User.findOne({ email: target.toLowerCase() }).lean();
    if (existing) return res.status(409).json({ message: 'An account with this email already exists. Log in instead.' });
  }

  const result = await otpService.sendOtp(target, type, purpose);
  res.json(result);
}));

// Verify OTP — the consume endpoints are the ones a brute-forcer actually
// hits (per-OTP attempt caps don't brake guessing spread across targets).
router.post('/verify-otp', otpConsumeLimiter, wrapController('auth', async (req, res) => {
  const { target, code, purpose } = req.body;
  if (!target || !code || !purpose) return res.status(400).json({ message: 'target, code, and purpose are required' });
  await otpService.verifyOtp(target, code, purpose);
  res.json({ verified: true });
}));

// Forgot password — send OTP (rate-limited too)
router.post('/forgot-password', otpLimiter, wrapController('auth', async (req, res) => {
  const { email } = req.body;
  if (!email || typeof email !== 'string') return res.status(400).json({ message: 'Email is required' });
  // Neutral response either way — no account-existence oracle
  const user = await User.findOne({ email: email.toLowerCase() });
  if (user) {
    await otpService.sendOtp(email.toLowerCase(), 'email', 'reset-password');
  }
  res.json({ message: 'If an account exists for this email, a reset code has been sent.' });
}));

// Reset password — verify OTP + set new password
router.post('/reset-password', otpConsumeLimiter, wrapController('auth', async (req, res) => {
  const { email, code, newPassword } = req.body;
  if (!email || !code || !newPassword) return res.status(400).json({ message: 'email, code, and newPassword are required' });
  if (String(newPassword).length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });
  await otpService.verifyOtp(email.toLowerCase(), code, 'reset-password');
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) return res.status(404).json({ message: 'User not found' });
  user.password = newPassword;
  await user.save();
  res.json({ message: 'Password reset successfully' });
}));

module.exports = router;
