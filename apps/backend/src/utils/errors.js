/**
 * Structured error thrown by entitlements guards. The errorHandler turns this
 * into a 402 Payment Required with a machine-readable body so the frontend can
 * open the upgrade modal with concrete context.
 */
class PlanLimitError extends Error {
  constructor({ code = 'PLAN_LIMIT_EXCEEDED', feature, resource, currentPlan, requiredPlan, current, limit, message }) {
    super(message || `Plan limit reached${feature ? ` for feature: ${feature}` : ''}${resource ? ` (${resource}: ${current}/${limit})` : ''}`);
    this.name = 'PlanLimitError';
    this.status = 402;
    this.code = code;
    this.feature = feature;
    this.resource = resource;
    this.currentPlan = currentPlan;
    this.requiredPlan = requiredPlan;
    this.current = current;
    this.limit = limit;
  }

  toResponse() {
    return {
      code: this.code,
      message: this.message,
      feature: this.feature,
      resource: this.resource,
      currentPlan: this.currentPlan,
      requiredPlan: this.requiredPlan,
      current: this.current,
      limit: this.limit,
      upgradeUrl: '/billing',
      ...(this.projectId ? { projectId: this.projectId } : {}),
    };
  }
}

module.exports = { PlanLimitError };
