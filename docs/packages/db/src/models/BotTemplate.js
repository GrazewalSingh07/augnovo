const { mongoose } = require('../connection');

const TEMPLATE_CATEGORIES = [
  'support',
  'sales',
  'education',
  'healthcare',
  'legal',
  'ecommerce',
  'general',
];

const botTemplateSchema = new mongoose.Schema({
  name:               { type: String, required: true, trim: true },
  description:        { type: String, trim: true },
  category:           { type: String, enum: TEMPLATE_CATEGORIES, default: 'general' },
  icon:               { type: String },
  type:               { type: String },
  customInstructions: { type: String, trim: true },
  theme:              { type: mongoose.Schema.Types.Mixed },
  leadCapture:        { type: mongoose.Schema.Types.Mixed },
  isActive:           { type: Boolean, default: true },
  sortOrder:          { type: Number, default: 0 },
}, { timestamps: true });

const BotTemplate = mongoose.models.BotTemplate || mongoose.model('BotTemplate', botTemplateSchema);
module.exports = BotTemplate;
module.exports.TEMPLATE_CATEGORIES = TEMPLATE_CATEGORIES;
