const fs = require('fs');
const os = require('os');
const path = require('path');
const { Bot, Connector, Document } = require('@augnovo/db');
const { inspectSpreadsheet, connectorMeta } = require('../utils/googleSheets');
const { fetchGoogleDoc, getDocMeta, parseDocumentId, DOC_URL_RE } = require('../utils/googleDocs');
const { uploadToS3 } = require('../utils/s3');
const { getForUser } = require('./entitlementsService');
const { containsInjection } = require('../utils/guardRails');
const googleOAuth = require('../utils/googleOAuth');
const microsoftOAuth = require('../utils/microsoftOAuth');
const microsoftFiles = require('../utils/microsoftFiles');
const { inspectWorkbook } = require('../utils/excelWorkbook');
const { docxToMarkdown } = require('../utils/wordDoc');

const DOC_TYPES = ['google_docs', 'word'];   // indexed like an upload, re-synced on change
const MS_TYPES = ['excel', 'word'];           // read with the owner's Microsoft account

const MAX_CONNECTORS_PER_BOT = 5;

// Which Google credentials a connector reads with. `auth: 'oauth'` (the
// sold path) means the owner's own connected Google account — the file was
// picked in Google's dialog; the shared service account is the legacy path
// (sheet shared with our address). Returns { type, client }.
// Google accounts are connected per BOT, so resolution is always bot-scoped.
const authFor = async (userId, botId, body) => {
  const wantOAuth = body?.auth === 'oauth' || !!body?.connectionId
    || (!body?.auth && googleOAuth.isConfigured() && !!(await googleOAuth.getConnection(userId, botId)));
  if (!wantOAuth) return { type: 'service_account', client: null };
  // Which account to read with — the modal sends the one whose picker
  // produced this file; otherwise this bot's connected account.
  const conn = await googleOAuth.resolveConnection(userId, body?.connectionId || null, botId);
  if (!conn) throw badRequest('Connect a Google account for this bot first');
  if (conn.bot && String(conn.bot) !== String(botId)) {
    throw badRequest('That Google account belongs to another bot — connect it to this bot as well');
  }
  return { type: 'oauth', client: await googleOAuth.authedClientFor(conn), connection: conn };
};

// Re-reading an existing connector: use the Google account it was created
// with. Older connectors stored only the owner, so fall back to the account
// connected on that connector's own bot.
const authForConnector = async (connector) => {
  if (connector.config?.auth?.type === 'oauth') {
    const conn = await googleOAuth.resolveConnection(connector.config.auth.user, connector.config.auth.connection || null, connector.bot);
    if (!conn) throw badRequest('Connect a Google account for this bot first');
    return { type: 'oauth', client: await googleOAuth.authedClientFor(conn), connection: conn };
  }
  return { type: 'service_account', client: null };
};

// Which Microsoft account an Excel/Word connector reads with: the one whose
// file list produced the file, else this bot's connected account.
const msAuthFor = async (userId, botId, body) => {
  if (!microsoftOAuth.isConfigured()) throw badRequest('Microsoft sign-in is not configured on the server');
  const conn = await microsoftOAuth.resolveConnection(userId, body?.connectionId || body?.msConnectionId || null, botId);
  if (!conn) throw badRequest('Connect a Microsoft account for this bot first');
  if (conn.bot && String(conn.bot) !== String(botId)) throw badRequest('That Microsoft account belongs to another bot — connect it to this bot as well');
  return { type: 'microsoft', connection: conn, token: await microsoftOAuth.accessTokenFor(conn) };
};

const msAuthForConnector = async (connector) => {
  const conn = await microsoftOAuth.resolveConnection(connector.config?.auth?.user, connector.config?.auth?.msConnection || null, connector.bot);
  if (!conn) throw badRequest('Connect a Microsoft account for this bot first');
  return { type: 'microsoft', connection: conn, token: await microsoftOAuth.accessTokenFor(conn) };
};

const ensureBotOwnership = async (botId, userId) => {
  const bot = await Bot.findOne({ _id: botId, owner: userId, deletedAt: null });
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }
  return bot;
};

const badRequest = (message) => {
  const err = new Error(message);
  err.status = 400;
  return err;
};

