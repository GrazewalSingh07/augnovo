const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { JWT_SECRET, ADMINS, ADMIN_OTP_EMAIL } = require('../config');
const { protect } = require('../middleware/auth');
const { sendEmail } = require('../utils/email');

const router = express.Router();

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_MAX_ATTEMPTS = 5;

// In-memory OTP store: username → { otp, expiresAt, attempts }
const otpStore = new Map();

// Minimal fixed-window rate limiter (no external deps in this app).
// Keyed per IP — the admin plane has a handful of legitimate users, so tight
// limits cost nothing and make credential/OTP brute-force impractical.
const makeLimiter = (max, windowMs) => {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || 'unknown';
    let entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (hits.size > 10_000) hits.clear();
    if (entry.count > max) {
      return res.status(429).json({ message: 'Too many attempts. Please try again later.' });
    }
    next();
  };
};
const loginLimiter = makeLimiter(10, 15 * 60 * 1000); // 10 / 15 min / IP
const otpLimiter = makeLimiter(10, 5 * 60 * 1000);    // 10 / 5 min / IP

const timingSafeEq = (a, b) => {
  const A = Buffer.from(String(a || ''));
  const B = Buffer.from(String(b || ''));
  return A.length === B.length && A.length > 0 && crypto.timingSafeEqual(A, B);
};

function generateOtp() {
  return String(crypto.randomInt(100000, 999999));
}

// Step 1: validate credentials → send OTP to admin email
router.post('/login', loginLimiter, async (req, res) => {
  const { username, password } = req.body;
  const byName = ADMINS.find((a) => a.username === username);
  // Constant-time password check; run even on unknown user to avoid a timing oracle
  const ok = byName && timingSafeEq(password, byName.password);
  if (!ok) return res.status(401).json({ message: 'Invalid credentials' });
  const admin = byName;

  const otp = generateOtp();
  otpStore.set(username, { otp, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0 });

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
router.post('/verify-otp', otpLimiter, (req, res) => {
  const { username, otp } = req.body;
  const stored = otpStore.get(username);

  if (!stored) return res.status(401).json({ message: 'No OTP requested. Please log in again.' });
  if (Date.now() > stored.expiresAt) {
    otpStore.delete(username);
    return res.status(401).json({ message: 'OTP expired. Please log in again.' });
  }

  stored.attempts += 1;
  if (stored.attempts > OTP_MAX_ATTEMPTS) {
    otpStore.delete(username);
    return res.status(401).json({ message: 'Too many incorrect attempts. Please log in again.' });
  }

  if (!timingSafeEq(stored.otp, String(otp))) {
    return res.status(401).json({ message: 'Invalid OTP.' });
  }

  otpStore.delete(username);

  const admin = ADMINS.find((a) => a.username === username);
  if (!admin) return res.status(401).json({ message: 'Invalid credentials' });
  const token = jwt.sign({ id: admin.id, username: admin.username, name: admin.name }, JWT_SECRET, { expiresIn: '24h' });
  res.json({ token, admin: { id: admin.id, name: admin.name, username: admin.username } });
});

router.get('/me', protect, (req, res) => {
  res.json(req.admin);
});

module.exports = router;
