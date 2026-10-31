// Customer Microsoft account connection (OAuth) for the Excel / Word connectors.
//
// Every route is scoped to ONE bot (?botId=), like /api/google: an account
// connected for one client's bot is never listed or usable on another's.
//
//   GET    /api/microsoft/connections     — the accounts connected for this bot
//   GET    /api/microsoft/oauth/start     — URL to send the browser to (returnTo, botId)
//   GET    /api/microsoft/oauth/callback  — Microsoft redirects here; no bearer token (state JWT instead)
//   GET    /api/microsoft/admin-consent   — Microsoft returns here after a tenant admin approves the app
//   DELETE /api/microsoft/connection      — forget one account (?id=)
//   GET    /api/microsoft/files           — recent Excel or Word files in the account (?kind=excel|word)
//   POST   /api/microsoft/resolve         — a pasted sharing link → the file
const express = require('express');
const { protect } = require('../middleware/auth');
const { wrapController } = require('../utils/controllerWrapper');
const microsoftOAuth = require('../utils/microsoftOAuth');
const microsoftFiles = require('../utils/microsoftFiles');
const { Bot } = require('@augnovo/db');

const router = express.Router();

router.get('/oauth/callback', async (req, res) => {
  const state = microsoftOAuth.parseState(req.query.state);
  if (!state) return res.status(400).send('This Microsoft sign-in link has expired. Go back to Augnovo and connect again.');
  if (req.query.error) {
    // AADSTS65001 / consent_required: the tenant blocks user consent — the
    // dashboard shows the admin-approval path for that case.
    const blocked = /consent|admin|AADSTS9009[0-9]|AADSTS65001/i.test(`${req.query.error} ${req.query.error_description || ''}`);
    return res.redirect(microsoftOAuth.redirectAfter(state.returnTo, blocked ? 'adminrequired' : 'denied'));
  }
  try {
    await microsoftOAuth.completeConnect(state.uid, String(req.query.code || ''), state.bot);
    return res.redirect(microsoftOAuth.redirectAfter(state.returnTo, 'connected'));
  } catch (e) {
    if (e.code === 'MICROSOFT_SCOPE_MISSING') return res.redirect(microsoftOAuth.redirectAfter(state.returnTo, 'noscope'));
    console.error('[microsoft-oauth] callback failed:', e.message);
    return res.redirect(microsoftOAuth.redirectAfter(state.returnTo, 'error'));
  }
});

// After a tenant admin approves the app, Microsoft sends them here.
router.get('/admin-consent', (req, res) => {
  const ok = String(req.query.admin_consent || '').toLowerCase() === 'true';
  res.redirect(microsoftOAuth.redirectAfter('/', ok ? 'adminapproved' : 'denied'));
});

router.use(protect);

const shape = (conn) => {
  const missingScope = !!conn && !conn.revokedAt && !microsoftOAuth.hasFileAccess(conn);
  return {
    id: conn ? String(conn._id) : null,
    email: conn?.email || null,
    accountType: conn?.accountType || 'personal',
    connected: !!conn && !conn.revokedAt && !missingScope,
    needsReconnect: !!conn?.revokedAt || missingScope,
    missingScope,
    connectedAt: conn?.connectedAt || null,
  };
};

const botScope = async (req) => {
  const botId = req.query.botId || req.body?.botId || null;
  if (!botId) return null;
  const bot = await Bot.findOne({ _id: botId, owner: req.user._id, deletedAt: null }).select('_id').lean();
  if (!bot) throw Object.assign(new Error('Bot not found'), { status: 404 });
  return bot._id;
};

router.get('/connections', wrapController('microsoft', async (req, res) => {
  const botId = await botScope(req);
  const conns = botId ? await microsoftOAuth.listConnections(req.user._id, botId) : [];
  res.json({ configured: microsoftOAuth.isConfigured(), accounts: conns.map(shape), adminConsentUrl: microsoftOAuth.isConfigured() ? microsoftOAuth.adminConsentUrl(req.query.tenantId || '') : null });
}));

router.get('/oauth/start', wrapController('microsoft', async (req, res) => {
  const botId = await botScope(req);
  res.json({ url: microsoftOAuth.authUrl(req.user._id, String(req.query.returnTo || '/'), botId) });
}));

router.delete('/connection', wrapController('microsoft', async (req, res) => {
  res.json(await microsoftOAuth.disconnect(req.user._id, req.query.id || null, await botScope(req)));
}));

const tokenFor = async (req) => {
  const botId = await botScope(req);
  const conn = await microsoftOAuth.resolveConnection(req.user._id, req.query.connectionId || req.body?.connectionId || null, botId);
  if (!conn) throw Object.assign(new Error('Connect your Microsoft account first'), { status: 400, code: 'MICROSOFT_NOT_CONNECTED' });
  if (conn.bot && botId && String(conn.bot) !== String(botId)) throw Object.assign(new Error('That Microsoft account belongs to another bot'), { status: 400 });
  return { token: await microsoftOAuth.accessTokenFor(conn), conn };
};

router.get('/files', wrapController('microsoft', async (req, res) => {
  const kind = req.query.kind === 'word' ? 'word' : 'excel';
  const { token, conn } = await tokenFor(req);
  const files = await microsoftFiles.listFiles(token, kind);
  res.json({ connectionId: String(conn._id), email: conn.email || '', files });
}));

router.post('/resolve', wrapController('microsoft', async (req, res) => {
  const { token } = await tokenFor(req);
  const file = await microsoftFiles.resolveFile(token, req.body?.link || req.body?.file || '');
  res.json(file);
}));

module.exports = router;
