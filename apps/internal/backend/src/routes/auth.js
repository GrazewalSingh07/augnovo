const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { JWT_SECRET, ADMINS } = require('../config');
const { protect } = require('../middleware/auth');
const { sendEmail } = require('../utils/email');

const router = express.Router();

const ADMIN_OTP_EMAIL = 'augnovo.com@gmail.com';
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes

// In-memory OTP store: username → { otp, expiresAt }
const otpStore = new Map();

function generateOtp() {
  return String(crypto.randomInt(100000, 999999));
}

// Step 1: validate credentials → send OTP to admin email
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  const admin = ADMINS.find(a => a.username === username && a.password === password);
  if (!admin) return res.status(401).json({ message: 'Invalid credentials' });

  const otp = generateOtp();
  otpStore.set(username, { otp, expiresAt: Date.now() + OTP_TTL_MS });

  await sendEmail({
    to: ADMIN_OTP_EMAIL,
    subject: `Heimdall OTP: ${otp}`,
    html: `
      <div style="font-family:monospace;background:#0a0a14;color:#fff;padding:32px;border-radius:12px;max-width:400px">
        <h2 style="margin:0 0 16px;color:#818cf8">Augnovo Internal Login</h2>
        <p style="color:#94a3b8;margin:0 0 8px">Your one-time password is:</p>
        <div style="font-size:36px;font-weight:bold;letter-spacing:8px;color:#fff;margin:16px 0">${otp}</div>
        <p style="color:#64748b;font-size:12px;margin:0">Expires in 5 minutes. Do not share this code.</p>
      </div>
    `,
  });

  res.json({ otpSent: true });
});

// Step 2: validate OTP → issue JWT
router.post('/verify-otp', (req, res) => {
  const { username, otp } = req.body;
  const stored = otpStore.get(username);

  if (!stored) return res.status(401).json({ message: 'No OTP requested. Please log in again.' });
  if (Date.now() > stored.expiresAt) {
    otpStore.delete(username);
    return res.status(401).json({ message: 'OTP expired. Please log in again.' });
  }
  if (stored.otp !== String(otp)) return res.status(401).json({ message: 'Invalid OTP.' });

  otpStore.delete(username);

  const admin = ADMINS.find(a => a.username === username);
  const token = jwt.sign({ id: admin.id, username: admin.username, name: admin.name }, JWT_SECRET, { expiresIn: '24h' });
  res.json({ token, admin: { id: admin.id, name: admin.name, username: admin.username } });
});

router.get('/me', protect, (req, res) => {
  res.json(req.admin);
});

module.exports = router;
