// Per-customer Microsoft sign-in for the Excel / Word connectors.
//
// Delegated Microsoft Graph access as the customer: the bot reads the files
// they choose with their own account. Only `Files.Read` is requested (the
// signed-in user's own files) — the broad `Files.Read.All` is what company
// tenants most often block behind "Need admin approval".
//
// Env:
//   MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET — the Entra app registration
//     ("Accounts in any organizational directory and personal Microsoft accounts")
//   MICROSOFT_OAUTH_REDIRECT_URI — defaults to <API_URL>/api/microsoft/oauth/callback
//   MICROSOFT_SCOPES — override the Graph scopes (space separated)
const jwt = require('jsonwebtoken');
const { MicrosoftConnection, botKey } = require('@augnovo/db');
const { JWT_SECRET, DASHBOARD_URL } = require('../config');

const CLIENT_ID = process.env.MICROSOFT_CLIENT_ID || '';
const CLIENT_SECRET = process.env.MICROSOFT_CLIENT_SECRET || '';
const API_URL = (process.env.API_URL || 'https://api.augnovo.com').replace(/\/$/, '');
const REDIRECT_URI = process.env.MICROSOFT_OAUTH_REDIRECT_URI || `${API_URL}/api/microsoft/oauth/callback`;
const AUTHORITY = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const GRAPH = 'https://graph.microsoft.com/v1.0';
const CONSUMER_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad';

const SCOPES = (process.env.MICROSOFT_SCOPES || 'offline_access openid profile email User.Read Files.Read').split(/\s+/).filter(Boolean);
const FILE_SCOPE_RE = /^Files\.Read/i;

const isConfigured = () => !!(CLIENT_ID && CLIENT_SECRET);
const httpError = (message, status, extra = {}) => Object.assign(new Error(message), { status, ...extra });
const hasFileAccess = (conn) => Array.isArray(conn?.scopes) && conn.scopes.some((s) => FILE_SCOPE_RE.test(s));

// ── Connect ──────────────────────────────────────────────────────────────────

const authUrl = (userId, returnTo = '/', botId = null) => {
  if (!isConfigured()) throw httpError('Microsoft sign-in is not configured on the server', 503);
  if (!botId) throw httpError('A bot is required to connect a Microsoft account', 400);
  const safeReturn = typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo.slice(0, 300) : '/';
  const state = jwt.sign({ uid: String(userId), bot: String(botId), returnTo: safeReturn, purpose: 'microsoft-connect' }, JWT_SECRET, { expiresIn: '15m' });
  const q = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    response_mode: 'query',
    scope: SCOPES.join(' '),
    state,
    // A customer with several Microsoft accounts must be able to pick one
    prompt: 'select_account',
  });
  return `${AUTHORITY}/authorize?${q}`;
};

const parseState = (state) => {
  try {
    const payload = jwt.verify(String(state || ''), JWT_SECRET, { algorithms: ['HS256'] });
    if (payload.purpose !== 'microsoft-connect' || !payload.uid || !payload.bot) return null;
    return payload;
  } catch {
    return null;
  }
};

