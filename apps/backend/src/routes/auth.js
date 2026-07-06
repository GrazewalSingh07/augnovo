const express = require('express');
const { protect } = require('../middleware/auth');
const authController = require('../controllers/authController');
const otpService = require('../services/otpService');
const { User } = require('@augnovo/db');
const { wrapController } = require('../utils/controllerWrapper');

const router = express.Router();

router.post('/register', authController.register);
router.post('/login', authController.login);
router.get('/me', protect, authController.getMe);
router.put('/profile', protect, authController.updateProfile);
router.post('/change-password', protect, authController.changePassword);

// Send OTP
router.post('/send-otp', wrapController('auth', async (req, res) => {
  const { target, type, purpose } = req.body;
  if (!target || !type || !purpose) return res.status(400).json({ message: 'target, type, and purpose are required' });
  const result = await otpService.sendOtp(target, type, purpose);
  res.json(result);
}));

// Verify OTP
router.post('/verify-otp', wrapController('auth', async (req, res) => {
  const { target, code, purpose } = req.body;
  if (!target || !code || !purpose) return res.status(400).json({ message: 'target, code, and purpose are required' });
  await otpService.verifyOtp(target, code, purpose);
  res.json({ verified: true });
}));

// Forgot password — send OTP
router.post('/forgot-password', wrapController('auth', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ message: 'Email is required' });
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) return res.status(404).json({ message: 'No account found with this email' });
  const result = await otpService.sendOtp(email.toLowerCase(), 'email', 'reset-password');
  res.json(result);
}));

// Reset password — verify OTP + set new password
router.post('/reset-password', wrapController('auth', async (req, res) => {
  const { email, code, newPassword } = req.body;
  if (!email || !code || !newPassword) return res.status(400).json({ message: 'email, code, and newPassword are required' });
  await otpService.verifyOtp(email.toLowerCase(), code, 'reset-password');
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) return res.status(404).json({ message: 'User not found' });
  user.password = newPassword;
  await user.save();
  res.json({ message: 'Password reset successfully' });
}));

module.exports = router;
