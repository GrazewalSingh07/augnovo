const express = require('express');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const { ClientAccount, ClientInvite, PortalLink, Project } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { requireFeature } = require('../middleware/entitlements');
const { clientProtect } = require('../middleware/clientAuth');
const { sendEmail } = require('../utils/email');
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

  // Add project to client's access list
  if (!client.projects.map(String).includes(String(projectId))) {
    client.projects.push(projectId);
    await client.save();
  }

  // Create one-time invite token (7 days)
  const invite = await ClientInvite.create({
    clientAccount: client._id,
    project: projectId,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });

  const base = DASHBOARD_URL || 'https://app.augnovo.com';
  const joinUrl = `${base}/portal/${portalLink.token}/join?invite=${invite.token}`;

  await sendEmail({
    to: email.toLowerCase(),
    subject: `You've been invited to view the ${project.name} portal`,
    html: `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:40px 24px;color:#1a1a2e;">
        <h2 style="margin:0 0 8px 0;font-size:20px;">You're invited</h2>
        <p style="color:#555;font-size:14px;margin:0 0 16px 0;">
          You've been given access to the <strong>${project.name}</strong> client portal.
          Click below to set up your access and view your project dashboard.
        </p>
        <a href="${joinUrl}"
           style="display:inline-block;background:#7C3AED;color:#fff;text-decoration:none;padding:14px 28px;border-radius:10px;font-size:15px;font-weight:600;">
          Set up access
        </a>
        <p style="color:#999;font-size:12px;margin-top:28px;">
          This link expires in 7 days. After setting your password, you can log in anytime at:<br/>
          <a href="${base}/portal/${portalLink.token}/login" style="color:#7C3AED;">${base}/portal/${portalLink.token}/login</a>
        </p>
      </div>
    `,
  });

  res.json({ message: 'Invite sent', portalToken: portalLink.token });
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
  if (!client.password) return res.status(401).json({ message: 'Password not set — check your invite email to set up access first' });

  const match = await client.matchPassword(password);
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
