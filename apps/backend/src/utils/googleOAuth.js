// Per-customer Google sign-in for the Sheets / Docs connectors.
//
// Scope is drive.file (non-sensitive — no Google app review): we can read
// only the files the customer picks in Google's file picker, and every API
// call is made as the customer, so Google's per-user quota is per customer.
//
// Env:
//   GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET — Web application
//     OAuth client in the Google Cloud project (APIs & Services → Credentials)
//   GOOGLE_OAUTH_REDIRECT_URI — defaults to <API_URL>/api/google/oauth/callback
//   GOOGLE_PICKER_API_KEY — browser API key for the Picker (same project)
//   GOOGLE_CLOUD_PROJECT_NUMBER — the project NUMBER, the Picker's appId
const jwt = require('jsonwebtoken');
const { google } = require('googleapis');
const { GoogleConnection, botKey } = require('@augnovo/db');
const { JWT_SECRET, DASHBOARD_URL } = require('../config');

const CLIENT_ID = process.env.GOOGLE_OAUTH_CLIENT_ID || '';
const CLIENT_SECRET = process.env.GOOGLE_OAUTH_CLIENT_SECRET || '';
const API_URL = (process.env.API_URL || 'https://api.augnovo.com').replace(/\/$/, '');
const REDIRECT_URI = process.env.GOOGLE_OAUTH_REDIRECT_URI || `${API_URL}/api/google/oauth/callback`;
const PICKER_API_KEY = process.env.GOOGLE_PICKER_API_KEY || '';
const PROJECT_NUMBER = process.env.GOOGLE_CLOUD_PROJECT_NUMBER || '';

// drive.file: read/write only files the user picked in our Picker or that
// this app created. openid/email: who connected (shown in the dashboard).
const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
];

const DRIVE_FILE_SCOPE = SCOPES[0];

// Google's consent screen lists the Drive-files permission as a checkbox the
// user can leave unticked; without it the picker and every read 403.
const hasFileAccess = (conn) => Array.isArray(conn?.scopes) && conn.scopes.includes(DRIVE_FILE_SCOPE);

const isConfigured = () => !!(CLIENT_ID && CLIENT_SECRET);

const httpError = (message, status, extra = {}) => Object.assign(new Error(message), { status, ...extra });

const newClient = () => new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);

// ── Connect ──────────────────────────────────────────────────────────────────

// The state carries who started the flow and where to send them back; signed
// so the callback cannot be pointed at someone else's account.
const authUrl = (userId, returnTo = '/', botId = null) => {
  if (!isConfigured()) throw httpError('Google sign-in is not configured on the server', 503);
  const safeReturn = typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo.slice(0, 300) : '/';
  // The bot rides in the signed state: the account is connected FOR that bot
  // and is invisible on every other one.
  const state = jwt.sign({ uid: String(userId), bot: botId ? String(botId) : null, returnTo: safeReturn, purpose: 'google-connect' }, JWT_SECRET, { expiresIn: '15m' });
  return newClient().generateAuthUrl({
    access_type: 'offline',      // refresh token, so we can read later without the user present
    // 'consent' so Google returns a refresh token; 'select_account' so a
    // customer can add a SECOND account instead of silently reusing the one
    // already signed in to the browser.
    prompt: 'select_account consent',
    include_granted_scopes: true,
    scope: SCOPES,
    state,
  });
};

const parseState = (state) => {
  try {
    const payload = jwt.verify(String(state || ''), JWT_SECRET, { algorithms: ['HS256'] });
    if (payload.purpose !== 'google-connect' || !payload.uid) return null;
    return payload;
  } catch {
    return null;
  }
};

