const express = require('express');
const rateLimit = require('express-rate-limit');
const { protect } = require('../middleware/auth');
const authController = require('../controllers/authController');
const otpService = require('../services/otpService');
const { User } = require('@augnovo/db');
const { deactivateAccount, DELETED_EMAIL_MESSAGE, DEACTIVATED_EMAIL_MESSAGE } = require('../services/accountDeletionService');

const takenMessage = (existing, fallback) =>
  existing.deletedAt ? DELETED_EMAIL_MESSAGE : existing.deactivatedAt ? DEACTIVATED_EMAIL_MESSAGE : fallback;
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
  const existing = await User.findOne({ email: email.trim().toLowerCase() }).select('deletedAt deactivatedAt').lean();
  if (existing) return res.status(409).json({ message: takenMessage(existing, 'An account with this email already exists.') });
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
  const V = require('../utils/validate');
  if (accountType) user.accountType = V.oneOf(accountType, 'Account type', ['individual', 'organisation']);
  if (orgName !== undefined) user.orgName = V.str(orgName, 'Organisation name', { max: 80 });
  if (orgLogo !== undefined) user.orgLogo = V.imageRef(orgLogo, 'Logo');
  if (orgWebsite !== undefined) user.orgWebsite = V.url(orgWebsite, 'Website');
  if (orgAccentColor !== undefined) user.orgAccentColor = V.hexColor(orgAccentColor, 'Accent colour');
  if (orgDescription !== undefined) user.orgDescription = V.str(orgDescription, 'Description', { max: 300, multiline: true });
  user.profileSetupCompleted = true;
  await user.save();
  res.json({ profileSetupCompleted: true, accountType: user.accountType, orgName: user.orgName });
}));

// DELETE /auth/account — DEACTIVATES the account: bots and portals stop
// serving, the subscription stops renewing, and every piece of data stays so
// logging in again brings it all back (see accountDeletionService).
router.delete('/account', protect, wrapController('auth', async (req, res) => {
  // A leaked bearer token must not be enough to take the account offline.
  const user = await User.findById(req.user._id).select('+password password');
  const pw = req.body?.currentPassword;
  if (!user || typeof pw !== 'string' || !pw.trim()) {
    return res.status(400).json({ message: 'Enter your current password to deactivate the account' });
  }
  if (!(await user.matchPassword(pw))) {
    return res.status(401).json({ message: 'Wrong password. Check it and try again.' });
  }
  await deactivateAccount(req.user._id);
  res.json({ message: 'Account deactivated. Log in again at any time to reactivate it.' });
}));

// Send OTP
router.post('/send-otp', otpLimiter, wrapController('auth', async (req, res) => {
  const { target, type, purpose } = req.body;
  if (typeof target !== 'string' || !target || !type || !purpose) return res.status(400).json({ message: 'target, type, and purpose are required' });
  // Password resets have their own endpoint with neutral responses; this
  // one only ever sends sign-up codes (and only by email).
  if (!['register', 'verify'].includes(purpose) || type !== 'email') return res.status(400).json({ message: 'Unsupported OTP purpose' });
  try { require('../utils/validate').email(target, 'Email', { required: true }); } catch (e) { return res.status(400).json({ message: e.message }); }

  // For registration, block OTP if email is already taken — no point sending a code
  // that will fail at the register step anyway.
  if (purpose === 'register' && type === 'email') {
    const existing = await User.findOne({ email: target.toLowerCase() }).select('deletedAt deactivatedAt').lean();
    if (existing) return res.status(409).json({ message: takenMessage(existing, 'An account with this email already exists. Log in instead.') });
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
  const user = await User.findOne({ email: email.toLowerCase(), deletedAt: null });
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
  const user = await User.findOne({ email: email.toLowerCase(), deletedAt: null });
  if (!user) return res.status(404).json({ message: 'User not found' });
  user.password = newPassword;
  await user.save();
  res.json({ message: 'Password reset successfully' });
}));

module.exports = router;
