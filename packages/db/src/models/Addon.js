const { mongoose } = require('../connection');

// Paid add-ons sold on top of a plan. Two scopes:
//   account — one flat line on the subscription (quantity 1); unlocks the
//             feature for every project and bot the account owns.
//   project — one Stripe subscription item whose quantity = the number of
//             projects it is switched on for; each project pays the price.
// Add-ons are billed as extra items on the SAME Stripe subscription as the
// plan, so they share its renewal date, invoice and payment method. Prices
// carry metadata.addon = key so the provider can tell plan items from
// add-on items on a subscription.
const addonSchema = new mongoose.Schema({
  key:         { type: String, required: true, unique: true }, // 'connectors' | 'customDomain'
  name:        { type: String, required: true },
  description: { type: String, default: '' },
  scope:       { type: String, enum: ['account', 'project'], required: true },
  price:       { type: Number, required: true },  // GBP per month (per unit for project scope)
  featureKey:  { type: String, required: true },  // entitlement it unlocks (Plan.features key)
  isActive:    { type: Boolean, default: true },
  sortOrder:   { type: Number, default: 0 },
  stripe: {
    productId:      { type: String, default: null },
    monthlyPriceId: { type: String, default: null },
    yearlyPriceId:  { type: String, default: null }, // 12× monthly — Stripe needs one interval per subscription
    // Stripe also needs every item on a subscription to share a currency.
    // Plans are GBP today; a few legacy subscriptions are USD, so the same
    // numbers exist in USD and the provider picks by the subscription's currency.
    usdMonthlyPriceId: { type: String, default: null },
    usdYearlyPriceId:  { type: String, default: null },
  },
}, { timestamps: true });

module.exports = mongoose.models.Addon || mongoose.model('Addon', addonSchema);
