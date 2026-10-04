const { mongoose } = require('../connection');

const messageSchema = new mongoose.Schema({
  bot:       { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  sessionId: { type: String, required: true },
  role:      { type: String, enum: ['user', 'assistant'], required: true },
  content:   { type: String, maxlength: 20000, required: true },

  // Analytics fields
  feedback:    { type: String, enum: ['thumbs_up', 'thumbs_down', null], default: null },
  latencyMs:   { type: Number, default: null },
  sourcesUsed: [{ type: String }],
  // What the answer actually drew on — documents opened, sheets queried.
  // Recorded for every answer; shown to end users only on PWA apps.
  sources: [{
    _id: false,
    type:   { type: String, enum: ['document', 'website', 'sheet'] },
    id:     { type: String },
    name:   { type: String, maxlength: 200 },
    detail: { type: String, maxlength: 200, default: '' },
    // Where the user can open it: S3 file, crawled site, Google Sheet/Doc
    url:    { type: String, maxlength: 2000, default: '' },
  }],
  isFallback:  { type: Boolean, default: false },
}, { timestamps: true });

messageSchema.index({ bot: 1, sessionId: 1, createdAt: 1 });
messageSchema.index({ bot: 1, feedback: 1, createdAt: -1 });

module.exports = mongoose.models.Message || mongoose.model('Message', messageSchema);
