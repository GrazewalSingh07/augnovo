const fs = require('fs');
const { google } = require('googleapis');

// Google Docs → Markdown, for the google_docs connector.
//
// A Doc is a document, not a table, so it goes through the same pipeline as
// an uploaded file: fetched here, converted to Markdown, indexed by the AI
// service, re-synced when Google's revisionId changes. Nothing in here is
// read live at answer time.
//
// Credentials are the same service account as Sheets (customers share the
// Doc with the same group address); only the scope differs.

const SCOPES = ['https://www.googleapis.com/auth/documents.readonly'];

let cached;
const getDocsClient = () => {
  if (cached !== undefined) return cached;
  const inlineJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (inlineJson) {
    const auth = new google.auth.GoogleAuth({ credentials: JSON.parse(inlineJson), scopes: SCOPES });
    cached = google.docs({ version: 'v1', auth });
  } else if (keyFile) {
    const auth = new google.auth.GoogleAuth({ keyFile, scopes: SCOPES });
    cached = google.docs({ version: 'v1', auth });
  } else {
    cached = null; // API keys can't read Docs — service account only
  }
  return cached;
};

const DOC_URL_RE = /\/document\/d\/([A-Za-z0-9_-]{10,100})/;
const DOC_ID_RE = /^[A-Za-z0-9_-]{10,100}$/;

const parseDocumentId = (input) => {
  const raw = String(input || '').trim();
  const m = raw.match(DOC_URL_RE);
  if (m) return m[1];
  if (DOC_ID_RE.test(raw)) return raw;
  const err = new Error('Could not read a document ID — paste the full Google Docs link, or the ID between /d/ and /edit in the URL');
  err.status = 400;
  throw err;
};

// ── Markdown conversion ──────────────────────────────────────────────────────

const HEADING_LEVEL = {
  TITLE: 1, SUBTITLE: 2,
  HEADING_1: 1, HEADING_2: 2, HEADING_3: 3, HEADING_4: 4, HEADING_5: 5, HEADING_6: 6,
};

const escapeCell = (s) => s.replace(/\|/g, '\\|').replace(/\n+/g, ' ').trim();

const renderTextRun = (run) => {
  let text = run.content || '';
  if (!text.trim()) return text;
  const style = run.textStyle || {};
  const url = style.link?.url;
  const trailing = text.match(/\s+$/)?.[0] || '';
  const leading = text.match(/^\s+/)?.[0] || '';
  let core = text.trim();
  if (style.bold && core) core = `**${core}**`;
  if (style.italic && core) core = `*${core}*`;
  if (style.strikethrough && core) core = `~~${core}~~`;
  if (url && core) core = `[${core}](${url})`;
  return leading + core + trailing;
};

const renderParagraphInline = (paragraph, stats) =>
  (paragraph.elements || [])
    .map((el) => {
      if (el.textRun) return renderTextRun(el.textRun);
      if (el.inlineObjectElement) { if (stats) stats.images += 1; return ''; } // images/drawings: no text to index
      if (el.footnoteReference) return '';
      if (el.horizontalRule) return '\n---\n';
      if (el.pageBreak) return '';
      return '';
    })
    .join('')
    .replace(/\n$/, '');

// Bullet glyph: numbered lists use a glyphType (DECIMAL, ALPHA, ROMAN…);
// plain bullets have a glyphSymbol. Nesting level → two-space indent.
const bulletPrefix = (paragraph, lists) => {
  const b = paragraph.bullet;
  if (!b) return null;
  const level = b.nestingLevel || 0;
  const list = lists?.[b.listId];
  const lvl = list?.listProperties?.nestingLevels?.[level];
  const numbered = lvl?.glyphType && lvl.glyphType !== 'GLYPH_TYPE_UNSPECIFIED' && lvl.glyphType !== 'NONE';
  return `${'  '.repeat(level)}${numbered ? '1.' : '-'} `;
};

// Many Docs are "structured" with bold lines rather than heading styles
// ("**1. Parties**", "**Vesting**"). The indexer builds its tree from real
// headings, so a short paragraph that is entirely bold becomes one. The
// level follows any section numbering ("3." → ##, "3.2" → ###).
const BOLD_HEADING_MAX = 120;
const boldHeadingLevel = (paragraph, text) => {
  const runs = (paragraph.elements || []).filter((el) => el.textRun && el.textRun.content?.trim());
  if (!runs.length || !runs.every((el) => el.textRun.textStyle?.bold)) return 0;
  const plain = text.replace(/\*\*/g, '').trim();
  if (!plain || plain.length > BOLD_HEADING_MAX || /[.;:,]$/.test(plain) && !/^\d+(\.\d+)*\.?$/.test(plain)) return 0;
  const num = plain.match(/^(\d+(?:\.\d+)*)\.?\s/);
  if (num) return Math.min(2 + (num[1].split('.').length - 1), 4);
  return 2;
};

