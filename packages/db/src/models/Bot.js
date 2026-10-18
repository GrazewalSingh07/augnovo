const { mongoose } = require('../connection');
const { encrypt } = require('../botKey');

const themeSchema = new mongoose.Schema({
  primaryColor:    { type: String, default: '#7C3AED' },
  secondaryColor:  { type: String, default: '#2B2B2C' },
  backgroundColor: { type: String, default: '#1A1A2E' },
  userBubbleColor: { type: String, default: '#7C3AED' },
  botBubbleColor:  { type: String, default: '#2D2D44' },
  textColor:       { type: String, default: '#FFFFFF' },
  botName:         { type: String, maxlength: 40, default: '' },
  welcomeMessage:  { type: String, maxlength: 300, default: 'Hi! How can I help you today?' },
  position:        { type: String, enum: ['bottom-right', 'bottom-left', 'top-right', 'top-left', 'bottom-center'], default: 'bottom-right' },
  // How the closed widget looks on the host page: a round bubble, or an
  // input-shaped bar that types its prompts and expands into the chat.
  launcher:        { type: String, enum: ['bubble', 'bar'], default: 'bubble' },
  // Lines the bar launcher types out one after another (and the composer's
  // ghost placeholder inside the chat). Empty → the welcome message.
  launcherPrompts: { type: [{ type: String, maxlength: 80 }], default: [] },
  // Rotating colour glow around the launcher and the focused composer.
  launcherGlow:    { type: Boolean, default: true },
  // Either an https URL or an inline data: image (the uploader stores the
  // picture itself). 500 KB covers a generous avatar; the upload route caps
  // the file at 5 MB before encoding.
  avatarUrl:       { type: String, maxlength: 500000, default: null },
  pwaName:         { type: String, maxlength: 40, default: null },
  pwaIconUrl:      { type: String, default: null },
}, { _id: false });

const BOT_TYPES = [
  'general',
  'tech-support',
  'finance',
  'healthcare',
  'legal',
  'education',
  'ecommerce',
  'hr',
];

const botSchema = new mongoose.Schema({
  owner:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  project:     { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null },
  name:        { type: String, maxlength: 60, required: true, trim: true },
  slug:        { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  description: { type: String, maxlength: 300, trim: true },
  type:        { type: String, enum: BOT_TYPES, default: 'general' },
  customInstructions: { type: String, trim: true, default: '', maxlength: 2000 },
  supportEmail:  { type: String, maxlength: 200, trim: true, lowercase: true },
  leadCapture: {
    enabled:          { type: Boolean, default: true },
    askAfterMessages: { type: Number, default: 2 },
    title:            { type: String, maxlength: 120, default: 'Want us to follow up? Leave your details (optional)' },
    fields: {
      type: [{
        key:         { type: String, required: true },
        label:       { type: String, maxlength: 60, required: true },
        type:        { type: String, enum: ['text', 'email', 'tel', 'textarea', 'number', 'date', 'select', 'checkbox'], default: 'text' },
        required:    { type: Boolean, default: false },
        placeholder: { type: String, maxlength: 80 },
        options:     [{ type: String }],
      }],
      default: [
        { key: 'name', label: 'Name', type: 'text', required: false, placeholder: 'Your name' },
        { key: 'email', label: 'Email', type: 'email', required: false, placeholder: 'your@email.com' },
        { key: 'phone', label: 'Phone', type: 'tel', required: false, placeholder: 'Phone number' },
      ],
    },
  },
  theme:           { type: themeSchema, default: () => ({}) },
  publishedTheme:  { type: themeSchema, default: null },
  publishedLeadCapture: { type: mongoose.Schema.Types.Mixed, default: null },
  publishedAt:     { type: Date, default: null },
  apiKey:      { type: String, unique: true },
  isActive:    { type: Boolean, default: true },
  allowedDomains: [{ domain: String, addedAt: { type: Date, default: Date.now } }],
  allowLocalhost: { type: Boolean, default: false },
  deploymentMode: { type: String, enum: ['embed', 'pwa'], default: 'embed' },
  chatAuth: {
    enabled:        { type: Boolean, default: false },
    allowedDomains: [{ type: String, lowercase: true, trim: true }],
    sessionDays:    { type: Number, default: 7, min: 1, max: 90 },
  },
  notifyOnNewConversation: { type: Boolean, default: false },
  deletedAt: { type: Date, default: null },
  // Soft delete frees the slug (unique index) so the name can be reused;
  // the old one is kept here for reference.
  formerSlug: { type: String, default: null },
}, { timestamps: true });

// Generate encrypted apiKey from bot ID on create
botSchema.pre('save', function (next) {
  if (this.isNew && !this.apiKey) {
    this.apiKey = encrypt(this._id.toString());
  }
  next();
});

// One bot = one whitelisted domain (product rule: a bot can only be loaded on
// one website). The array shape stays so the API surface doesn't change, but
// we cap it to a single entry here so DB-level guarantees match UI intent.
botSchema.pre('save', function (next) {
  if (this.allowedDomains && this.allowedDomains.length > 1) {
    return next(new Error('A bot can have at most one allowed domain'));
  }
  next();
});

// Global uniqueness: a domain can only be attached to ONE bot. Sparse so bots
// without a domain don't collide, and partial so we only index rows that
// actually have a domain set. Enforced at write time via unique index.
botSchema.index(
  { 'allowedDomains.domain': 1 },
  {
    unique: true,
    sparse: true,
    partialFilterExpression: { 'allowedDomains.0.domain': { $exists: true } },
  },
);

const Bot = mongoose.models.Bot || mongoose.model('Bot', botSchema);
module.exports = Bot;
module.exports.BOT_TYPES = BOT_TYPES;