const tokenRequest = async (params) => {
  const res = await fetch(`${AUTHORITY}/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, ...params }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error_description || data.error || `Microsoft token request failed (${res.status})`);
    err.msError = data.error || '';
    err.status = res.status === 400 || res.status === 401 ? 401 : 502;
    throw err;
  }
  return data;
};

// The id_token's claims — we got it straight from Microsoft over TLS, so the
// payload is trusted without re-verifying the signature.
const idTokenClaims = (idToken) => {
  try {
    return JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64url').toString('utf8'));
  } catch { return {}; }
};

const completeConnect = async (userId, code, botId) => {
  const tokens = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI, scope: SCOPES.join(' ') });
  if (!tokens.refresh_token) throw httpError('Microsoft did not return a long-lived token — please connect again', 400);
  const granted = String(tokens.scope || '').split(' ').filter(Boolean);
  if (granted.length && !granted.some((s) => FILE_SCOPE_RE.test(s))) {
    throw httpError('Microsoft file access was not granted', 400, { code: 'MICROSOFT_SCOPE_MISSING' });
  }
  const claims = idTokenClaims(tokens.id_token);
  let email = claims.preferred_username || claims.email || '';
  let sub = claims.oid || claims.sub || '';
  try {
    const me = await graph(tokens.access_token, '/me?$select=id,mail,userPrincipalName,displayName');
    email = me.mail || me.userPrincipalName || email;
    sub = me.id || sub;
  } catch (e) {
    console.warn('[microsoft-oauth] /me failed:', e.message);
  }
  const tenantId = claims.tid || '';
  const accountType = tenantId === CONSUMER_TENANT || !tenantId ? 'personal' : 'work';
  const scope = { user: userId, bot: botId };
  const match = sub ? { ...scope, microsoftSub: sub } : email ? { ...scope, email } : { ...scope, microsoftSub: '', email: '' };
  const conn = await MicrosoftConnection.findOneAndUpdate(
    match,
    {
      $set: {
        user: userId, bot: botId, email, microsoftSub: sub, tenantId, accountType,
        refreshTokenEnc: botKey.encrypt(tokens.refresh_token),
        scopes: granted.length ? granted : SCOPES,
        connectedAt: new Date(), revokedAt: null, lastError: '',
      },
    },
    { upsert: true, new: true },
  );
  _tokenCache.set(String(conn._id), { token: tokens.access_token, expiresAt: Date.now() + ((tokens.expires_in || 3600) - 120) * 1000 });
  return { email, connectionId: String(conn._id), accountType };
};

// ── Use ──────────────────────────────────────────────────────────────────────

const _tokenCache = new Map(); // connectionId -> { token, expiresAt }

const listConnections = (userId, botId) =>
  MicrosoftConnection.find({ user: userId, bot: botId }).sort({ createdAt: -1 }).lean();

const resolveConnection = async (userId, connectionId = null, botId = null) => {
  if (connectionId) {
    const byId = await MicrosoftConnection.findOne({ _id: connectionId, ...(userId ? { user: userId } : {}) }).lean();
    if (byId) return byId;
    if (!botId) return null;
  }
  if (!botId) return null;
  const all = await MicrosoftConnection.find({ user: userId, bot: botId }).sort({ createdAt: -1 }).lean();
  return all.find((c) => !c.revokedAt && hasFileAccess(c)) || all[0] || null;
};

const getConnection = (userId, botId) => resolveConnection(userId, null, botId);

const accessTokenFor = async (connectionOrId) => {
  if (!isConfigured()) throw httpError('Microsoft sign-in is not configured on the server', 503);
  const conn = connectionOrId && typeof connectionOrId === 'object' && connectionOrId.refreshTokenEnc
    ? connectionOrId
    : await MicrosoftConnection.findOne({ _id: connectionOrId }).lean();
  if (!conn) throw httpError('Connect your Microsoft account first', 400, { code: 'MICROSOFT_NOT_CONNECTED' });
  if (conn.revokedAt) throw httpError('Your Microsoft connection was revoked — reconnect your Microsoft account', 401, { code: 'MICROSOFT_RECONNECT' });
  if (!hasFileAccess(conn)) throw httpError('Microsoft file access was not granted — reconnect your Microsoft account', 401, { code: 'MICROSOFT_RECONNECT', reason: 'scope' });
  const key = String(conn._id);
  const hit = _tokenCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.token;
  const refresh = botKey.decrypt(conn.refreshTokenEnc);
  if (!refresh) throw httpError('Stored Microsoft credentials could not be read — reconnect your Microsoft account', 401, { code: 'MICROSOFT_RECONNECT' });
  try {
    const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh, scope: SCOPES.join(' ') });
    _tokenCache.set(key, { token: t.access_token, expiresAt: Date.now() + ((t.expires_in || 3600) - 120) * 1000 });
    const update = { lastUsedAt: new Date() };
    // Microsoft rotates refresh tokens; keep the newest so the grant never expires on us.
    if (t.refresh_token && t.refresh_token !== refresh) update.refreshTokenEnc = botKey.encrypt(t.refresh_token);
    MicrosoftConnection.updateOne({ _id: conn._id }, { $set: update }).catch(() => {});
    return t.access_token;
  } catch (e) {
    if (/invalid_grant|interaction_required|consent_required/i.test(e.msError || e.message)) {
      await MicrosoftConnection.updateOne({ _id: conn._id }, { $set: { revokedAt: new Date(), lastError: String(e.message).slice(0, 200) } }).catch(() => {});
      _tokenCache.delete(key);
      throw httpError('Your Microsoft connection was revoked — reconnect that Microsoft account in the connector settings', 401, { code: 'MICROSOFT_RECONNECT' });
    }
    throw e;
  }
};

// One Graph call. `raw: true` returns the Response (for file downloads).
const graph = async (token, path, { method = 'GET', headers = {}, body, raw = false } = {}) => {
  let res;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    res = await fetch(path.startsWith('http') ? path : `${GRAPH}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...headers },
      body,
      redirect: 'follow',
    });
    if (res.status !== 429 && res.status < 500) break;
    const wait = Number(res.headers.get('retry-after')) || (attempt + 1) * 2;
    await new Promise((r) => setTimeout(r, Math.min(wait, 10) * 1000));
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg = data?.error?.message || `Microsoft Graph returned ${res.status}`;
    const code = data?.error?.code || '';
    const err = new Error(
      res.status === 401 ? 'Microsoft rejected the connection — reconnect your Microsoft account'
      : res.status === 403 ? `Microsoft denied access to the file (${code || 'forbidden'}). Make sure the file is in your own OneDrive, or that it has been shared with your account.`
      : res.status === 404 ? 'File not found in your OneDrive — check the link, or pick it from the list'
      : msg,
    );
    err.status = res.status === 401 ? 401 : res.status === 403 || res.status === 404 || res.status === 400 ? 400 : 502;
    err.graphCode = code;
    if (res.status === 401) err.code = 'MICROSOFT_RECONNECT';
    throw err;
  }
  if (raw) return res;
  if (res.status === 204) return null;
  return res.json();
};

