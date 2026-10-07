// Customer Google account connection (OAuth) for the Sheets / Docs connectors.
//
//   GET    /api/google/connection       — the default account (back-compat)
//   GET    /api/google/connections      — every Google account this user connected
//   GET    /api/google/oauth/start      — URL to send the browser to (returnTo = dashboard path)
//   GET    /api/google/oauth/callback   — Google redirects here; no bearer token (state JWT instead)
//   DELETE /api/google/connection       — revoke and forget one account (?id=, else the default)
//   GET    /api/google/picker           — access token + keys for Google's file picker (?connectionId=)
const express = require('express');
const { protect } = require('../middleware/auth');
const { wrapController } = require('../utils/controllerWrapper');
const googleOAuth = require('../utils/googleOAuth');

const router = express.Router();

// Google lands here without our bearer token; the signed state says who.
router.get('/oauth/callback', async (req, res) => {
  const state = googleOAuth.parseState(req.query.state);
  if (!state) return res.status(400).send('This Google sign-in link has expired. Go back to Augnovo and connect again.');
  if (req.query.error) return res.redirect(googleOAuth.redirectAfter(state.returnTo, 'denied'));
  try {
    await googleOAuth.completeConnect(state.uid, String(req.query.code || ''));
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

// Back-compat: the default (newest usable) account.
router.get('/connection', wrapController('google', async (req, res) => {
  const conn = await googleOAuth.getConnection(req.user._id);
  res.json({ configured: googleOAuth.isConfigured(), ...shape(conn) });
}));

// Every Google account this customer has connected — a connector binds to one
// of these, so sheets owned by different Google accounts can live on one bot.
router.get('/connections', wrapController('google', async (req, res) => {
  const conns = await googleOAuth.listConnections(req.user._id);
  res.json({ configured: googleOAuth.isConfigured(), accounts: conns.map(shape) });
}));

router.get('/oauth/start', wrapController('google', async (req, res) => {
  res.json({ url: googleOAuth.authUrl(req.user._id, String(req.query.returnTo || '/')) });
}));

router.delete('/connection', wrapController('google', async (req, res) => {
  res.json(await googleOAuth.disconnect(req.user._id, req.query.id || null));
}));

router.get('/picker', wrapController('google', async (req, res) => {
  res.json(await googleOAuth.pickerConfig(req.user._id, req.query.connectionId || null));
}));

module.exports = router;
