const { mongoose } = require('../connection');

const paymentSchema = new mongoose.Schema({
  user:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  subscription: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription', default: null },
  amount:       { type: Number, required: true }, // in smallest unit (paise/cents)
  amountUsd:    { type: Number, default: null },  // display amount in USD
  currency:     { type: String, default: 'inr' },
  status:       { type: String, enum: ['succeeded', 'failed', 'pending', 'refunded'], default: 'pending' },

  // ── Razorpay (active gateway) ─────────────────────────────────────────────
  razorpay: {
    paymentId:      { type: String, default: null },
    subscriptionId: { type: String, default: null },
    orderId:        { type: String, default: null }, // legacy order-based
    invoiceId:      { type: String, default: null },
  },

  // ── Stripe (dead code — kept for potential future use) ────────────────────
  stripe: {
    paymentIntentId: { type: String, default: null },
    invoiceId:       { type: String, default: null },
  },

  // Billing period this payment covers
  periodStart:  { type: Date, default: null },
  periodEnd:    { type: Date, default: null },
  description:  { type: String, default: '' },
}, { timestamps: true });

paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ 'razorpay.paymentId': 1 }, { sparse: true });

module.exports = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