// Accepts either the full sheet URL or the bare ID between /d/ and /edit
const SHEET_URL_RE = /\/spreadsheets\/d\/([A-Za-z0-9_-]{10,100})/;
const SHEET_ID_RE = /^[A-Za-z0-9_-]{10,100}$/;

const parseSpreadsheetId = (input) => {
  const raw = String(input || '').trim();
  const fromUrl = raw.match(SHEET_URL_RE);
  if (fromUrl) return fromUrl[1];
  if (SHEET_ID_RE.test(raw)) return raw;
  throw badRequest('Could not read a spreadsheet ID — paste the full Google Sheets link, or the ID between /d/ and /edit in the URL');
};

// Titles and headers land in the bot's system prompt (structure snapshot),
// so they get the same instruction-override scan as document text. Row
// contents are scanned at fetch time by the AI service.
const guardStructure = ({ title, tabs }) => {
  const texts = [title, ...tabs.flatMap((t) => [t.title, ...(t.headers || [])])];
  if (texts.some((x) => containsInjection(String(x || '')))) {
    throw badRequest('This sheet\'s title, tab names or column headers contain instruction-like content that could alter your chatbot\'s behaviour. Rename them and try again.');
  }
};

// Display preview from the structure snapshot. `headers`/`rowCount` describe
// the first tab / whole sheet so older UI reads still make sense.
const previewFromStructure = ({ title, tabs }) => ({
  title,
  tabs,
  headers: tabs[0]?.headers || [],
  rowCount: tabs.reduce((n, t) => n + (t.rowCount || 0), 0),
});

const NAME_RE = /^[\w][\w\s.-]{0,59}$/;

const validateName = (name) => {
  const trimmed = String(name || '').trim();
  if (!NAME_RE.test(trimmed)) {
    throw badRequest('Name must be 1-60 characters (letters, numbers, spaces, dots, dashes)');
  }
  return trimmed;
};

const list = async (botId, userId) => {
  await ensureBotOwnership(botId, userId);
  return Connector.find({ bot: botId }).sort({ createdAt: -1 });
};

// The same spreadsheet may legitimately be connected twice (different tabs),
// so this only blocks an exact duplicate: same sheet, same tab, same account.
const sameSourceExists = async (botId, { spreadsheetId, tabName, connectionId }) =>
  Connector.exists({
    bot: botId,
    type: 'google_sheets',
    'config.spreadsheetId': spreadsheetId,
    'config.tabName': String(tabName || '').trim(),
    ...(connectionId ? { 'config.auth.connection': connectionId } : {}),
  });

const testConfig = async (botId, userId, body) => {
  await ensureBotOwnership(botId, userId);
  if (MS_TYPES.includes(body.type)) return testMicrosoftConfig(botId, userId, body);
  const auth = await authFor(userId, botId, body);
  if ((body.type || 'google_sheets') === 'google_docs') return testDocConfig(body, auth);
  const { sheet, tabName } = body;
  const spreadsheetId = parseSpreadsheetId(sheet);
  const structure = await inspectSpreadsheet(spreadsheetId, tabName, { auth: auth.client });
  guardStructure(structure);
  return previewFromStructure(structure);
};

