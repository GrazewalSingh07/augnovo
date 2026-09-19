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

  // Billing period this payment covers
  periodStart:  { type: Date, default: null },
  periodEnd:    { type: Date, default: null },
  description:  { type: String, default: '' },
}, { timestamps: true });

paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ 'razorpay.paymentId': 1 }, { sparse: true });
paymentSchema.index({ 'stripe.paymentIntentId': 1 }, { sparse: true });
paymentSchema.index({ 'stripe.invoiceId': 1 }, { sparse: true });

module.exports = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
