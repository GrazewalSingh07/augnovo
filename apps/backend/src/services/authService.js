const jwt = require('jsonwebtoken');
const { User, Plan, Subscription } = require('@augnovo/db');
const { JWT_SECRET } = require('../config');
const V = require('../utils/validate');
const otpService = require('./otpService');
const { DELETED_EMAIL_MESSAGE, DEACTIVATED_EMAIL_MESSAGE, reactivateAccount } = require('./accountDeletionService');
const { sendBrandedEmail, escapeHtml } = require('../utils/email');

const ADMIN_EMAIL = 'augnovo.com@gmail.com';

// Free/personal email providers — domain collision check is skipped for these.
const PUBLIC_EMAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.in', 'yahoo.co.uk',
  'hotmail.com', 'hotmail.in', 'hotmail.co.uk', 'outlook.com', 'outlook.in',
  'live.com', 'msn.com', 'aol.com', 'icloud.com', 'me.com', 'mac.com',
  'protonmail.com', 'proton.me', 'yandex.com', 'yandex.ru', 'mail.com',
  'zoho.com', 'gmx.com', 'gmx.net', 'rediffmail.com', 'tutanota.com',
]);

const DEFAULT_EXPIRY = '30d';
const REMEMBERED_EXPIRY = '90d';

const signToken = (id, expiresIn = DEFAULT_EXPIRY) =>
  jwt.sign({ id }, JWT_SECRET, { expiresIn });

/**
 * Registration is a two-step flow. Step 1 (send-otp) happens on /auth/send-otp
 * with purpose='register'. Step 2 lands here — we require the OTP code so
 * we only create an account for an email address the user actually controls.
 */
const register = async ({ name, email, phone, password, otp }) => {
  name = V.str(name, 'Name', { max: 80, min: 2, required: true });
  phone = V.phone(phone, 'Phone') || '';
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    const err = new Error('Password must be 8 to 128 characters');
    err.status = 400;
    throw err;
  }
  const normalizedEmail = V.email(email, 'Email', { required: true });
  if (!normalizedEmail) {
    const err = new Error('Email is required');
    err.status = 400;
    throw err;
  }
  if (!otp) {
    const err = new Error('Email verification code is required');
    err.status = 400;
    throw err;
  }
  const existing = await User.findOne({ email: normalizedEmail }).select('deletedAt deactivatedAt').lean();
  if (existing) {
    // A deleted account keeps its email on purpose — the address is retired
    // for good. A deactivated one just needs its owner to log in again.
    const message = existing.deletedAt ? DELETED_EMAIL_MESSAGE
      : existing.deactivatedAt ? DEACTIVATED_EMAIL_MESSAGE
      : 'Email already registered';
    const err = new Error(message);
    err.status = existing.deletedAt || existing.deactivatedAt ? 409 : 400;
    throw err;
  }

  // Block registration when another account already uses the same company domain.
  // This prevents teams from accidentally splitting across multiple accounts.
  const domain = normalizedEmail.split('@')[1];
  if (domain && !PUBLIC_EMAIL_DOMAINS.has(domain)) {
    const escapedDomain = domain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // full regex escape — the domain is attacker-typed
    const domainTaken = await User.exists({ email: { $regex: `@${escapedDomain}$`, $options: 'i' }, deletedAt: null });
    if (domainTaken) {
      const err = new Error(
        `An account already exists for ${domain}. Ask your team admin to invite you to the existing account instead of creating a new one.`
      );
      err.status = 409;
      throw err;
    }
  }

  // Throws if OTP is invalid / expired — surfaces a 400 to the client.
  await otpService.verifyOtp(normalizedEmail, otp, 'register');

  const user = await User.create({
    name,
    email: normalizedEmail,
    phone: phone || '',
    password,
    emailVerified: true,
  });

  // Auto-assign free plan
  const freePlan = await Plan.findOne({ isFree: true, isActive: true });
  if (freePlan) {
    await Subscription.create({ user: user._id, plan: freePlan._id, status: 'active' });
  }

  // Notify admin of new signup — fire and forget
  sendBrandedEmail({
    to: ADMIN_EMAIL,
    subject: `🎉 New user signed up — ${user.name}`,
    heading: 'New Augnovo signup',
    intro: `<strong>${escapeHtml(user.name)}</strong> just created an Augnovo account.`,
    bodyHtml: `
      <p style="margin:0 0 6px;">Email: ${escapeHtml(user.email)}</p>
      ${user.phone ? `<p style="margin:0 0 6px;">Phone: ${escapeHtml(user.phone)}</p>` : ''}
      <p style="margin:0;">Time: ${new Date().toUTCString()}</p>`,
    footerNote: 'Internal notification — new user registration.',
  }).catch(e => console.error('[signup-email] admin notify failed:', e.message));

  return {
    token: signToken(user._id),
    user: { id: user._id, name: user.name, email: user.email, phone: user.phone, onboardingCompleted: false },
  };
};