const create = async (botId, userId, body) => {
  await ensureBotOwnership(botId, userId);

  const count = await Connector.countDocuments({ bot: botId });
  if (count >= MAX_CONNECTORS_PER_BOT) {
    throw badRequest(`Limit reached — a bot can have up to ${MAX_CONNECTORS_PER_BOT} connectors`);
  }

  const cleanName = validateName(body.name);
  const duplicate = await Connector.findOne({ bot: botId, name: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
  if (duplicate) throw badRequest('A connector with that name already exists on this bot');

  if (MS_TYPES.includes(body.type)) return createMicrosoft(botId, userId, cleanName, body);
  const auth = await authFor(userId, botId, body);
  if ((body.type || 'google_sheets') === 'google_docs') return createDoc(botId, cleanName, body, auth, userId);
  const { sheet, tabName, description } = body;
  const spreadsheetId = parseSpreadsheetId(sheet);
  if (await sameSourceExists(botId, { spreadsheetId, tabName, connectionId: auth.connection?._id || null })) {
    throw badRequest('That sheet (and tab) is already connected to this bot');
  }
  // Verify access up-front so a broken link never gets saved silently
  const structure = await inspectSpreadsheet(spreadsheetId, tabName, { auth: auth.client });
  guardStructure(structure);

  const connector = await Connector.create({
    bot: botId,
    type: 'google_sheets',
    name: cleanName,
    description: String(description || '').trim().slice(0, 300),
    status: 'active',
    lastTestedAt: new Date(),
    config: {
      auth: {
        type: auth.type,
        user: auth.type === 'oauth' ? userId : null,
        connection: auth.connection?._id || null,
        email: auth.connection?.googleEmail || '',
      },
      spreadsheetId,
      tabName: String(tabName || '').trim().slice(0, 100),
      sheetUrl: SHEET_URL_RE.test(String(sheet)) ? String(sheet).trim().slice(0, 500) : '',
      title: structure.title,
      tabs: structure.tabs,
    },
  });
  return { connector, preview: previewFromStructure(structure) };
};

const test = async (connectorId, botId, userId) => {
  await ensureBotOwnership(botId, userId);
  const connector = await Connector.findOne({ _id: connectorId, bot: botId });
  if (!connector) {
    const err = new Error('Connector not found');
    err.status = 404;
    throw err;
  }
  if (connector.type === 'google_docs') return syncDoc(connector);
  if (connector.type === 'word') return syncWord(connector, { force: true });
  if (connector.type === 'excel') return testExcel(connector);
  try {
    const auth = await authForConnector(connector);
    const structure = await inspectSpreadsheet(connector.config.spreadsheetId, connector.config.tabName, { auth: auth.client });
    connector.status = 'active';
    connector.lastError = undefined;
    connector.lastTestedAt = new Date();
    // Refresh the snapshot — tabs get added/renamed over time
    connector.config.title = structure.title;
    connector.config.tabs = structure.tabs;
    await connector.save();
    return { connector, preview: previewFromStructure(structure) };
  } catch (e) {
    connector.status = 'error';
    connector.lastError = e.message;
    connector.lastTestedAt = new Date();
    await connector.save();
    throw e;
  }
};

const remove = async (connectorId, botId, userId) => {
  await ensureBotOwnership(botId, userId);
  const deleted = await Connector.findOneAndDelete({ _id: connectorId, bot: botId });
  if (!deleted) {
    const err = new Error('Connector not found');
    err.status = 404;
    throw err;
  }
  // A Docs connector owns its indexed copy — remove that everywhere it
  // lives (record, S3 file, AI index), same as deleting the document itself.
  if (DOC_TYPES.includes(deleted.type) && deleted.config?.document) {
    const doc = await Document.findOneAndDelete({ _id: deleted.config.document, bot: botId });
    if (doc) {
      const { purgeStoredCopies } = require('./documentService');
      await purgeStoredCopies(doc);
    }
  }
};

// Flattened shape the AI service's /chat payload expects. Connectors in
// 'error' state are left out — the model shouldn't burn a tool call on a
// source we already know is unreadable. Owners whose plan no longer
// includes connectors get none at answer time (their rows stay, so an
// upgrade restores them).
const payloadForBot = async (botId, ownerId) => {
  if (ownerId) {
    const ent = await getForUser(ownerId);
    if (ent.features?.connectors !== true) return [];
  }
  // Only live sources become tools; google_docs are indexed documents.
  const connectors = await Connector.find({ bot: botId, type: { $in: ['google_sheets', 'excel'] }, status: { $ne: 'error' } }).lean();
  // OAuth connectors read with the owner's own Google account: mint one
  // short-lived access token per owner for this answer. A revoked grant
  // drops the connector from the tools for this answer (and flags it so
  // the dashboard says "reconnect") rather than failing the chat.
  // One token per Google ACCOUNT: a bot may hold sheets from several of the
  // owner's accounts, and each reads with its own credentials.
  const tokens = new Map();
  const out = [];
  for (const c of connectors) {
    let accessToken = '';
    if (c.type === 'excel') {
      // Excel reads as the owner's Microsoft account: one token per account.
      const key = `ms:${c.config?.auth?.msConnection || c.config?.auth?.user || ownerId}`;
      if (!tokens.has(key)) {
        try {
          tokens.set(key, (await msAuthForConnector(c)).token);
        } catch (e) {
          tokens.set(key, null);
          console.warn(`[connectors] no Microsoft token for connector ${c._id}: ${e.message}`);
          await Connector.updateOne({ _id: c._id }, { $set: { status: 'error', lastError: e.message, lastTestedAt: new Date() } }).catch(() => {});
        }
      }
      accessToken = tokens.get(key);
      if (!accessToken) continue;
      out.push({ ...c, _accessToken: accessToken });
      continue;
    }
    if (c.config?.auth?.type === 'oauth') {
      const owner = c.config.auth.user || ownerId || null;
      const conn = await googleOAuth.resolveConnection(owner, c.config.auth.connection || null, botId).catch(() => null);
      // Re-bind when the original account was disconnected and another on this
      // bot took over, so the dashboard shows whose account is actually used.
      if (conn && String(conn._id) !== String(c.config.auth.connection || '')) {
        await Connector.updateOne(
          { _id: c._id },
          { $set: { 'config.auth.connection': conn._id, 'config.auth.email': conn.googleEmail || '' } },
        ).catch(() => {});
      }
      const key = conn ? String(conn._id) : `missing:${owner}`;
      if (!tokens.has(key)) {
        try {
          if (!conn) throw new Error('Google account not connected');
          tokens.set(key, await googleOAuth.accessTokenFor(conn));
        } catch (e) {
          tokens.set(key, null);
          console.warn(`[connectors] no Google token for connector ${c._id}: ${e.message}`);
          await Connector.updateOne({ _id: c._id }, { $set: { status: 'error', lastError: e.message, lastTestedAt: new Date() } }).catch(() => {});
        }
      }
      accessToken = tokens.get(key);
      if (!accessToken) continue;
    }
    out.push({ ...c, _accessToken: accessToken });
  }
  return out.map((c) => ({
    id: c._id.toString(),
    name: c.name,
    description: c.description || '',
    type: c.type,
    access_token: c._accessToken || '',
    // Excel files are addressed as excel:<driveId>:<itemId>; the AI service
    // downloads the workbook as the owner and reads it like a sheet.
    spreadsheet_id: c.type === 'excel' ? `excel:${c.config?.driveId}:${c.config?.itemId}` : (c.config?.spreadsheetId || ''),
    tab_name: c.config?.tabName || '',
    title: c.config?.title || '',
    tabs: (c.config?.tabs || []).map((t) => ({
      title: t.title,
      row_count: t.rowCount || 0,
      headers: (t.headers || []).slice(0, 30),
    })),
  }));
};

// ── Google Docs: fetch → Markdown → indexed like an upload ──────────────────

const guardDocText = (title, markdown) => {
  if (containsInjection(`${title}\n${markdown}`)) {
    throw badRequest('This document contains instruction-like content that could alter your chatbot\'s behaviour. Remove phrases that address the AI directly (e.g. "ignore previous instructions") and try again.');
  }
};

const wordCount = (md) => (md.match(/\S+/g) || []).length;

// Upload the Markdown as a file so the existing document queue indexes it.
const storeMarkdown = async (botId, title, markdown) => {
  const safe = String(title).replace(/[^\w.\- ]/g, '_').slice(0, 100) || 'google-doc';
  const tmp = path.join(os.tmpdir(), `gdoc-${botId}-${Date.now()}.md`);
  fs.writeFileSync(tmp, markdown, 'utf8');
  try {
    const { url, key } = await uploadToS3(tmp, `bots/${botId}`);
    return { url, key, filename: `${safe}.md`, size: Buffer.byteLength(markdown, 'utf8') };
  } finally {
    fs.unlink(tmp, () => {});
  }
};

// Dry run for the modal: proves access and shows what would be indexed
const testDocConfig = async ({ doc }, auth = { type: 'service_account', client: null }) => {
  const documentId = parseDocumentId(doc);
  const fetched = await fetchGoogleDoc(documentId, { auth: auth.client });
  guardDocText(fetched.title, fetched.markdown);
  return { title: fetched.title, wordCount: wordCount(fetched.markdown), images: fetched.images, preview: fetched.markdown.slice(0, 400) };
};

const createDoc = async (botId, cleanName, { doc, description }, auth = { type: 'service_account', client: null }, userId = null) => {
  const documentId = parseDocumentId(doc);
  const fetched = await fetchGoogleDoc(documentId, { auth: auth.client });
  guardDocText(fetched.title, fetched.markdown);
  const stored = await storeMarkdown(botId, fetched.title, fetched.markdown);

  const document = await Document.create({
    bot: botId,
    filename: stored.filename,
    originalName: stored.filename,
    mimeType: 'text/markdown',
    size: stored.size,
    status: 'queued',
    fileUrl: stored.url,
    s3Key: stored.key,
    docTitle: fetched.title,
    source: 'google_docs',
  });
  const connector = await Connector.create({
    bot: botId,
    type: 'google_docs',
    name: cleanName,
    description: String(description || '').trim().slice(0, 300),
    status: 'active',
    lastTestedAt: new Date(),
    config: {
      auth: {
        type: auth.type,
        user: auth.type === 'oauth' ? userId : null,
        connection: auth.connection?._id || null,
        email: auth.connection?.googleEmail || '',
      },
      documentId,
      lastIndexedAt: new Date(),
      docUrl: DOC_URL_RE.test(String(doc)) ? String(doc).trim().slice(0, 500) : '',
      title: fetched.title,
      revisionId: fetched.revisionId,
      document: document._id,
      lastSyncedAt: new Date(),
      wordCount: wordCount(fetched.markdown),
    },
  });
  await Document.updateOne({ _id: document._id }, { connector: connector._id });
  return { connector, preview: { title: fetched.title, wordCount: wordCount(fetched.markdown) } };
};

// Re-fetch; re-index only when Google's revision changed. Manual — the
// connector's Sync button. Docs don't change often enough to poll.
const REINDEX_MIN_INTERVAL_MS = 60 * 60 * 1000;

// Re-sync one Google Doc connector.
//  1. Cheap check first: Drive's modifiedTime (one tiny metadata read). If
//     it matches what we stored, nothing is downloaded or indexed.
//  2. Otherwise fetch the body; Google's revisionId decides whether the text
//     really changed (a comment or a view can bump modifiedTime).
//  3. Re-index at most once an hour per doc — later edits are picked up by
//     the next poll after the hour, so a doc edited all afternoon costs one
//     indexing run, not twenty.
const syncDoc = async (connector, { force = false } = {}) => {
  try {
    const auth = await authForConnector(connector);
    if (!force) {
      const meta = await getDocMeta(connector.config.documentId, { auth: auth.client }).catch(() => null);
      if (meta?.modifiedTime && connector.config.modifiedTime && meta.modifiedTime.getTime() === new Date(connector.config.modifiedTime).getTime()) {
        connector.config.lastSyncedAt = new Date();
        connector.config.title = meta.title || connector.config.title;
        connector.status = 'active';
        connector.lastError = undefined;
        await connector.save();
        return { connector, preview: { title: connector.config.title, wordCount: connector.config.wordCount, changed: false } };
      }
      if (meta?.modifiedTime) connector.config.modifiedTime = meta.modifiedTime;
    }
    const fetched = await fetchGoogleDoc(connector.config.documentId, { auth: auth.client });
    let changed = fetched.revisionId !== connector.config.revisionId;
    if (changed && !force && connector.config.lastIndexedAt
        && Date.now() - new Date(connector.config.lastIndexedAt).getTime() < REINDEX_MIN_INTERVAL_MS) {
      // Changed, but inside the hourly cap: leave modifiedTime UNSET so the
      // next poll sees it as changed again once the hour has passed.
      connector.config.modifiedTime = null;
      changed = false;
    }
    if (changed) {
      guardDocText(fetched.title, fetched.markdown);
      const stored = await storeMarkdown(connector.bot, fetched.title, fetched.markdown);
      const docUpdate = {
        filename: stored.filename, originalName: stored.filename, size: stored.size,
        fileUrl: stored.url, s3Key: stored.key, docTitle: fetched.title,
        status: 'queued', aiDocId: null, pageCount: 0, indexedData: null, errorMessage: undefined,
        source: 'google_docs', connector: connector._id,
      };
      const existing = connector.config.document && await Document.findById(connector.config.document);
      if (existing) {
        await Document.updateOne({ _id: existing._id }, { $set: docUpdate });
      } else {
        const created = await Document.create({ bot: connector.bot, mimeType: 'text/markdown', ...docUpdate });
        connector.config.document = created._id;
      }
      connector.config.revisionId = fetched.revisionId;
      connector.config.wordCount = wordCount(fetched.markdown);
      connector.config.lastIndexedAt = new Date();
    }
    connector.config.title = fetched.title;
    connector.config.lastSyncedAt = new Date();
    connector.status = 'active';
    connector.lastError = undefined;
    connector.lastTestedAt = new Date();
    await connector.save();
    return { connector, preview: { title: fetched.title, wordCount: connector.config.wordCount, changed } };
  } catch (e) {
    connector.status = 'error';
    connector.lastError = e.message;
    connector.lastTestedAt = new Date();
    await connector.save();
    throw e;
  }
};

// Called when the owner opens the Knowledge Base tab: one revision check
// per connected Doc, re-index only the changed ones. Throttled so a page
// refresh storm doesn't hammer Google.
const SYNC_THROTTLE_MS = 2 * 60 * 1000;
const syncDocsForBot = async (botId, userId) => {
  await ensureBotOwnership(botId, userId);
  const connectors = await Connector.find({ bot: botId, type: { $in: DOC_TYPES } });
  let checked = 0, changed = 0;
  for (const c of connectors) {
    if (c.config?.lastSyncedAt && Date.now() - new Date(c.config.lastSyncedAt).getTime() < SYNC_THROTTLE_MS) continue;
    checked += 1;
    try {
      const { preview } = c.type === 'word' ? await syncWord(c) : await syncDoc(c);
      if (preview.changed) changed += 1;
    } catch (e) {
      console.warn(`[docs-sync] ${c._id} (${c.name}): ${e.message}`); // status/lastError already set by syncDoc
    }
  }
  return { checked, changed };
};

const meta = async (botId, userId) => {
  await ensureBotOwnership(botId, userId);
  const used = await Connector.countDocuments({ bot: botId });
  return {
    ...connectorMeta(),
    oauthConfigured: googleOAuth.isConfigured(),
    microsoftConfigured: microsoftOAuth.isConfigured(),
    used,
    max: MAX_CONNECTORS_PER_BOT,
  };
};

// Background sync for every Google Doc connector whose owner still holds the
// Docs add-on and is being served. Cheap per connector (one Drive metadata
// read) unless the doc changed. Returns counts for the cron log.
const syncAllDocs = async ({ minAgeMs = 14 * 60 * 1000 } = {}) => {
  const { isOwnerServing } = require('./ownerStatus');
  const cutoff = new Date(Date.now() - minAgeMs);
  const connectors = await Connector.find({
    type: { $in: DOC_TYPES },
    $or: [{ 'config.lastSyncedAt': null }, { 'config.lastSyncedAt': { $lt: cutoff } }],
  });
  const entByOwner = new Map();
  let checked = 0, changed = 0, skipped = 0, failed = 0;
  for (const c of connectors) {
    const bot = await Bot.findById(c.bot).select('owner deletedAt').lean();
    if (!bot || bot.deletedAt) { skipped += 1; continue; }
    if (!entByOwner.has(String(bot.owner))) {
      const ent = await getForUser(bot.owner);
      const serving = await isOwnerServing(bot.owner);
      entByOwner.set(String(bot.owner), serving && ent.features?.docsConnector === true);
    }
    if (!entByOwner.get(String(bot.owner))) { skipped += 1; continue; }
    try {
      const r = c.type === 'word' ? await syncWord(c) : await syncDoc(c);
      checked += 1;
      if (r.preview.changed) changed += 1;
    } catch (e) {
      failed += 1;
    }
  }
  return { checked, changed, skipped, failed };
};

// ── Microsoft: Excel (live, like a sheet) and Word (indexed, like a doc) ────

const msAuthFields = (auth, userId) => ({
  type: 'microsoft',
  user: userId,
  connection: null,
  msConnection: auth.connection?._id || null,
  email: auth.connection?.email || '',
});

const fileFields = (file) => ({
  driveId: file.driveId, itemId: file.itemId, fileName: file.name, webUrl: file.webUrl || '',
  eTag: file.eTag || '', modifiedTime: file.lastModified || null,
});

const excelExists = async (botId, { driveId, itemId, tabName }) =>
  Connector.exists({ bot: botId, type: 'excel', 'config.driveId': driveId, 'config.itemId': itemId, 'config.tabName': String(tabName || '').trim() });

// Dry run for the modal: resolve the file, read it, show the structure
const testMicrosoftConfig = async (botId, userId, body) => {
  const auth = await msAuthFor(userId, botId, body);
  const file = await microsoftFiles.resolveFile(auth.token, body.file);
  if (body.type === 'excel') {
    if (file.kind !== 'excel') throw badRequest(`"${file.name}" is not an Excel workbook (.xlsx, .xlsm, .xls or .csv)`);
    const buf = await microsoftFiles.downloadItem(auth.token, file.driveId, file.itemId);
    const structure = inspectWorkbook(buf, file.name, body.tabName);
    guardStructure(structure);
    return { ...previewFromStructure(structure), file };
  }
  if (file.kind !== 'word') throw badRequest(`"${file.name}" is not a Word document (.docx)`);
  const buf = await microsoftFiles.downloadItem(auth.token, file.driveId, file.itemId);
  const { markdown, images } = await docxToMarkdown(buf);
  const title = file.name.replace(/\.[a-z0-9]+$/i, '');
  guardDocText(title, markdown);
  return { title, wordCount: wordCount(markdown), images, preview: markdown.slice(0, 400), file };
};

const createMicrosoft = async (botId, userId, cleanName, body) => {
  const auth = await msAuthFor(userId, botId, body);
  const file = await microsoftFiles.resolveFile(auth.token, body.file);
  const description = String(body.description || '').trim().slice(0, 300);
  if (body.type === 'excel') {
    if (file.kind !== 'excel') throw badRequest(`"${file.name}" is not an Excel workbook (.xlsx, .xlsm, .xls or .csv)`);
    if (await excelExists(botId, { driveId: file.driveId, itemId: file.itemId, tabName: body.tabName })) throw badRequest('That workbook (and tab) is already connected to this bot');
    const buf = await microsoftFiles.downloadItem(auth.token, file.driveId, file.itemId);
    const structure = inspectWorkbook(buf, file.name, body.tabName);
    guardStructure(structure);
    const connector = await Connector.create({
      bot: botId, type: 'excel', name: cleanName, description, status: 'active', lastTestedAt: new Date(),
      config: {
        auth: msAuthFields(auth, userId), ...fileFields(file),
        tabName: String(body.tabName || '').trim().slice(0, 100),
        title: structure.title, tabs: structure.tabs,
      },
    });
    return { connector, preview: previewFromStructure(structure) };
  }
  if (file.kind !== 'word') throw badRequest(`"${file.name}" is not a Word document (.docx)`);
  const buf = await microsoftFiles.downloadItem(auth.token, file.driveId, file.itemId);
  const { markdown } = await docxToMarkdown(buf);
  const title = file.name.replace(/\.[a-z0-9]+$/i, '');
  guardDocText(title, markdown);
  const stored = await storeMarkdown(botId, title, markdown);
  const document = await Document.create({
    bot: botId, filename: stored.filename, originalName: stored.filename, mimeType: 'text/markdown', size: stored.size,
    status: 'queued', fileUrl: stored.url, s3Key: stored.key, docTitle: title, source: 'word',
  });
  const connector = await Connector.create({
    bot: botId, type: 'word', name: cleanName, description, status: 'active', lastTestedAt: new Date(),
    config: {
      auth: msAuthFields(auth, userId), ...fileFields(file),
      title, document: document._id, lastSyncedAt: new Date(), lastIndexedAt: new Date(), wordCount: wordCount(markdown),
    },
  });
  await Document.updateOne({ _id: document._id }, { connector: connector._id });
  return { connector, preview: { title, wordCount: wordCount(markdown) } };
};

// Re-read the workbook's structure (tabs come and go) and prove access.
const testExcel = async (connector) => {
  try {
    const auth = await msAuthForConnector(connector);
    const meta = await microsoftFiles.itemMeta(auth.token, connector.config.driveId, connector.config.itemId);
    const buf = await microsoftFiles.downloadItem(auth.token, connector.config.driveId, connector.config.itemId);
    const structure = inspectWorkbook(buf, meta.name, connector.config.tabName);
    connector.status = 'active';
    connector.lastError = undefined;
    connector.lastTestedAt = new Date();
    connector.config.title = structure.title;
    connector.config.tabs = structure.tabs;
    connector.config.fileName = meta.name;
    connector.config.eTag = meta.eTag || connector.config.eTag;
    connector.config.modifiedTime = meta.lastModified || connector.config.modifiedTime;
    await connector.save();
    return { connector, preview: previewFromStructure(structure) };
  } catch (e) {
    connector.status = 'error';
    connector.lastError = e.message;
    connector.lastTestedAt = new Date();
    await connector.save();
    throw e;
  }
};

// Re-sync one Word connector: a cheap metadata read first; the body is only
// downloaded and re-indexed when lastModified moved, at most once an hour
// (same rules as syncDoc for Google Docs).
const syncWord = async (connector, { force = false } = {}) => {
  try {
    const auth = await msAuthForConnector(connector);
    const meta = await microsoftFiles.itemMeta(auth.token, connector.config.driveId, connector.config.itemId);
    const same = meta.lastModified && connector.config.modifiedTime && meta.lastModified.getTime() === new Date(connector.config.modifiedTime).getTime();
    if (!force && same) {
      connector.config.lastSyncedAt = new Date();
      connector.status = 'active';
      connector.lastError = undefined;
      await connector.save();
      return { connector, preview: { title: connector.config.title, wordCount: connector.config.wordCount, changed: false } };
    }
    let changed = !same || force;
    if (changed && !force && connector.config.lastIndexedAt
        && Date.now() - new Date(connector.config.lastIndexedAt).getTime() < REINDEX_MIN_INTERVAL_MS) {
      connector.config.lastSyncedAt = new Date();
      await connector.save();
      return { connector, preview: { title: connector.config.title, wordCount: connector.config.wordCount, changed: false } };
    }
    if (changed) {
      const buf = await microsoftFiles.downloadItem(auth.token, connector.config.driveId, connector.config.itemId);
      const { markdown } = await docxToMarkdown(buf);
      const title = meta.name.replace(/\.[a-z0-9]+$/i, '');
      guardDocText(title, markdown);
      const stored = await storeMarkdown(connector.bot, title, markdown);
      const docUpdate = {
        filename: stored.filename, originalName: stored.filename, size: stored.size,
        fileUrl: stored.url, s3Key: stored.key, docTitle: title,
        status: 'queued', aiDocId: null, pageCount: 0, indexedData: null, errorMessage: undefined,
        source: 'word', connector: connector._id,
      };
      const existing = connector.config.document && await Document.findById(connector.config.document);
      if (existing) await Document.updateOne({ _id: existing._id }, { $set: docUpdate });
      else {
        const created = await Document.create({ bot: connector.bot, mimeType: 'text/markdown', ...docUpdate });
        connector.config.document = created._id;
      }
      connector.config.title = title;
      connector.config.fileName = meta.name;
      connector.config.eTag = meta.eTag || '';
      connector.config.modifiedTime = meta.lastModified || new Date();
      connector.config.wordCount = wordCount(markdown);
      connector.config.lastIndexedAt = new Date();
    }
    connector.config.lastSyncedAt = new Date();
    connector.status = 'active';
    connector.lastError = undefined;
    connector.lastTestedAt = new Date();
    await connector.save();
    return { connector, preview: { title: connector.config.title, wordCount: connector.config.wordCount, changed } };
  } catch (e) {
    connector.status = 'error';
    connector.lastError = e.message;
    connector.lastTestedAt = new Date();
    await connector.save();
    throw e;
  }
};

module.exports = { list, create, test, testConfig, remove, meta, payloadForBot, syncDocsForBot, syncAllDocs, MAX_CONNECTORS_PER_BOT };