// ── Disconnect ───────────────────────────────────────────────────────────────

// Microsoft has no refresh-token revocation endpoint for third-party apps;
// forgetting the token is the revocation (the customer can also remove the
// app under their Microsoft account's privacy settings).
const disconnect = async (userId, connectionId = null, botId = null) => {
  const conn = await resolveConnection(userId, connectionId, botId);
  if (!conn) return { disconnected: false };
  await MicrosoftConnection.deleteOne({ _id: conn._id });
  _tokenCache.delete(String(conn._id));
  return { disconnected: true, connectionId: String(conn._id), email: conn.email || '' };
};

// A work tenant that blocks user consent needs its admin to approve the app
// once. This link opens Microsoft's admin-consent page for the customer's
// tenant; afterwards every user there can connect.
const adminConsentUrl = (tenantId) => {
  const t = tenantId && /^[0-9a-f-]{36}$/i.test(tenantId) ? tenantId : 'organizations';
  const q = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: REDIRECT_URI.replace(/\/oauth\/callback$/, '/admin-consent'), scope: SCOPES.filter((s) => !['openid', 'profile', 'email', 'offline_access'].includes(s)).join(' ') });
  return `https://login.microsoftonline.com/${t}/v2.0/adminconsent?${q}`;
};

const redirectAfter = (returnTo, result) => {
  const base = (DASHBOARD_URL || 'https://app.augnovo.com').replace(/\/$/, '');
  const sep = returnTo.includes('?') ? '&' : '?';
  return `${base}${returnTo}${sep}microsoft=${result}`;
};

module.exports = { isConfigured, hasFileAccess, authUrl, parseState, completeConnect, listConnections, resolveConnection, getConnection, accessTokenFor, graph, disconnect, adminConsentUrl, redirectAfter, SCOPES, GRAPH };