const renderStructuralElements = (elements, lists, out, stats) => {
  for (const el of elements || []) {
    if (el.paragraph) {
      const p = el.paragraph;
      const text = renderParagraphInline(p, stats);
      const style = p.paragraphStyle?.namedStyleType;
      const prefix = bulletPrefix(p, lists);
      if (!text.trim()) { out.push(''); continue; }
      const level = HEADING_LEVEL[style] || (!prefix ? boldHeadingLevel(p, text) : 0);
      if (level && !prefix) out.push(`${'#'.repeat(level)} ${text.replace(/\*\*/g, '').trim()}`, '');
      else if (prefix) out.push(`${prefix}${text.trim()}`);
      else out.push(text.trim(), '');
    } else if (el.table) {
      const rows = (el.table.tableRows || []).map((row) =>
        (row.tableCells || []).map((cell) => {
          const cellLines = [];
          renderStructuralElements(cell.content, lists, cellLines, stats);
          return escapeCell(cellLines.filter(Boolean).join(' '));
        }),
      );
      if (!rows.length) continue;
      const width = Math.max(...rows.map((r) => r.length));
      const pad = (r) => [...r, ...Array(width - r.length).fill('')];
      out.push('', `| ${pad(rows[0]).join(' | ')} |`, `| ${Array(width).fill('---').join(' | ')} |`);
      for (const r of rows.slice(1)) out.push(`| ${pad(r).join(' | ')} |`);
      out.push('');
    } else if (el.tableOfContents) {
      renderStructuralElements(el.tableOfContents.content, lists, out, stats);
    } else if (el.sectionBreak) {
      out.push('');
    }
  }
};

// Anything can go in a Doc. What survives conversion: text, headings,
// lists, tables, links (as Markdown links). What is dropped: images,
// drawings, charts, embedded files — there is no text to index. The count
// is reported so the owner knows the bot won't "see" them.
const docToMarkdown = (doc) => {
  const out = [];
  const stats = { images: 0 };
  renderStructuralElements(doc.body?.content, doc.lists, out, stats);
  // collapse runs of blank lines
  const markdown = out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  return { markdown, images: stats.images };
};

// Upper bound on what one connected Doc may index — keeps a runaway
// 500-page doc from eating the owner's credits on every sync.
const MAX_DOC_CHARS = 600_000;

// ── Public API ───────────────────────────────────────────────────────────────

const shareHint = () => {
  const email = (process.env.GOOGLE_SHEETS_SHARE_EMAIL || '').trim();
  return email ? `share the document with ${email} (Viewer)` : 'share the document with the service account (Viewer)';
};

/**
 * Cheap change check: Drive's file metadata (name + modifiedTime) instead of
 * the whole document body. Only available with the owner's OAuth client —
 * the shared service account holds the Docs scope alone, so callers fall
 * back to a full fetch there. Returns null when the check itself is not
 * possible (not when the doc is unchanged).
 */
const getDocMeta = async (documentId, { auth = null } = {}) => {
  if (!auth) return null;
  const drive = google.drive({ version: 'v3', auth });
  const res = await drive.files.get({ fileId: documentId, fields: 'name,modifiedTime' });
  return { title: res.data.name || '', modifiedTime: res.data.modifiedTime ? new Date(res.data.modifiedTime) : null };
};

/** Fetch a Google Doc and return { title, revisionId, markdown }. */
const fetchGoogleDoc = async (documentId, { auth = null } = {}) => {
  // `auth`: the owner's own Google account (OAuth) — read as the customer
  const client = auth ? google.docs({ version: 'v1', auth }) : getDocsClient();
  if (!client) {
    const err = new Error('Google Docs is not configured on the server — set GOOGLE_SERVICE_ACCOUNT_JSON');
    err.status = 503;
    throw err;
  }
  try {
    const res = await client.documents.get({ documentId });
    const doc = res.data;
    const { markdown, images } = docToMarkdown(doc);
    if (markdown.length > MAX_DOC_CHARS) {
      const err = new Error(`This document is too large to connect (${Math.round(markdown.length / 1000)}k characters; limit ${MAX_DOC_CHARS / 1000}k). Split it or connect a shorter one.`);
      err.status = 400;
      throw err;
    }
    if (!markdown.trim()) {
      const err = new Error('This document has no readable text — images and drawings are not indexed.');
      err.status = 400;
      throw err;
    }
    return {
      title: doc.title || 'Untitled document',
      revisionId: doc.revisionId || '',
      markdown,
      images,
    };
  } catch (e) {
    if (e.status && !e.code) throw e;
    const code = e.code || e.response?.status;
    const gmsg = String(e.response?.data?.error?.message || e.message || '');
    const err = new Error(
      code === 400 && /not supported for this document/i.test(gmsg) ? 'This file is a Word document, not a Google Doc. In Google Drive open it, choose File → Save as Google Docs, then connect that copy.'
      : code === 403 ? `Google denied access to the document — ${shareHint()}`
      : code === 404 ? 'Document not found — check the link/ID'
      : code === 400 ? 'Google rejected the request — check the document link'
      : 'Could not reach Google Docs — please try again',
    );
    err.status = code === 403 || code === 404 || code === 400 ? 400 : 502;
    throw err;
  }
};

module.exports = { getDocMeta, fetchGoogleDoc, parseDocumentId, docToMarkdown, DOC_URL_RE, MAX_DOC_CHARS };