// Exchange the callback code, store the refresh token, record who it is.
const completeConnect = async (userId, code, botId = null) => {
  const client = newClient();
  const { tokens } = await client.getToken(code);
  if (!tokens.refresh_token) {
    // Google omits the refresh token when the user had already granted us
    // access without `prompt=consent` — our URL always forces consent, so
    // this means something odd happened; the user can retry.
    throw httpError('Google did not return a long-lived token — please connect again', 400);
  }
  const granted = String(tokens.scope || '').split(' ').filter(Boolean);
  if (granted.length && !granted.includes(DRIVE_FILE_SCOPE)) {
    // Partial grant — the Drive-files box was left unticked. Drop the token so
    // Google asks afresh next time instead of silently reusing this grant.
    await newClient().revokeToken(tokens.refresh_token).catch(() => {});
    throw httpError('Google file access was not granted', 400, { code: 'GOOGLE_SCOPE_MISSING' });
  }
  client.setCredentials(tokens);
  let email = '';
  let sub = '';
  try {
    const info = await google.oauth2({ version: 'v2', auth: client }).userinfo.get();
    email = info.data.email || '';
    sub = info.data.id || '';
  } catch (e) {
    console.warn('[google-oauth] userinfo failed:', e.message);
  }
  // One row per Google account: re-connecting the same account refreshes it,
  // a different account is added alongside. Without a sub (userinfo failed)
  // fall back to matching on the e-mail so we don't pile up duplicates.
  // Scoped to the bot: the same Google account connected on another bot is a
  // separate row, so disconnecting one never touches the other.
  const scope = { user: userId, bot: botId || null };
  const match = sub ? { ...scope, googleSub: sub }
    : email ? { ...scope, googleEmail: email }
      : { ...scope, googleSub: '', googleEmail: '' };
  const conn = await GoogleConnection.findOneAndUpdate(
    match,
    {
      $set: {
        user: userId, bot: botId || null, googleEmail: email, googleSub: sub,
        refreshTokenEnc: botKey.encrypt(tokens.refresh_token),
        scopes: granted.length ? granted : SCOPES,
        connectedAt: new Date(), revokedAt: null, lastError: '',
      },
    },
    { upsert: true, new: true },
  );
  _tokenCache.delete(String(conn._id));
  return { email, connectionId: String(conn._id) };
};

// ── Use ──────────────────────────────────────────────────────────────────────

const _tokenCache = new Map(); // connectionId -> { token, expiresAt }

// Marks the connection revoked when Google says the grant is gone, so the
// dashboard can say "reconnect" instead of a generic failure.
const _handleAuthError = async (connectionId, e) => {
  const msg = String(e?.response?.data?.error || e?.message || '');
  if (/invalid_grant|invalid_rapt|unauthorized_client/i.test(msg)) {
    await GoogleConnection.updateOne({ _id: connectionId }, { $set: { revokedAt: new Date(), lastError: msg.slice(0, 200) } }).catch(() => {});
    _tokenCache.delete(String(connectionId));
    throw httpError('Your Google connection was revoked — reconnect that Google account in the connector settings', 401, { code: 'GOOGLE_RECONNECT' });
  }
  throw e;
};

// The Google accounts connected FOR ONE BOT, newest first. Never returns
// accounts connected on another bot — those belong to a different client.
const listConnections = (userId, botId) =>
  GoogleConnection.find({ user: userId, ...(botId ? { bot: botId } : { bot: null }) }).sort({ createdAt: -1 }).lean();

// One connection by id, scoped to its owner so ids cannot be borrowed across
// accounts. Without an id: the newest usable account on that bot.
const resolveConnection = async (userId, connectionId = null, botId = null) => {
  if (connectionId) {
    const byId = await GoogleConnection.findOne({ _id: connectionId, ...(userId ? { user: userId } : {}) }).lean();
    // The bound row can be gone: the owner disconnected that Google account.
    // Rather than failing for good, fall back to another account connected on
    // the same bot — re-connecting then revives the connector by itself.
    if (byId) return byId;
    if (!botId) return null;
  }
  if (!botId) return null;
  const all = await GoogleConnection.find({ user: userId, bot: botId }).sort({ createdAt: -1 }).lean();
  return all.find((c) => !c.revokedAt && hasFileAccess(c)) || all[0] || null;
};

// The usable account for one bot.
const getConnection = (userId, botId = null) => resolveConnection(userId, null, botId);

