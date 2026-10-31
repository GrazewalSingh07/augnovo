// Excel workbook (.xlsx / .xlsm / .xls / .csv) → the same structure snapshot
// the Google Sheets connector stores: title + per tab row count and header
// row. The AI service reads cell values itself at answer time; this is only
// what the dashboard tile and the system prompt show.
const XLSX = require('xlsx');

const MAX_HEADER_COLS = 30;
const SAMPLE_ROWS = 20;

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

const trimRow = (row) => {
  const cells = (row || []).map((c) => (c == null ? '' : String(c).trim()));
  while (cells.length && !cells[cells.length - 1]) cells.pop();
  return cells;
};

// { title, tabs: [{ title, rowCount, headers }] } for a workbook buffer.
// Hidden sheets are skipped unless the owner pinned the connector to one.
const inspectWorkbook = (buffer, fileName, tabName = '') => {
  let wb;
  try {
    wb = XLSX.read(buffer, { type: 'buffer', cellDates: true, cellNF: false, cellText: true });
  } catch (e) {
    throw badRequest(`Could not read this file as an Excel workbook (${e.message})`);
  }
  const pinned = String(tabName || '').trim();
  const hidden = new Set((wb.Workbook?.Sheets || []).filter((s) => s.Hidden).map((s) => s.name));
  let names = wb.SheetNames.filter((n) => !hidden.has(n) || n === pinned);
  if (pinned) {
    names = names.filter((n) => n === pinned);
    if (!names.length) throw badRequest(`Tab "${pinned}" was not found in the workbook — check the tab name`);
  }
  if (!names.length) throw badRequest('This workbook has no visible sheets');
  const tabs = names.map((name) => {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', blankrows: false }).map(trimRow);
    while (rows.length && !rows[rows.length - 1].length) rows.pop();
    const sample = rows.slice(0, SAMPLE_ROWS);
    // The header is the first row with two or more values — dashboards start
    // with a title row, not with column names.
    const headerRow = sample.find((r) => r.filter(Boolean).length >= 2) || sample[0] || [];
    return {
      title: name,
      rowCount: Math.max(0, rows.length - 1),
      headers: headerRow.slice(0, MAX_HEADER_COLS),
    };
  });
  const title = String(fileName || '').replace(/\.[a-z0-9]+$/i, '') || 'Workbook';
  return { title, tabs };
};

module.exports = { inspectWorkbook };
