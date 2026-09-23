const express = require('express');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const { ClientAccount, ClientInvite, PortalLink, Project, User } = require('@augnovo/db');
const otpService = require('../services/otpService');
const { protect } = require('../middleware/auth');
const { requireFeature } = require('../middleware/entitlements');
const { clientProtect } = require('../middleware/clientAuth');
const { sendBrandedEmail, escapeHtml } = require('../utils/email');
const { CLIENT_JWT_SECRET, DASHBOARD_URL } = require('../config');

const router = express.Router();

const signClientToken = (id) => jwt.sign({ id, type: 'client' }, CLIENT_JWT_SECRET, { expiresIn: '30d' });

// ── Owner invites a client to a project ──────────────────────────────────────
// Client portal sharing is a Business/Enterprise feature
router.post('/invite', protect, requireFeature('clientPortal'), async (req, res) => {
  const { projectId, email, name } = req.body;
  if (!projectId || !email) return res.status(400).json({ message: 'projectId and email are required' });

  const project = await Project.findOne({ _id: projectId, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  // Find or create portal link for this project
  let portalLink = await PortalLink.findOne({ project: projectId, isActive: true });
  if (!portalLink) {
    portalLink = await PortalLink.create({ project: projectId, name: `${project.name} Portal` });
  }

  // Find or create client account
  let client = await ClientAccount.findOne({ email: email.toLowerCase() });
  if (!client) {
    client = await ClientAccount.create({
      email: email.toLowerCase(),
      name: name || '',
      invitedBy: req.user._id,
    });
  }

  // If this email already belongs to an Augnovo dashboard user, link the two
  // — they sign in to portals with their existing Augnovo password instead of
  // creating a second one.
  const existingUser = await User.findOne({ email: email.toLowerCase() }).select('_id').lean();
  if (existingUser && !client.linkedUser) client.linkedUser = existingUser._id;

  // Add project to client's access list
  if (!client.projects.map(String).includes(String(projectId))) {
    client.projects.push(projectId);
  }
  await client.save();
  const isLinked = !!client.linkedUser;

  // Create one-time invite token (7 days)
  const invite = await ClientInvite.create({
    clientAccount: client._id,
    project: projectId,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });

  const { ensureSubdomain, portalUrlFor } = require('../utils/portalSubdomain');
  await ensureSubdomain(portalLink, project.name);

  // Branded subdomain, or the owner's custom domain once it's active
  const portalBase = portalUrlFor(portalLink);
  const joinUrl = `${portalBase}/join?invite=${invite.token}`;
  const loginUrl = `${portalBase}/login`;

  // The invite records above are already committed — a mail outage (bad SMTP
  // creds, provider down) must not surface as a failed share. Report it and
  // hand the owner the join link to deliver manually instead.
  let emailSent = true;
  try {
    await sendBrandedEmail({
      to: email.toLowerCase(),
      subject: `You've been invited to view the ${project.name} portal`,
      preheader: `You've been given access to the ${project.name} client portal.`,
      heading: "You're invited",
      intro: isLinked
        ? `You've been given access to the <strong>${escapeHtml(project.name)}</strong> client portal. Since this email already has an Augnovo account, just click below and sign in with your existing Augnovo password.`
        : `You've been given access to the <strong>${escapeHtml(project.name)}</strong> client portal. Click below to set up your access and view your project dashboard.`,
      cta: { label: isLinked ? 'Open the portal' : 'Set up access', url: joinUrl },
      bodyHtml: `
        <p style="margin:0;color:#7c79a0;font-size:12px;">
          This link expires in 7 days. Afterwards, you can log in anytime at:<br/>
          <a href="${loginUrl}" style="color:#5752D9;">${loginUrl}</a>
        </p>`,
      footerNote: 'You received this email because you were invited to an Augnovo client portal.',
    });
  } catch (e) {
    emailSent = false;
    console.error('[client-invite] email send failed:', e.message);
  }

  res.json({
    message: emailSent ? 'Invite sent' : 'Invite created, but the email could not be sent',
    portalToken: portalLink.token,
    emailSent,
    joinUrl,
    loginUrl,
  });
});

// ── Client sets password from invite link ─────────────────────────────────────
// Credential endpoints for portal clients — same brute-force protection as
// the main dashboard login (this was previously unlimited).
const clientLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${(req.body?.email || '').toLowerCase()}`,
  message: { message: 'Too many attempts. Please wait a few minutes and try again.' },
});

// ── Invite info — lets the Join page adapt (linked accounts skip password) ───
router.get('/invite-info', async (req, res) => {
  const { token } = req.query;
  if (!token || typeof token !== 'string') return res.status(400).json({ message: 'token required' });

  const invite = await ClientInvite.findOne({ token, used: false });
  if (!invite || invite.expiresAt < new Date()) {
    return res.status(404).json({ message: 'Invalid or expired invite link' });
  }
  const client = await ClientAccount.findById(invite.clientAccount).select('email name linkedUser').lean();
  const project = await Project.findById(invite.project).select('name logoUrl').lean();

  res.json({
    email: client?.email || '',
    name: client?.name || '',
    linked: !!client?.linkedUser,
    projectName: project?.name || '',
    logoUrl: project?.logoUrl || null,
  });
});

// ── Linked-account accept: existing Augnovo members don't set a new password ─
// Possession of the emailed one-time invite token proves control of the email
// (the same trust set-password relies on), so we sign them straight in.
router.post('/accept-linked', async (req, res) => {
  const { inviteToken } = req.body;
  if (!inviteToken) return res.status(400).json({ message: 'inviteToken is required' });

  const invite = await ClientInvite.findOne({ token: inviteToken, used: false });
  if (!invite) return res.status(400).json({ message: 'Invalid or already used invite link' });
  if (invite.expiresAt < new Date()) return res.status(400).json({ message: 'Invite link has expired' });

  const client = await ClientAccount.findById(invite.clientAccount);
  if (!client) return res.status(404).json({ message: 'Client account not found' });
  if (!client.linkedUser) return res.status(400).json({ message: 'This invite requires setting a password' });

  client.firstLoginAt = client.firstLoginAt || new Date();
  client.lastLoginAt = new Date();
  await client.save();

  invite.used = true;
  await invite.save();

  res.json({
    token: signClientToken(client._id),
    client: { id: client._id, name: client.name, email: client.email, projects: client.projects },
    linked: true,
  });
});

// ── Forgot / reset password (portal client accounts) ─────────────────────────
router.post('/forgot-password', clientLoginLimiter, async (req, res) => {
  const { email } = req.body;
  if (!email || typeof email !== 'string') return res.status(400).json({ message: 'Email is required' });

  const client = await ClientAccount.findOne({ email: email.toLowerCase() });
  // Neutral response either way — no account-existence oracle. Linked-only
  // accounts (no own password) don't get a code; they use their Augnovo
  // password, and the reset UI mentions that.
  if (client?.isActive && !(client.linkedUser && !client.password)) {
    await otpService.sendOtp(email.toLowerCase(), 'email', 'client-reset').catch((e) =>
      console.error('[client-reset] send failed:', e.message));
  }
  res.json({ message: 'If a portal account exists for this email, a reset code has been sent.' });
});

router.post('/reset-password', clientLoginLimiter, async (req, res) => {
  const { email, code, newPassword } = req.body;
  if (!email || !code || !newPassword) return res.status(400).json({ message: 'Email, code and new password are required' });
  if (String(newPassword).length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });

  await otpService.verifyOtp(String(email).toLowerCase(), String(code), 'client-reset');

  const client = await ClientAccount.findOne({ email: String(email).toLowerCase() });
  if (!client) return res.status(400).json({ message: 'Invalid reset request' });
  client.password = String(newPassword); // pre-save hook hashes it
  await client.save();
  res.json({ message: 'Password reset successfully — you can now log in' });
});

router.post('/set-password', clientLoginLimiter, async (req, res) => {
  const { inviteToken, name, password } = req.body;
  if (!inviteToken || !password) return res.status(400).json({ message: 'inviteToken and password are required' });
  if (password.length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });

  const invite = await ClientInvite.findOne({ token: inviteToken, used: false });
  if (!invite) return res.status(400).json({ message: 'Invalid or already used invite link' });
  if (invite.expiresAt < new Date()) return res.status(400).json({ message: 'Invite link has expired' });

  const client = await ClientAccount.findById(invite.clientAccount);
  if (!client) return res.status(404).json({ message: 'Client account not found' });

  if (name) client.name = name;
  client.password = password;  // pre-save hook hashes it
  client.firstLoginAt = client.firstLoginAt || new Date();
  client.lastLoginAt = new Date();
  await client.save();

  invite.used = true;
  await invite.save();

  res.json({ token: signClientToken(client._id), client: { id: client._id, name: client.name, email: client.email, projects: client.projects } });
});

// ── Client login ──────────────────────────────────────────────────────────────
router.post('/login', clientLoginLimiter, async (req, res) => {
  const { email, password, portalToken } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });

  const client = await ClientAccount.findOne({ email: email.toLowerCase() });
  if (!client || !client.isActive) return res.status(401).json({ message: 'Invalid credentials' });

  // Own portal password first; linked Augnovo accounts may sign in with
  // their existing Augnovo password instead of maintaining a second one.
  let match = await client.matchPassword(password);
  if (!match && client.linkedUser) {
    const linked = await User.findById(client.linkedUser).select('+password');
    if (linked && await linked.matchPassword(password)) match = true;
  }
  if (!match && !client.password && !client.linkedUser) {
    return res.status(401).json({ message: 'Password not set — check your invite email to set up access first' });
  }
  if (!match) return res.status(401).json({ message: 'Invalid credentials' });

  // If portalToken provided, verify the client has access to that portal's project
  if (portalToken) {
    const link = await PortalLink.findOne({ token: portalToken, isActive: true });
    if (link && !client.projects.map(String).includes(String(link.project))) {
      return res.status(403).json({ message: 'You do not have access to this portal' });
    }
  }

  client.lastLoginAt = new Date();
  if (!client.firstLoginAt) client.firstLoginAt = new Date();
  await client.save();

  res.json({ token: signClientToken(client._id), client: { id: client._id, name: client.name, email: client.email, projects: client.projects } });
});

// ── Client profile ────────────────────────────────────────────────────────────
router.get('/me', clientProtect, async (req, res) => {
  res.json({ id: req.client._id, name: req.client.name, email: req.client.email, projects: req.client.projects });
});

module.exports = router;
