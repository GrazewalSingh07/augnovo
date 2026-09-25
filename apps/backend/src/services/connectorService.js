const { Bot, Connector } = require('@augnovo/db');
const { inspectSpreadsheet, connectorMeta } = require('../utils/googleSheets');
const { getForUser } = require('./entitlementsService');
const { containsInjection } = require('../utils/guardRails');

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

const testConfig = async (botId, userId, { sheet, tabName }) => {
  await ensureBotOwnership(botId, userId);
  const spreadsheetId = parseSpreadsheetId(sheet);
  const structure = await inspectSpreadsheet(spreadsheetId, tabName);
  guardStructure(structure);
  return previewFromStructure(structure);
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
  const structure = await inspectSpreadsheet(spreadsheetId, tabName);
  guardStructure(structure);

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
  try {
    const structure = await inspectSpreadsheet(connector.config.spreadsheetId, connector.config.tabName);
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
  const connectors = await Connector.find({ bot: botId, status: { $ne: 'error' } }).lean();
  return connectors.map((c) => ({
    id: c._id.toString(),
    name: c.name,
    description: c.description || '',
    type: c.type,
    spreadsheet_id: c.config?.spreadsheetId || '',
    tab_name: c.config?.tabName || '',
    title: c.config?.title || '',
    tabs: (c.config?.tabs || []).map((t) => ({
      title: t.title,
      row_count: t.rowCount || 0,
      headers: (t.headers || []).slice(0, 30),
    })),
  }));
};

const meta = async (botId, userId) => {
  await ensureBotOwnership(botId, userId);
  return connectorMeta();
};

module.exports = { list, create, test, testConfig, remove, meta, payloadForBot, MAX_CONNECTORS_PER_BOT };
