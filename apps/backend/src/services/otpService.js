const crypto = require('crypto');
const { SESClient, SendEmailCommand } = require('@aws-sdk/client-ses');
const { Otp } = require('@augnovo/db');

const OTP_EXPIRY_MINUTES = 10;
const MAX_ATTEMPTS = 5;

// AWS SES client
const ses = new SESClient({
  region: process.env.AWS_SES_REGION || process.env.AWS_REGION || 'us-east-1',
  credentials: process.env.AWS_ACCESS_KEY_ID ? {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  } : undefined,
});

// Twilio client (lazy init)
let twilioClient = null;
const getTwilio = () => {
  if (!twilioClient && process.env.TWILIO_ACCOUNT_SID) {
    const twilio = require('twilio');
    twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  }
  return twilioClient;
};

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
  } else if (type === 'phone') {
    await sendSmsOtp(target, code);
  }

  return { message: `OTP sent to ${type === 'email' ? target : target.slice(-4).padStart(target.length, '*')}` };
};

const verifyOtp = async (target, code, purpose) => {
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

  const fromEmail = process.env.SES_FROM_EMAIL || 'noreply@augnovo.com';

  try {
    await ses.send(new SendEmailCommand({
      Source: fromEmail,
      Destination: { ToAddresses: [email] },
      Message: {
        Subject: { Data: subject },
        Body: { Html: { Data: body } },
      },
    }));
  } catch (err) {
    console.error('SES send failed:', err.message);
    // In dev, log the OTP instead of failing
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[DEV] OTP for ${email}: ${code}`);
      return;
    }
    throw Object.assign(new Error('Failed to send email'), { status: 500 });
  }
};

const sendSmsOtp = async (phone, code) => {
  const twilio = getTwilio();
  if (!twilio) {
    // In dev, log instead of failing
    console.log(`[DEV] SMS OTP for ${phone}: ${code}`);
    return;
  }

  try {
    await twilio.messages.create({
      body: `Your Augnovo verification code is: ${code}. Expires in ${OTP_EXPIRY_MINUTES} minutes.`,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: phone,
    });
  } catch (err) {
    console.error('Twilio send failed:', err.message);
    throw Object.assign(new Error('Failed to send SMS'), { status: 500 });
  }
};

module.exports = { sendOtp, verifyOtp };