// An OAuth2 client carrying the customer's refresh token — googleapis
// refreshes the access token on demand.
const authedClientFor = async (connectionOrId) => {
  if (!isConfigured()) throw httpError('Google sign-in is not configured on the server', 503);
  const conn = connectionOrId && typeof connectionOrId === 'object' && connectionOrId.refreshTokenEnc
    ? connectionOrId
    : await GoogleConnection.findOne({ _id: connectionOrId }).lean();
  if (!conn) throw httpError('Connect your Google account first', 400, { code: 'GOOGLE_NOT_CONNECTED' });
  if (conn.revokedAt) throw httpError('Your Google connection was revoked — reconnect your Google account', 401, { code: 'GOOGLE_RECONNECT' });
  if (!hasFileAccess(conn)) throw httpError('Google file access was not granted — reconnect your Google account and tick the Drive files permission', 401, { code: 'GOOGLE_RECONNECT', reason: 'scope' });
  const refresh = botKey.decrypt(conn.refreshTokenEnc);
  if (!refresh) throw httpError('Stored Google credentials could not be read — reconnect your Google account', 401, { code: 'GOOGLE_RECONNECT' });
  const client = newClient();
  client.setCredentials({ refresh_token: refresh });
  client.on('tokens', (t) => {
    if (t.access_token) _tokenCache.set(String(conn._id), { token: t.access_token, expiresAt: (t.expiry_date || Date.now() + 55 * 60 * 1000) - 60 * 1000 });
  });
  return client;
};

// A short-lived access token (for the AI service's reads and the Picker).
const accessTokenFor = async (connectionOrId) => {
  const id = connectionOrId && typeof connectionOrId === 'object' ? connectionOrId._id : connectionOrId;
  const key = String(id);
  const hit = _tokenCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.token;
  const client = await authedClientFor(connectionOrId);
  try {
    const { token, res } = await client.getAccessToken();
    if (!token) throw new Error('No access token returned');
    const expiry = res?.data?.expires_in ? Date.now() + res.data.expires_in * 1000 : Date.now() + 55 * 60 * 1000;
    _tokenCache.set(key, { token, expiresAt: expiry - 60 * 1000 });
    GoogleConnection.updateOne({ _id: id }, { $set: { lastUsedAt: new Date() } }).catch(() => {});
    return token;
  } catch (e) {
    return _handleAuthError(id, e);
  }
};

// ── Disconnect ───────────────────────────────────────────────────────────────

// Disconnect ONE Google account (or the only one, when no id is given).
const disconnect = async (userId, connectionId = null, botId = null) => {
  const conn = await resolveConnection(userId, connectionId, botId);
  if (!conn) return { disconnected: false };
  const refresh = botKey.decrypt(conn.refreshTokenEnc);
  if (refresh && isConfigured()) {
    await newClient().revokeToken(refresh).catch((e) => console.warn('[google-oauth] revoke failed:', e.message));
  }
  await GoogleConnection.deleteOne({ _id: conn._id });
  _tokenCache.delete(String(conn._id));
  return { disconnected: true, connectionId: String(conn._id), email: conn.googleEmail || '' };
};

// What the dashboard's file picker needs: a token for the signed-in
// customer, plus the browser key and project number for Google's Picker.
const pickerConfig = async (userId, connectionId = null, botId = null) => {
  const conn = await resolveConnection(userId, connectionId, botId);
  if (!conn) throw httpError('Connect your Google account first', 400, { code: 'GOOGLE_NOT_CONNECTED' });
  return {
    accessToken: await accessTokenFor(conn),
    connectionId: String(conn._id),
    email: conn.googleEmail || '',
    apiKey: PICKER_API_KEY,
    appId: PROJECT_NUMBER,
  };
};

const redirectAfter = (returnTo, result) => {
  const base = (DASHBOARD_URL || 'https://app.augnovo.com').replace(/\/$/, '');
  const sep = returnTo.includes('?') ? '&' : '?';
  return `${base}${returnTo}${sep}google=${result}`;
};

module.exports = { isConfigured, hasFileAccess, authUrl, parseState, completeConnect, getConnection, listConnections, resolveConnection, authedClientFor, accessTokenFor, disconnect, pickerConfig, redirectAfter, SCOPES };
