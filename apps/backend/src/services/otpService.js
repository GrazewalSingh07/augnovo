const crypto = require('crypto');
const { sendEmail } = require('../utils/email');
const { Otp } = require('@augnovo/db');

const OTP_EXPIRY_MINUTES = 10;
const MAX_ATTEMPTS = 5;

const generateCode = () => {
  return crypto.randomInt(100000, 999999).toString();
};

const sendOtp = async (target, type, purpose) => {
  // Rate limit: max 1 OTP per target per minute
  const recentOtp = await Otp.findOne({ target, purpose, createdAt: { $gte: new Date(Date.now() - 60000) } });
  if (recentOtp) {
    const err = new Error('Please wait before requesting another OTP');
    err.status = 429;
    throw err;
  }

  // Delete old OTPs for this target+purpose
  await Otp.deleteMany({ target, purpose });

  const code = generateCode();
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

  await Otp.create({ target, code, type, purpose, expiresAt });

  if (type === 'email') {
    await sendEmailOtp(target, code, purpose);
  } else {
    throw Object.assign(new Error('Only email OTP is supported'), { status: 400 });
  }

  return { message: `OTP sent to ${type === 'email' ? target : target.slice(-4).padStart(target.length, '*')}` };
};

const verifyOtp = async (target, code, purpose) => {
  // Coerce to strings — a smuggled query object ({"$gt":""}) must never be
  // able to select someone else's OTP document.
  target = String(target || '').toLowerCase().trim();
  code = String(code || '').trim();
  const otp = await Otp.findOne({ target, purpose, expiresAt: { $gt: new Date() } });

  if (!otp) {
    const err = new Error('OTP expired or not found. Please request a new one.');
    err.status = 400;
    throw err;
  }

  if (otp.attempts >= MAX_ATTEMPTS) {
    await Otp.deleteOne({ _id: otp._id });
    const err = new Error('Too many attempts. Please request a new OTP.');
    err.status = 429;
    throw err;
  }

  if (otp.code !== code) {
    otp.attempts += 1;
    await otp.save();
    const err = new Error('Invalid OTP');
    err.status = 400;
    throw err;
  }

  // Valid — delete the OTP
  await Otp.deleteOne({ _id: otp._id });
  return true;
};

const sendEmailOtp = async (email, code, purpose) => {
  const subject = purpose === 'register' ? 'Verify your Augnovo account' : 'Reset your Augnovo password';
  const body = `
    <div style="font-family: system-ui, sans-serif; max-width: 400px; margin: 0 auto; padding: 40px 20px;">
      <h2 style="color: #1a1a2e; margin-bottom: 8px;">${purpose === 'register' ? 'Verify your email' : 'Reset your password'}</h2>
      <p style="color: #666; font-size: 14px; margin-bottom: 24px;">Use the code below to ${purpose === 'register' ? 'complete your registration' : 'reset your password'}. It expires in ${OTP_EXPIRY_MINUTES} minutes.</p>
      <div style="background: #f5f5f5; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 24px;">
        <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #1a1a2e;">${code}</span>
      </div>
      <p style="color: #999; font-size: 12px;">If you didn't request this, you can safely ignore this email.</p>
    </div>
  `;

  try {
    await sendEmail({ to: email, subject, html: body });
  } catch (err) {
    // In dev, log the OTP instead of failing
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[DEV] OTP for ${email}: ${code}`);
      return;
    }
    throw Object.assign(new Error('Failed to send email'), { status: 500 });
  }
};


module.exports = { sendOtp, verifyOtp };
