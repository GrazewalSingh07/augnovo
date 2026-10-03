const { mongoose } = require('../connection');

const paymentSchema = new mongoose.Schema({
  user:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  subscription: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription', default: null },
  amount:       { type: Number, required: true }, // in smallest unit (pence/paise)
  amountUsd:    { type: Number, default: null },  // display amount in major units (legacy name — holds GBP)
  currency:     { type: String, default: 'gbp' },
  status:       { type: String, enum: ['succeeded', 'failed', 'pending', 'refunded'], default: 'pending' },

  // Cumulative amount refunded so far, in smallest unit
  refundedAmount: { type: Number, default: 0 },

  // Hosted invoice / PDF link (cached from the provider)
  invoiceUrl:   { type: String, default: null },

  // ── Razorpay (parked provider) ────────────────────────────────────────────
  razorpay: {
    paymentId:      { type: String, default: null },
    subscriptionId: { type: String, default: null },
    orderId:        { type: String, default: null }, // legacy order-based
    invoiceId:      { type: String, default: null },
  },

  // ── Stripe (active gateway) ───────────────────────────────────────────────
  stripe: {
    paymentIntentId: { type: String, default: null },
    invoiceId:       { type: String, default: null },
    refundId:        { type: String, default: null }, // set on refund records
  },

  // Coupon redeemed on this payment (credit top-ups) — one use per customer
  coupon:       { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon', default: null },

  // Billing period this payment covers
  periodStart:  { type: Date, default: null },
  periodEnd:    { type: Date, default: null },
  description:  { type: String, default: '' },

  // Deterministic idempotency key set by every webhook/ledger write path
  // (e.g. "stripe:topup:cs_xxx", "stripe:inv:in_xxx:succeeded"). The partial
  // UNIQUE index below makes the DB the arbiter of duplicate deliveries —
  // see services/billing/paymentLedger.js. Omitted (not null) on rows that
  // have no idempotency semantics.
  dedupeKey:    { type: String },

  // Set true by the single delivery that won the right to apply this
  // payment's one-time side effect (credit top-up grant). false = side effect
  // still owed; absent = payment has no side effect.
  creditsGranted: { type: Boolean },
}, { timestamps: true });

paymentSchema.index({ user: 1, createdAt: -1 });
// Lookup indexes (non-unique on purpose: refund rows legitimately share the
// original charge's paymentIntentId).
paymentSchema.index({ 'razorpay.paymentId': 1 }, { sparse: true });
paymentSchema.index({ 'stripe.paymentIntentId': 1 }, { sparse: true });
paymentSchema.index({ 'stripe.invoiceId': 1 }, { sparse: true });
// Idempotency arbiter. Partial (not sparse): only rows that carry a string
// dedupeKey participate, so legacy rows without the field are unaffected.
paymentSchema.index(
  { dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } },
);

module.exports = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
