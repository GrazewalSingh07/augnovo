const { Bot, Connector } = require('@augnovo/db');
const { fetchSheetValues, connectorMeta } = require('../utils/googleSheets');

const MAX_CONNECTORS_PER_BOT = 5;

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

// Display-only preview built from the Sheets API rows
const previewFromRows = (rows) => ({
  headers: (rows[0] || []).slice(0, 20).map(String),
  rowCount: Math.max(0, rows.length - 1),
  sampleRows: rows.slice(1, 4).map((r) => (r || []).slice(0, 20).map(String)),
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

const testConfig = async (botId, userId, { sheet, tabName }) => {
  await ensureBotOwnership(botId, userId);
  const spreadsheetId = parseSpreadsheetId(sheet);
  const rows = await fetchSheetValues(spreadsheetId, tabName);
  return previewFromRows(rows);
};

const create = async (botId, userId, { name, sheet, tabName, description }) => {
  await ensureBotOwnership(botId, userId);

  const count = await Connector.countDocuments({ bot: botId });
  if (count >= MAX_CONNECTORS_PER_BOT) {
    throw badRequest(`Limit reached — a bot can have up to ${MAX_CONNECTORS_PER_BOT} connectors`);
  }

  const cleanName = validateName(name);
  const duplicate = await Connector.findOne({ bot: botId, name: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
  if (duplicate) throw badRequest('A connector with that name already exists on this bot');

  const spreadsheetId = parseSpreadsheetId(sheet);
  // Verify access up-front so a broken link never gets saved silently
  const rows = await fetchSheetValues(spreadsheetId, tabName);

  const connector = await Connector.create({
    bot: botId,
    type: 'google_sheets',
    name: cleanName,
    description: String(description || '').trim().slice(0, 300),
    status: 'active',
    lastTestedAt: new Date(),
    config: {
      spreadsheetId,
      tabName: String(tabName || '').trim().slice(0, 100),
      sheetUrl: SHEET_URL_RE.test(String(sheet)) ? String(sheet).trim().slice(0, 500) : '',
    },
  });
  return { connector, preview: previewFromRows(rows) };
};

const test = async (connectorId, botId, userId) => {
  await ensureBotOwnership(botId, userId);
  const connector = await Connector.findOne({ _id: connectorId, bot: botId });
  if (!connector) {
    const err = new Error('Connector not found');
    err.status = 404;
    throw err;
  }
  try {
    const rows = await fetchSheetValues(connector.config.spreadsheetId, connector.config.tabName);
    connector.status = 'active';
    connector.lastError = undefined;
    connector.lastTestedAt = new Date();
    await connector.save();
    return { connector, preview: previewFromRows(rows) };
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
};

// Flattened shape the AI service's /chat payload expects
const payloadForBot = async (botId) => {
  const connectors = await Connector.find({ bot: botId }).lean();
  return connectors.map((c) => ({
    id: c._id.toString(),
    name: c.name,
    description: c.description || '',
    type: c.type,
    spreadsheet_id: c.config?.spreadsheetId || '',
    tab_name: c.config?.tabName || '',
  }));
};

const meta = async (botId, userId) => {
  await ensureBotOwnership(botId, userId);
  return connectorMeta();
};

module.exports = { list, create, test, testConfig, remove, meta, payloadForBot, MAX_CONNECTORS_PER_BOT };
