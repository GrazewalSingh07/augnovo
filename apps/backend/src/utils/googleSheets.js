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

// Returns the tab's rows as an array of arrays of strings
const fetchSheetValues = async (spreadsheetId, tabName) => {
  const client = getSheetsClient();
  if (!client) {
    const err = new Error('Google Sheets is not configured on the server — set GOOGLE_SERVICE_ACCOUNT_JSON (or GOOGLE_SHEETS_API_KEY)');
    err.status = 503;
    throw err;
  }

  try {
    let range = String(tabName || '').trim();
    if (!range) {
      const meta = await client.sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties.title' });
      range = meta.data.sheets?.[0]?.properties?.title || 'Sheet1';
    }
    const res = await client.sheets.spreadsheets.values.get({ spreadsheetId, range: tabRange(range) });
    return res.data.values || [];
  } catch (e) {
    if (e.status && !e.code) throw e; // our own 503 above
    const code = e.code || e.response?.status;
    const err = new Error(
      code === 403 ? `Google denied access to the sheet — ${shareHint()}`
      : code === 404 ? 'Spreadsheet not found — check the link/ID'
      : code === 400 ? (tabName ? `Tab "${tabName}" was not found in the sheet — check the tab name` : 'Google rejected the request — check the spreadsheet link')
      : 'Could not reach Google Sheets — please try again',
    );
    err.status = code === 403 || code === 404 || code === 400 ? 400 : 502;
    throw err;
  }
};

module.exports = { fetchSheetValues, connectorMeta };
