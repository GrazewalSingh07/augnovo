// Turns the AI service's "sources consulted" (AI document ids, connector
// names) into what an end user can click: the uploaded file on S3, the
// crawled site, the Google Sheet / Doc. Also collapses duplicates — a
// re-crawled site has one AI document per index run, and the user should
// see one chip, not one per run.
const { Document, CrawledPage, Connector } = require('@augnovo/db');
const { publicFileUrl, keyFromFileUrl } = require('../utils/s3');

const SHEET_URL = (id) => `https://docs.google.com/spreadsheets/d/${id}`;
const DOC_URL = (id) => `https://docs.google.com/document/d/${id}`;

const _siteOrigin = async (botId, aiDocId, fallbackHost) => {
  const page = await CrawledPage.findOne({ bot: botId, aiDocId }).select('url').lean();
  try {
    if (page?.url) return new URL(page.url).origin;
  } catch { /* fall through */ }
  return fallbackHost ? `https://${fallbackHost}` : '';
};

/**
 * @param {object} bot - the Bot document (needs _id)
 * @param {Array<{type:string,id:string,name:string,detail?:string}>} raw
 * @returns {Promise<Array<{type,id,name,detail,url}>>}
 */
const resolveSourceLinks = async (bot, raw) => {
  const sources = Array.isArray(raw) ? raw.filter((s) => s && s.id) : [];
  if (!sources.length) return [];
  try {
    const docIds = sources.filter((s) => s.type !== 'sheet').map((s) => String(s.id));
    const sheetNames = sources.filter((s) => s.type === 'sheet').map((s) => String(s.id));
    const [docs, sheets] = await Promise.all([
      docIds.length ? Document.find({ bot: bot._id, aiDocId: { $in: docIds } }).select('aiDocId originalName docTitle fileUrl s3Key source connector').lean() : [],
      sheetNames.length ? Connector.find({ bot: bot._id, type: 'google_sheets', name: { $in: sheetNames } }).select('name config.spreadsheetId').lean() : [],
    ]);
    const docConnectorIds = docs.filter((d) => d.source === 'google_docs' && d.connector).map((d) => d.connector);
    const docConnectors = docConnectorIds.length
      ? await Connector.find({ _id: { $in: docConnectorIds } }).select('config.documentId').lean()
      : [];
    const byAiDoc = new Map(docs.map((d) => [String(d.aiDocId), d]));
    const bySheet = new Map(sheets.map((c) => [c.name, c]));
    const byConnector = new Map(docConnectors.map((c) => [String(c._id), c]));

    const out = [];
    const seen = new Set();
    for (const s of sources) {
      let { type, name } = s;
      let url = '';
      if (type === 'sheet') {
        const c = bySheet.get(String(s.id));
        if (c?.config?.spreadsheetId) url = SHEET_URL(c.config.spreadsheetId);
      } else {
        const d = byAiDoc.get(String(s.id));
        if (d) {
          const isSite = /\(website\)$/i.test(d.originalName || '');
          if (isSite) {
            type = 'website';
            const host = String(d.originalName).replace(/\s*\(website\)$/i, '');
            name = host;
            url = await _siteOrigin(bot._id, String(s.id), host);
          } else if (d.source === 'google_docs') {
            const c = byConnector.get(String(d.connector));
            name = d.docTitle || d.originalName || name;
            if (c?.config?.documentId) url = DOC_URL(c.config.documentId);
          } else {
            name = d.originalName || d.docTitle || name;
            url = publicFileUrl(bot, d.s3Key || keyFromFileUrl(d.fileUrl));
          }
        }
      }
      const key = `${type}:${url || String(name).toLowerCase()}`;
      if (seen.has(key)) {
        // keep the more specific detail on the chip that survives
        const kept = out.find((o) => `${o.type}:${o.url || String(o.name).toLowerCase()}` === key);
        if (kept && !kept.detail && s.detail) kept.detail = s.detail;
        continue;
      }
      seen.add(key);
      out.push({ type, id: String(s.id), name: String(name).slice(0, 200), detail: String(s.detail || '').slice(0, 200), url: url.slice(0, 2000) });
    }
    return out;
  } catch (e) {
    console.error('[sources] link resolution failed:', e.message);
    return sources.map((s) => ({ ...s, url: '' }));
  }
};

module.exports = { resolveSourceLinks };
