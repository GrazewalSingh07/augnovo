// Customer Google account connection (OAuth) for the Sheets / Docs connectors.
//
// Every route is scoped to ONE bot (?botId=): an account connected for one
// client's bot is never listed or usable on another client's.
//
//   GET    /api/google/connection       — this bot's account (back-compat shape)
//   GET    /api/google/connections      — the accounts connected for this bot
//   GET    /api/google/oauth/start      — URL to send the browser to (returnTo, botId)
//   GET    /api/google/oauth/callback   — Google redirects here; no bearer token (state JWT instead)
//   DELETE /api/google/connection       — revoke and forget one account (?id=)
//   GET    /api/google/picker           — access token + keys for Google's file picker
const express = require('express');
const { protect } = require('../middleware/auth');
const { wrapController } = require('../utils/controllerWrapper');
const googleOAuth = require('../utils/googleOAuth');
const { Bot } = require('@augnovo/db');

const router = express.Router();

// Google lands here without our bearer token; the signed state says who.
router.get('/oauth/callback', async (req, res) => {
  const state = googleOAuth.parseState(req.query.state);
  if (!state) return res.status(400).send('This Google sign-in link has expired. Go back to Augnovo and connect again.');
  if (req.query.error) return res.redirect(googleOAuth.redirectAfter(state.returnTo, 'denied'));
  try {
    await googleOAuth.completeConnect(state.uid, String(req.query.code || ''), state.bot || null);
    return res.redirect(googleOAuth.redirectAfter(state.returnTo, 'connected'));
  } catch (e) {
    if (e.code === 'GOOGLE_SCOPE_MISSING') return res.redirect(googleOAuth.redirectAfter(state.returnTo, 'noscope'));
    console.error('[google-oauth] callback failed:', e.message);
    return res.redirect(googleOAuth.redirectAfter(state.returnTo, 'error'));
  }
});

router.use(protect);

// One account as the dashboard shows it.
const shape = (conn) => {
  const missingScope = !!conn && !conn.revokedAt && !googleOAuth.hasFileAccess(conn);
  return {
    id: conn ? String(conn._id) : null,
    email: conn?.googleEmail || null,
    connected: !!conn && !conn.revokedAt && !missingScope,
    needsReconnect: !!conn?.revokedAt || missingScope,
    missingScope,
    connectedAt: conn?.connectedAt || null,
  };
};

// The bot whose Google accounts are being asked about — ownership checked so
// one customer cannot read another's connections by passing a bot id.
const botScope = async (req) => {
  const botId = req.query.botId || req.body?.botId || null;
  if (!botId) return null;
  const bot = await Bot.findOne({ _id: botId, owner: req.user._id, deletedAt: null }).select('_id').lean();
  if (!bot) throw Object.assign(new Error('Bot not found'), { status: 404 });
  return bot._id;
};

// Back-compat: this bot's usable account.
router.get('/connection', wrapController('google', async (req, res) => {
  const conn = await googleOAuth.getConnection(req.user._id, await botScope(req));
  res.json({ configured: googleOAuth.isConfigured(), ...shape(conn) });
}));

// The Google accounts connected FOR THIS BOT. Accounts connected on another
// bot are deliberately absent: they belong to a different client.
router.get('/connections', wrapController('google', async (req, res) => {
  const botId = await botScope(req);
  const conns = botId ? await googleOAuth.listConnections(req.user._id, botId) : [];
  res.json({ configured: googleOAuth.isConfigured(), accounts: conns.map(shape) });
}));

router.get('/oauth/start', wrapController('google', async (req, res) => {
  const botId = await botScope(req);
  res.json({ url: googleOAuth.authUrl(req.user._id, String(req.query.returnTo || '/'), botId) });
}));

router.delete('/connection', wrapController('google', async (req, res) => {
  res.json(await googleOAuth.disconnect(req.user._id, req.query.id || null, await botScope(req)));
}));

router.get('/picker', wrapController('google', async (req, res) => {
  res.json(await googleOAuth.pickerConfig(req.user._id, req.query.connectionId || null, await botScope(req)));
}));

module.exports = router;
