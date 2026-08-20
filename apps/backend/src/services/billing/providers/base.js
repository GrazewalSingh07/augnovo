/**
 * Payment gateway provider interface.
 * Every provider must implement all methods below.
 * Throw a NotImplementedError for anything not supported.
 */
class PaymentProvider {
  /** Human-readable name returned in API responses so the frontend knows which UI to render */
  get name() { throw new Error('Provider must define name'); }

  /** List all active plans from MongoDB */
  async getPlans() { throw new Error('Not implemented: getPlans'); }

  /** Fetch active subscription for a user (with usage stats) */
  async getSubscription(_userId) { throw new Error('Not implemented: getSubscription'); }

  /**
   * Start checkout for a plan. Returns an object the frontend uses to
   * render the payment UI. Shape varies by provider but always includes:
   *   { provider, plan, interval, currentPlan, ...providerSpecificFields }
   *
   * Stripe:   { clientSecret, subscriptionId }
   * Razorpay: { subscriptionId, keyId, amount, currency }
   */
  async createCheckoutSession(_userId, _planId, _interval) {
    throw new Error('Not implemented: createCheckoutSession');
  }

  /**
   * Confirm/verify payment after the frontend completes the UI flow.
   * Accepts provider-specific data:
   *   Stripe:   { paymentIntentId }
   *   Razorpay: { paymentId, subscriptionId, signature }
   * Returns the activated Subscription document.
   */
  async confirm(_userId, _data) { throw new Error('Not implemented: confirm'); }

  /** Cancel at end of current billing period */
  async cancelSubscription(_userId) { throw new Error('Not implemented: cancelSubscription'); }

  /** Undo a pending cancellation */
  async resumeSubscription(_userId) { throw new Error('Not implemented: resumeSubscription'); }

  /** Reactivate a cancelled subscription — creates a new checkout for the last plan */
  async reactivateSubscription(_userId) { throw new Error('Not implemented: reactivateSubscription'); }

  /** Cancel a pending scheduled plan change (downgrade) */
  async cancelPlanChange(_userId) { throw new Error('Not implemented: cancelPlanChange'); }

  /** Return a URL for the provider's hosted billing portal (update card, invoices, etc.) */
  async getPortalUrl(_userId) { return null; }

  /** List saved payment methods for a user */
  async getPaymentMethods(_userId) { return []; }

  /** List payment history for a user */
  async getPayments(_userId) { throw new Error('Not implemented: getPayments'); }

  /**
   * Verify and process an inbound webhook.
   * @param {Buffer|string} rawBody  - raw request body (before JSON parse)
   * @param {string}        signature - provider-specific signature header value
   */
  async handleWebhook(_rawBody, _signature) { throw new Error('Not implemented: handleWebhook'); }
}

module.exports = PaymentProvider;
