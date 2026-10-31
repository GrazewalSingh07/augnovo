// OneDrive files through Microsoft Graph, as the signed-in customer.
//
// No Microsoft picker dialog: the v8 OneDrive picker is an iframe protocol
// with different token audiences for personal and work accounts. Instead the
// dashboard lists the account's recent Excel / Word files from Graph, and
// accepts a pasted sharing link, which Graph resolves to the file.
const { graph } = require('./microsoftOAuth');

const EXTS = {
  excel: ['.xlsx', '.xlsm', '.xls', '.csv'],
  word: ['.docx', '.doc'],
};
const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

const extOf = (name) => {
  const m = String(name || '').toLowerCase().match(/\.[a-z0-9]+$/);
  return m ? m[0] : '';
};

const kindOf = (name) => (EXTS.excel.includes(extOf(name)) ? 'excel' : EXTS.word.includes(extOf(name)) ? 'word' : null);

// What the dashboard and the connector store about a file
const shapeItem = (it) => ({
  driveId: it.parentReference?.driveId || it.remoteItem?.parentReference?.driveId || '',
  itemId: it.remoteItem?.id || it.id,
  name: it.name || it.remoteItem?.name || '',
  webUrl: it.webUrl || it.remoteItem?.webUrl || '',
  size: it.size || it.remoteItem?.size || 0,
  lastModified: it.lastModifiedDateTime ? new Date(it.lastModifiedDateTime) : null,
  eTag: it.eTag || '',
  kind: kindOf(it.name || it.remoteItem?.name),
  owner: it.shared?.owner?.user?.displayName || it.createdBy?.user?.displayName || '',
});

// Sharing URLs become `u!<base64url>` share ids (Graph's "encoded sharing URL").
const encodeShareUrl = (url) => 'u!' + Buffer.from(String(url), 'utf8').toString('base64').replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');

const REF_RE = /^([A-Za-z0-9!_\-.]+):([A-Za-z0-9!_\-.]+)$/; // driveId:itemId

// A file reference the dashboard sends: "driveId:itemId" (picked from the
// list) or a OneDrive / SharePoint sharing link (pasted).
const resolveFile = async (token, input) => {
  const raw = String(input || '').trim();
  if (!raw) throw badRequest('Choose a file or paste its OneDrive link');
  let item;
  const ref = raw.match(REF_RE);
  if (ref && !/^https?:/i.test(raw)) {
    item = await graph(token, `/drives/${encodeURIComponent(ref[1])}/items/${encodeURIComponent(ref[2])}?$select=id,name,size,webUrl,eTag,lastModifiedDateTime,parentReference,file,remoteItem,createdBy`);
  } else if (/^https?:\/\//i.test(raw)) {
    item = await graph(token, `/shares/${encodeShareUrl(raw)}/driveItem?$select=id,name,size,webUrl,eTag,lastModifiedDateTime,parentReference,file,remoteItem,createdBy`);
  } else {
    throw badRequest('Paste the full OneDrive / SharePoint link of the file, or pick it from the list');
  }
  if (!item?.file) throw badRequest('That link points to a folder, not a file');
  const shaped = shapeItem(item);
  if (!shaped.driveId) {
    // Shared items resolved through /shares carry the drive on the item itself
    shaped.driveId = item.parentReference?.driveId || '';
  }
  return shaped;
};

const itemMeta = async (token, driveId, itemId) => {
  const it = await graph(token, `/drives/${encodeURIComponent(driveId)}/items/${encodeURIComponent(itemId)}?$select=id,name,size,webUrl,eTag,lastModifiedDateTime,parentReference,file`);
  return shapeItem(it);
};

// The file's bytes. Graph answers /content with a 302 to a pre-authenticated
// download URL; fetch follows it and drops our Authorization header on the
// cross-origin hop, which is what that URL expects.
const downloadItem = async (token, driveId, itemId, { maxBytes = MAX_DOWNLOAD_BYTES } = {}) => {
  const res = await graph(token, `/drives/${encodeURIComponent(driveId)}/items/${encodeURIComponent(itemId)}/content`, { raw: true });
  const len = Number(res.headers.get('content-length') || 0);
  if (len > maxBytes) throw badRequest(`This file is too large to connect (${Math.round(len / 1024 / 1024)} MB; limit ${Math.round(maxBytes / 1024 / 1024)} MB)`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw badRequest(`This file is too large to connect (limit ${Math.round(maxBytes / 1024 / 1024)} MB)`);
  return buf;
};

// Recent + searched files of the given kind in the customer's own drive,
// newest first, de-duplicated. Files.Read covers the user's own drive;
// files other people shared appear here only when the account also holds
// Files.Read.All, otherwise the owner pastes the sharing link.
const listFiles = async (token, kind, { limit = 40 } = {}) => {
  const exts = EXTS[kind] || [];
  const found = new Map();
  const add = (items) => {
    for (const it of items || []) {
      const s = shapeItem(it);
      if (!s.itemId || !s.driveId || !exts.includes(extOf(s.name))) continue;
      if (!found.has(s.itemId)) found.set(s.itemId, s);
    }
  };
  const calls = [
    graph(token, '/me/drive/recent?$top=100').then((r) => add(r?.value)).catch(() => {}),
    ...exts.slice(0, 2).map((ext) => graph(token, `/me/drive/search(q='${ext.slice(1)}')?$top=50&$select=id,name,size,webUrl,eTag,lastModifiedDateTime,parentReference,file,remoteItem,createdBy`).then((r) => add(r?.value)).catch(() => {})),
  ];
  await Promise.all(calls);
  return [...found.values()]
    .sort((a, b) => (b.lastModified?.getTime() || 0) - (a.lastModified?.getTime() || 0))
    .slice(0, limit);
};

module.exports = { resolveFile, itemMeta, downloadItem, listFiles, kindOf, extOf, EXTS, MAX_DOWNLOAD_BYTES };
