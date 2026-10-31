const { mongoose } = require('../connection');

// Live data sources the bot can query at answer time via tool calls —
// unlike Documents these are never indexed; the AI service fetches them
// fresh on each relevant question.
const connectorSchema = new mongoose.Schema({
  bot:          { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  // google_sheets: read live at answer time via tool calls.
  // google_docs:   fetched, converted to Markdown and INDEXED like an upload;
  //                re-synced on demand (Sync button) when Google's revisionId changed.
  // excel:         an Excel workbook in the owner's OneDrive, read live like a sheet
  //                (downloaded and parsed at answer time, as the owner).
  // word:          a Word document in OneDrive, converted to Markdown and INDEXED
  //                like a Google Doc; re-synced when its last-modified stamp changes.
  type:         { type: String, enum: ['google_sheets', 'google_docs', 'excel', 'word'], required: true },
  // Shown to the LLM as the tool target — must stay unique per bot
  name:         { type: String, required: true, trim: true, maxlength: 60 },
  // Owner's note on what data the source holds — helps the LLM decide when to fetch it
  description:  { type: String, default: '', maxlength: 300 },
  status:       { type: String, enum: ['active', 'error'], default: 'active' },
  lastError:    { type: String },
  lastTestedAt: { type: Date },
  config: {
    // How Google is read: the owner's own Google account (OAuth, file picked
    // in Google's dialog) or the shared service account (sheet shared with
    // our address). OAuth is the sold path; service_account is legacy.
    auth: {
      type: { type: String, enum: ['oauth', 'service_account', 'microsoft'], default: 'service_account' },
      user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      // WHICH of the owner's Google accounts this sheet belongs to. A bot can
      // hold sheets from several accounts; without it (connectors created
      // before multi-account support) the owner's default account is used.
      connection: { type: mongoose.Schema.Types.ObjectId, ref: 'GoogleConnection', default: null },
      // The owner's Microsoft account an Excel/Word file belongs to
      msConnection: { type: mongoose.Schema.Types.ObjectId, ref: 'MicrosoftConnection', default: null },
      // Shown in the dashboard so the owner can see whose sheet this is
      email: { type: String, default: '' },
    },
    // google_sheets
    spreadsheetId: { type: String },
    // Empty = the whole spreadsheet (every tab); set = pinned to one tab
    tabName:       { type: String, default: '' },
    sheetUrl:      { type: String, default: '' },
    // Structure snapshot taken at connect/test time — handed to the LLM so it
    // knows which tab holds what before making any fetch
    title:         { type: String, default: '' },
    tabs: [{
      _id: false,
      title:    { type: String },
      rowCount: { type: Number, default: 0 },
      headers:  [{ type: String }],
    }],
    // excel / word — the OneDrive item
    driveId:      { type: String, default: '' },
    itemId:       { type: String, default: '' },
    fileName:     { type: String, default: '' },
    webUrl:       { type: String, default: '' },
    eTag:         { type: String, default: '' },     // Graph eTag at last read
    // google_docs
    documentId:   { type: String },
    docUrl:       { type: String, default: '' },
    revisionId:   { type: String, default: '' },   // Google's revision at last sync
    // Drive's modifiedTime at last sync — a cheap metadata read tells the
    // sync job whether the doc changed without downloading its body.
    modifiedTime:  { type: Date, default: null },
    // When the indexed copy was last rebuilt; re-indexing is capped to once
    // an hour so a doc edited all day doesn't burn credits all day.
    lastIndexedAt: { type: Date, default: null },
    document:     { type: mongoose.Schema.Types.ObjectId, ref: 'Document' }, // the indexed copy
    lastSyncedAt: { type: Date },
    wordCount:    { type: Number, default: 0 },
  },
}, { timestamps: true });

connectorSchema.index({ bot: 1 });

module.exports = mongoose.models.Connector || mongoose.model('Connector', connectorSchema);
