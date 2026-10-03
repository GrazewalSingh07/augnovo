const fs = require('fs');
const { google } = require('googleapis');

const SCOPES = ['https://www.googleapis.com/auth/spreadsheets.readonly'];

// Credential sources, in priority order:
//   GOOGLE_SERVICE_ACCOUNT_JSON     — inline service-account JSON (easiest for Docker)
//   GOOGLE_APPLICATION_CREDENTIALS  — path to a service-account key file
//   GOOGLE_SHEETS_API_KEY           — API key (only reads sheets shared "anyone with the link")
// With a service account, users share their sheet with the SA email — private sheets work.
//
// GOOGLE_SHEETS_SHARE_EMAIL (optional) — the address customers are told to
// share with, when it isn't the raw SA email. In prod this is a Google Group
// (sheet@augnovo.com) that has the service account as a member: Drive
// resolves group membership at access time, so anything shared with the
// group is readable by the SA, and customers see a branded address.
const SHARE_EMAIL_OVERRIDE = (process.env.GOOGLE_SHEETS_SHARE_EMAIL || '').trim();
let cached;
const getSheetsClient = () => {
  if (cached !== undefined) return cached;
  const inlineJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const apiKey = process.env.GOOGLE_SHEETS_API_KEY;

  if (inlineJson) {
    const credentials = JSON.parse(inlineJson);
    const auth = new google.auth.GoogleAuth({ credentials, scopes: SCOPES });
    cached = { sheets: google.sheets({ version: 'v4', auth }), mode: 'service_account', serviceAccountEmail: credentials.client_email };
  } else if (keyFile) {
    const auth = new google.auth.GoogleAuth({ keyFile, scopes: SCOPES });
    let serviceAccountEmail;
    try { serviceAccountEmail = JSON.parse(fs.readFileSync(keyFile, 'utf8')).client_email; } catch { /* email stays unknown */ }
    cached = { sheets: google.sheets({ version: 'v4', auth }), mode: 'service_account', serviceAccountEmail };
  } else if (apiKey) {
    cached = { sheets: google.sheets({ version: 'v4', auth: apiKey }), mode: 'api_key' };
  } else {
    cached = null;
  }
  return cached;
};

// The address customers must share their sheet with (group override wins)
const shareEmail = (client) =>
  client?.mode === 'service_account' ? (SHARE_EMAIL_OVERRIDE || client.serviceAccountEmail || null) : null;

const connectorMeta = () => {
  const client = getSheetsClient();
  return {
    configured: !!client,
    mode: client?.mode || null,
    // Kept under this name for the dashboard; it's the share-with address,
    // which may be the group rather than the SA itself.
    serviceAccountEmail: shareEmail(client),
  };
};

const shareHint = () => {
  const email = shareEmail(getSheetsClient());
  if (email) return `share the sheet with ${email} (Viewer)`;
  return 'share the sheet as "Anyone with the link" (Viewer)';
};

// A1 range for a whole tab — single quotes protect names with spaces,
// internal quotes double per A1 notation
const tabRange = (tabName) => `'${String(tabName).replace(/'/g, "''")}'`;

// With `auth` (an OAuth2 client for the owner's own Google account) the read
// is made as the customer; otherwise the shared service account is used.
const clientFor = (auth) => (auth ? { sheets: google.sheets({ version: 'v4', auth }), mode: 'oauth' } : null);

const requireClient = (auth) => {
  const client = clientFor(auth) || getSheetsClient();
  if (!client) {
    const err = new Error('Google Sheets is not configured on the server — set GOOGLE_SERVICE_ACCOUNT_JSON (or GOOGLE_SHEETS_API_KEY)');
    err.status = 503;
    throw err;
  }
  return client;
};

const translateError = (e, tabName, viaOAuth = false) => {
  if (e.status && !e.code) return e; // our own 503 / 400 above
  const code = e.code || e.response?.status;
  const err = new Error(
    code === 403 ? (viaOAuth ? 'Google denied access to this sheet with your account — pick it again in the Google dialog, or check you still have access to it' : `Google denied access to the sheet — ${shareHint()}`)
    : code === 404 ? 'Spreadsheet not found — check the link/ID'
    : code === 400 ? (tabName ? `Tab "${tabName}" was not found in the sheet — check the tab name` : 'Google rejected the request — check the spreadsheet link')
    : 'Could not reach Google Sheets — please try again',
  );
  err.status = code === 403 || code === 404 || code === 400 ? 400 : 502;
  return err;
};

// Returns the tab's rows as an array of arrays of strings
const fetchSheetValues = async (spreadsheetId, tabName, { auth = null } = {}) => {
  const client = requireClient(auth);
  try {
    let range = String(tabName || '').trim();
    if (!range) {
      const meta = await client.sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties.title' });
      range = meta.data.sheets?.[0]?.properties?.title || 'Sheet1';
    }
    const res = await client.sheets.spreadsheets.values.get({ spreadsheetId, range: tabRange(range) });
    return res.data.values || [];
  } catch (e) {
    throw translateError(e, tabName);
  }
};

const MAX_HEADER_COLS = 30;

// Structure snapshot: spreadsheet title plus every tab (or just `tabName`
// when pinned) with its row count and header row. Two API calls regardless of
// tab count — one for properties, one batchGet for all header rows.
const inspectSpreadsheet = async (spreadsheetId, tabName, { auth = null } = {}) => {
  const client = requireClient(auth);
  const pinned = String(tabName || '').trim();
  try {
    const meta = await client.sheets.spreadsheets.get({
      spreadsheetId,
      fields: 'properties.title,sheets.properties.title',
    });
    let sheets = meta.data.sheets || [];
    if (pinned) {
      sheets = sheets.filter((s) => s.properties?.title === pinned);
      if (!sheets.length) {
        const err = new Error(`Tab "${pinned}" was not found in the sheet — check the tab name`);
        err.status = 400;
        throw err;
      }
    }
    const titles = sheets.map((s) => s.properties.title);
    const headersByTab = {};
    const rowsByTab = {};
    if (titles.length) {
      // First rows + column A per tab in ONE batchGet. The API omits
      // trailing empty rows, so column A's length is the real data extent
      // (gridProperties.rowCount is just the grid size, usually 1000).
      // The header is the first row with two or more values — dashboards
      // start with a title row and a blank line, not with column names.
      // (The AI service does full layout detection at answer time; this is
      // only the snapshot shown on the tile and in the prompt.)
      const res = await client.sheets.spreadsheets.values.batchGet({
        spreadsheetId,
        ranges: titles.flatMap((t) => [`${tabRange(t)}!1:20`, `${tabRange(t)}!A:A`]),
      });
      const vrs = res.data.valueRanges || [];
      titles.forEach((t, i) => {
        const rows = vrs[i * 2]?.values || [];
        const headerRow = rows.find((r) => r.filter((c) => String(c ?? '').trim()).length >= 2) || rows[0] || [];
        headersByTab[t] = headerRow.slice(0, MAX_HEADER_COLS).map(String);
        rowsByTab[t] = Math.max(0, (vrs[i * 2 + 1]?.values?.length || 0) - 1);
      });
    }
    return {
      title: meta.data.properties?.title || '',
      tabs: sheets.map((s) => ({
        title: s.properties.title,
        rowCount: rowsByTab[s.properties.title] || 0,
        headers: headersByTab[s.properties.title] || [],
      })),
    };
  } catch (e) {
    throw translateError(e, pinned, !!auth);
  }
};

module.exports = { fetchSheetValues, inspectSpreadsheet, connectorMeta };
