const { mongoose } = require('../connection');

const planSchema = new mongoose.Schema({
  name:        { type: String, required: true, trim: true },
  slug:        { type: String, required: true, unique: true, lowercase: true, trim: true },
  price:       { type: Number, required: true, default: 0 },
  interval:    { type: String, enum: ['monthly', 'yearly'], default: 'monthly' },
  isActive:    { type: Boolean, default: true },
  isFree:      { type: Boolean, default: false },
  isEnterprise: { type: Boolean, default: false },
  sortOrder:   { type: Number, default: 0 },
  limits: {
    projects:         { type: Number, default: 1 },
    bots:             { type: Number, default: 1 },
    tokensPerMonth:   { type: Number, default: 50000 },
    creditsPerMonth:  { type: Number, default: 50 },  // = tokensPerMonth / 1000
    knowledgeSources: { type: Number, default: 3 },
    storageMB:        { type: Number, default: 10 },
    pagesPerCrawl:    { type: Number, default: 10 },
    teamMembers:      { type: Number, default: 1 },
  },
  features: {
    // 'flash' = Gemini 2.5 Flash, 'pro' = Gemini 2.5 Pro (~4-5x cost).
    // 'haiku'/'sonnet' are legacy values (plans never actually routed to
    // Claude) — planModel.js maps them to flash/pro.
    model:                  { type: String, enum: ['flash', 'pro', 'haiku', 'sonnet'], default: 'flash' },
    analytics:              { type: String, enum: ['none', 'basic', 'advanced', 'custom'], default: 'none' },
    support:                { type: String, enum: ['community', 'email', 'priority', 'dedicated'], default: 'community' },
    slaGuarantee:           { type: Boolean, default: false },
    customBranding:         { type: Boolean, default: false },
    customDomain:           { type: Boolean, default: false },
    clientPortal:           { type: Boolean, default: false },
    teamEnabled:            { type: Boolean, default: false },
    // Live data connectors (Google Sheets) — granted by the add-on
    connectors:             { type: Boolean, default: false },
    // Google Docs connector — granted by its own add-on
    docsConnector:          { type: Boolean, default: false },
  },
  // Add-on keys customers on this plan may buy (internal dashboard → plan
  // form). An add-on not listed here is neither offered nor sellable on the
  // plan, however active it is in the catalog. Empty = no add-ons.
  availableAddons: { type: [String], default: [] },
  // Enterprise safety: pause bots once UNBILLED overage cost reaches this
  // many GBP in the current window (null = uncapped). Bounds credit risk on
  // invoice-billed accounts without capping paying customers' usage.
  overageCapGBP: { type: Number, default: null },
  tokenRate:   { type: Number, default: null }, // $/1M tokens for enterprise pay-per-use
  stripe: {
    productId:            { type: String, default: null },
    monthlyPriceId:       { type: String, default: null },
    yearlyPriceId:        { type: String, default: null },
    // Enterprise metered overage prices (reported at period end, auto-invoiced by Stripe)
    tokenOveragePriceId:   { type: String, default: null }, // per 1K credits above bundle
    storageOveragePriceId: { type: String, default: null }, // per GB/mo above bundle
    botOveragePriceId:     { type: String, default: null }, // per extra bot/mo above bundle
  },
  // Overage unit rates stored on the plan (GBP)
  overage: {
    tokenRatePer1KCredits: { type: Number, default: null }, // £ per 1K credits
    storageRatePerGB:      { type: Number, default: null }, // £ per GB/mo
    botRatePerBot:         { type: Number, default: null }, // £ per extra bot/mo
  },
  razorpay: {
    monthlyPlanId: { type: String, default: null },
    yearlyPlanId:  { type: String, default: null },
  },
}, { timestamps: true });

module.exports = mongoose.models.Plan || mongoose.model('Plan', planSchema);
