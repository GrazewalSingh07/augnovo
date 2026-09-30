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
  async cancelPlanChange(_userId) { throw this._unsupported('cancelPlanChange'); }

  /** Add-ons: catalog + current state, quote, enable, cancel-at-period-end */
  async getAddons(_userId) { throw this._unsupported('getAddons'); }
  async resolveAddonKey(_userId, featureKey) { return featureKey; }
  async previewAddon(_userId, _key, _opts) { throw this._unsupported('previewAddon'); }
  async addAddon(_userId, _key, _opts) { throw this._unsupported('addAddon'); }
  async removeAddon(_userId, _key, _opts) { throw this._unsupported('removeAddon'); }
  async revertAddon(_userId, _key, _opts) { throw this._unsupported('revertAddon'); }

  /** Preview proration for an upgrade without executing it */
  async previewUpgrade(_userId, _planId, _interval) { throw this._unsupported('previewUpgrade'); }

  /** One-time credit top-up checkout */
  async buyCredits(_userId, _couponCode, _amount) { throw this._unsupported('buyCredits'); }

  /** Retry a failed renewal payment (saved card, else hosted invoice URL) */
  async retryPayment(_userId) { throw this._unsupported('retryPayment'); }

  /** Daily credit usage alert sweep — providers without it are skipped */
  async sendCreditAlerts() {}

  /** Daily enterprise metered usage billing — providers without it are skipped */
  async billAllEnterpriseUsage() {}

  /** Consistent 501 for provider-unsupported operations (routes surface the message) */
  _unsupported(method) {
    return Object.assign(
      new Error(`${method} is not supported by the ${this.name} payment provider`),
      { status: 501 },
    );
  }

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