const login = async ({ email, password, rememberMe }) => {
  const user = await User.findOne({ email: (email || '').toLowerCase() });
  if (user?.deletedAt) {
    const err = new Error('This account has been deleted and can no longer be used.');
    err.status = 401;
    throw err;
  }
  if (!user || !(await user.matchPassword(password))) {
    const err = new Error('Invalid credentials');
    err.status = 401;
    throw err;
  }
  // A deactivated owner signing in is the reactivation: everything they
  // built is still there and starts serving again the moment this returns.
  let reactivated = false;
  if (user.deactivatedAt) {
    await reactivateAccount(user);
    reactivated = true;
  }
  const expiresIn = rememberMe ? REMEMBERED_EXPIRY : DEFAULT_EXPIRY;
  return {
    token: signToken(user._id, expiresIn),
    user: { id: user._id, name: user.name, email: user.email, phone: user.phone, onboardingCompleted: !!user.onboardingCompleted },
    reactivated,
  };
};

const getMe = async (userId) => {
  const user = await User.findById(userId).select('-password');
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    onboardingCompleted:   !!user.onboardingCompleted,
    profileSetupCompleted: !!user.profileSetupCompleted,
    accountType:    user.accountType || 'individual',
    orgName:        user.orgName || '',
    orgLogo:        user.orgLogo || '',
    orgWebsite:     user.orgWebsite || '',
    orgAccentColor: user.orgAccentColor || '',
    orgDescription: user.orgDescription || '',
  };
};

const completeOnboarding = async (userId) => {
  await User.updateOne({ _id: userId }, { $set: { onboardingCompleted: true } });
  return { onboardingCompleted: true };
};

const updateProfile = async (userId, { name, phone, accountType, orgName, orgLogo, orgWebsite, orgAccentColor, orgDescription }) => {
  const user = await User.findById(userId);
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  // Name and email are fixed after sign-up (the UI disables them); phone and
  // organisation details are editable within limits.
  if (phone !== undefined) user.phone = V.phone(phone, 'Phone') || '';
  if (accountType !== undefined) user.accountType = V.oneOf(accountType, 'Account type', ['individual', 'organisation']);
  if (orgName !== undefined) user.orgName = V.str(orgName, 'Organisation name', { max: 80 });
  if (orgLogo !== undefined) user.orgLogo = V.imageRef(orgLogo, 'Logo');
  if (orgWebsite !== undefined) user.orgWebsite = V.url(orgWebsite, 'Website');
  if (orgAccentColor !== undefined) user.orgAccentColor = V.hexColor(orgAccentColor, 'Accent colour');
  if (orgDescription !== undefined) user.orgDescription = V.str(orgDescription, 'Description', { max: 300, multiline: true });
  void name;
  await user.save();
  return {
    id: user._id, name: user.name, email: user.email, phone: user.phone,
    accountType: user.accountType, orgName: user.orgName, orgLogo: user.orgLogo,
    orgWebsite: user.orgWebsite, orgAccentColor: user.orgAccentColor, orgDescription: user.orgDescription,
  };
};

const changePassword = async (userId, { currentPassword, newPassword }) => {
  const user = await User.findById(userId);
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  const isMatch = await user.matchPassword(currentPassword);
  if (!isMatch) {
    const err = new Error('Current password is incorrect');
    err.status = 400;
    throw err;
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    const err = new Error('New password must be at least 8 characters');
    err.status = 400;
    throw err;
  }
  if (await user.matchPassword(newPassword)) {
    const err = new Error('New password must be different from your current password');
    err.status = 400;
    throw err;
  }
  user.password = newPassword;
  await user.save();
  return { message: 'Password updated successfully' };
};

module.exports = { register, login, getMe, updateProfile, changePassword, completeOnboarding };
