const { mongoose } = require('../connection');

// Live data sources the bot can query at answer time via tool calls —
// unlike Documents these are never indexed; the AI service fetches them
// fresh on each relevant question.
const connectorSchema = new mongoose.Schema({
  bot:          { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  type:         { type: String, enum: ['google_sheets'], required: true },
  // Shown to the LLM as the tool target — must stay unique per bot
  name:         { type: String, required: true, trim: true, maxlength: 60 },
  // Owner's note on what data the source holds — helps the LLM decide when to fetch it
  description:  { type: String, default: '', maxlength: 300 },
  status:       { type: String, enum: ['active', 'error'], default: 'active' },
  lastError:    { type: String },
  lastTestedAt: { type: Date },
  config: {
    spreadsheetId: { type: String, required: true },
    tabName:       { type: String, default: '' },
    sheetUrl:      { type: String, default: '' },
  },
}, { timestamps: true });

connectorSchema.index({ bot: 1 });

module.exports = mongoose.models.Connector || mongoose.model('Connector', connectorSchema);
