const crypto = require('crypto');
const { sendBrandedEmail } = require('../utils/email');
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

  // Atomic consume: matches only a correct code with attempt budget left,
  // and deletes it in the same operation — a code can be redeemed once.
  const valid = await Otp.findOneAndDelete({
    target, purpose, code,
    expiresAt: { $gt: new Date() },
    attempts: { $lt: MAX_ATTEMPTS },
  });
  if (valid) return true;

  // Wrong code (or exhausted OTP): burn an attempt atomically. The old
  // `otp.attempts += 1; save()` let parallel guesses all read attempts=0,
  // so MAX_ATTEMPTS never tripped under concurrent brute-force.
  const otp = await Otp.findOneAndUpdate(
    { target, purpose, expiresAt: { $gt: new Date() } },
    { $inc: { attempts: 1 } },
    { new: true },
  );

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

  const err = new Error('Invalid OTP');
  err.status = 400;
  throw err;
};

const sendEmailOtp = async (email, code, purpose) => {
  const isRegister = purpose === 'register';
  // Portal clients reset from their client portal, not the Augnovo dashboard
  const isClient = purpose === 'client-reset';
  const subject = isRegister ? 'Verify your Augnovo account' : isClient ? 'Reset your client portal password' : 'Reset your Augnovo password';

  try {
    await sendBrandedEmail({
      to: email,
      subject,
      preheader: `${code} is your Augnovo verification code. It expires in ${OTP_EXPIRY_MINUTES} minutes.`,
      heading: isRegister ? 'Confirm your email address' : 'Reset your password',
      intro: isRegister
        ? 'Enter this code in the Augnovo sign-up window to finish creating your account.'
        : isClient
          ? 'Enter this code on the client portal login page to set a new password.'
          : 'Enter this code in the Augnovo app to reset your password.',
      code,
      codeNote: `Valid for ${OTP_EXPIRY_MINUTES} minutes`,
      footerNote: 'You received this email because a verification code was requested for this address on Augnovo. If you didn\'t request it, you can safely ignore this email.',
    });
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
