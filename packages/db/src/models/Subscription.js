const { mongoose } = require('../connection');

const subscriptionSchema = new mongoose.Schema({
  user:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  plan:    { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', required: true },
  status:  { type: String, enum: ['active', 'cancelled', 'past_due', 'trialing', 'expired', 'incomplete'], default: 'active' },

  // ── Razorpay (parked — see billingServiceRazorpay.js) ────────────────────
  razorpay: {
    subscriptionId: { type: String, default: null },
    planId:         { type: String, default: null },
    paymentId:      { type: String, default: null },
    orderId:        { type: String, default: null },
  },

  // ── Stripe ────────────────────────────────────────────────────────────────
  stripe: {
    subscriptionId: { type: String, default: null },
    customerId:     { type: String, default: null },
  },

  // ── Attribution ───────────────────────────────────────────────────────────
  couponUsed: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon', default: null },
  offerUsed:  { type: mongoose.Schema.Types.ObjectId, ref: 'Offer',  default: null },

  // ── Enterprise ────────────────────────────────────────────────────────────
  enterprise: {
    // Stripe subscription item IDs for each metered component
    platformItemId:     { type: String, default: null },
    tokenItemId:        { type: String, default: null },
    storageItemId:      { type: String, default: null },
    botItemId:          { type: String, default: null },

    // Custom limits that override plan defaults (null = use plan limit)
    customBotLimit:      { type: Number, default: null },
    customCreditLimit:   { type: Number, default: null },
    customStorageMBLimit:{ type: Number, default: null },
    customTeamLimit:     { type: Number, default: null },

    // Custom overage rates in GBP (null = use plan rates)
    tokenRatePer1KCredits: { type: Number, default: null },
    storageRatePerGB:      { type: Number, default: null },
    botRatePerBot:         { type: Number, default: null },

    // Billing notes visible on internal dashboard
    notes:       { type: String, default: '' },
    assignedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    assignedAt:  { type: Date, default: null },
  },

  interval:            { type: String, enum: ['monthly', 'yearly'], default: 'monthly' },
  currentPeriodStart:  { type: Date, default: Date.now },
  currentPeriodEnd:    { type: Date, default: null },
  cancelledAt:         { type: Date, default: null },
  // Set when the first renewal payment fails; cleared on successful payment.
  // Widget chat is blocked once this is older than the 5-day grace window.
  pastDueSince:        { type: Date, default: null },
  cancelAtPeriodEnd:   { type: Boolean, default: false },
  cancelReason:        { type: String, default: null },

  // Extra credits purchased via one-time top-up — added to monthly allowance
  // ── Add-ons (extra items on the same Stripe subscription) ────────────────
  // Synced from Stripe's subscription items by the webhook; quantity for a
  // project-scoped add-on is the number of projects paying for it. A
  // cancelled add-on keeps `endsAt` so access runs to the end of the paid
  // period even though the Stripe item is already gone (no refunds).
  addons: [{
    key:          { type: String, required: true },
    quantity:     { type: Number, default: 1 },
    stripeItemId: { type: String, default: null },
    status:       { type: String, enum: ['active', 'cancelling'], default: 'active' },
    startedAt:    { type: Date, default: Date.now },
    endsAt:       { type: Date, default: null },   // set when cancelling
    // The proration charge was not collected (bank wants the cardholder).
    // The add-on grants nothing until Stripe reports the invoice paid.
    pendingPayment:    { type: Boolean, default: false },
    pendingInvoiceUrl: { type: String, default: null },
    // Coupon redeemed on this add-on — one use per customer, like plans
    coupon:            { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon', default: null },
  }],

  // Tokens handed to chats that are still in flight. Each request reserves
  // its budget before the model is called and releases it after the usage
  // row is written, so parallel requests cannot all spend the same remaining
  // credits (widgetService.reserveTokenBudget). Reset to 0 at server start.
  reservedTokens: { type: Number, default: 0 },

  // Failed-renewal handling: 24h grace from the first failure with two
  // automatic charge retries inside it, then bots stop until it's paid.
  paymentRetries: {
    count:  { type: Number, default: 0 },
    lastAt: { type: Date, default: null },
  },

  bonusCredits:        { type: Number, default: 0 },
  // Enterprise metered billing — overage tokens already invoiced in the
  // current monthly window, and which window that count belongs to (the
  // counter resets when the window rolls)
  usageBilledTokens:      { type: Number, default: 0 },
  usageBilledWindowStart: { type: Date, default: null },
  // Track credit usage alerts sent this monthly usage window
  creditAlert50Sent:   { type: Boolean, default: false },
  creditAlert90Sent:   { type: Boolean, default: false },
  creditAlert100Sent:  { type: Boolean, default: false },
  // Start of the monthly window the alert flags refer to — when the window
  // rolls (relevant for yearly subs), the flags are reset by the alert cron
  creditAlertWindowStart: { type: Date, default: null },

  // Scheduled plan change (downgrade) — applied at next renewal via webhook
  pendingPlanChange: {
    planId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', default: null },
    priceId:   { type: String, default: null },  // Stripe price ID for the new plan
    scheduleId: { type: String, default: null }, // Stripe subscription schedule (cross-interval downgrades)
    // Stripe price the customer was on when the change was scheduled —
    // restored on cancel-plan-change (protects grandfathered pricing)
    previousPriceId: { type: String, default: null },
    interval:  { type: String, default: null },
    type:      { type: String, enum: ['downgrade', 'upgrade'], default: null },
    effectiveDate: { type: Date, default: null },
  },
}, { timestamps: true });

subscriptionSchema.index({ user: 1, status: 1 });
// One local row per Stripe subscription — confirm() and the webhook can race
// to create it; the loser falls back to the winner's row.
subscriptionSchema.index({ 'stripe.subscriptionId': 1 }, { unique: true, partialFilterExpression: { 'stripe.subscriptionId': { $type: 'string' } } });
subscriptionSchema.index({ 'razorpay.subscriptionId': 1 }, { sparse: true });

module.exports = mongoose.models.Subscription || mongoose.model('Subscription', subscriptionSchema);
