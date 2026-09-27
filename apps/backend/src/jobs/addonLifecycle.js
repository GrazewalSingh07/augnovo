/**
 * Hourly billing housekeeping:
 *  1. Add-ons whose paid period has run out (status 'cancelling', endsAt in
 *     the past) are removed. For the custom-domain add-on the project's
 *     portal domain and its CloudFront tenant are torn down — we pay AWS per
 *     tenant, so nothing may keep serving once the customer stopped paying.
 *  2. Failed renewals: two automatic charge retries inside the 24-hour grace
 *     window (at ~12h and ~24h after the first failure). Bots stop at 24h
 *     regardless (see widgetService PAST_DUE_GRACE_HOURS).
 */
const { Subscription, Project, PortalLink } = require('@augnovo/db');
const { invalidateEntitlements } = require('../services/entitlementsService');
const portalDomainService = require('../services/portalDomainService');

const RETRY_AFTER_HOURS = [12, 24];

const expireAddons = async () => {
  const now = new Date();
  let expired = 0;

  // Account-scoped add-ons
  const subs = await Subscription.find({ 'addons.status': 'cancelling', 'addons.endsAt': { $lte: now } }).select('user addons').lean();
  for (const sub of subs) {
    await Subscription.updateOne({ _id: sub._id }, { $pull: { addons: { status: 'cancelling', endsAt: { $lte: now } } } });
    invalidateEntitlements(sub.user);
    expired++;
  }

  // Per-project custom domains
  const projects = await Project.find({ 'customDomainAddon.status': 'cancelling', 'customDomainAddon.endsAt': { $lte: now } }).select('owner name').lean();
  for (const project of projects) {
    const links = await PortalLink.find({ project: project._id, 'customDomain.domain': { $exists: true, $ne: null } }).select('_id customDomain').lean();
    for (const link of links) {
      try {
        await portalDomainService.removeCustomDomain(link._id, project.owner);
        console.log(`[addons] removed custom domain ${link.customDomain?.domain} from project ${project.name} (add-on ended)`);
      } catch (e) {
        console.error(`[addons] failed to remove domain for project ${project._id}:`, e.message);
      }
    }
    await Project.updateOne({ _id: project._id }, { $set: { 'customDomainAddon.status': 'none', 'customDomainAddon.endsAt': null } });
    invalidateEntitlements(project.owner);
    expired++;
  }
  return expired;
};

const retryFailedPayments = async () => {
  const billing = require('../services/billing');
  if (typeof billing.retryPayment !== 'function') return 0;
  const now = Date.now();
  const subs = await Subscription.find({ status: 'past_due', pastDueSince: { $ne: null }, 'stripe.subscriptionId': { $ne: null } })
    .select('user pastDueSince paymentRetries').lean();
  let attempted = 0;
  for (const sub of subs) {
    const count = sub.paymentRetries?.count || 0;
    if (count >= RETRY_AFTER_HOURS.length) continue;
    const dueAt = new Date(sub.pastDueSince).getTime() + RETRY_AFTER_HOURS[count] * 3600 * 1000;
    if (now < dueAt) continue;
    await Subscription.updateOne({ _id: sub._id }, { $set: { 'paymentRetries.count': count + 1, 'paymentRetries.lastAt': new Date() } });
    attempted++;
    try {
      const result = await billing.retryPayment(sub.user);
      console.log(`[billing] auto-retry ${count + 1}/${RETRY_AFTER_HOURS.length} for sub ${sub._id}: ${result?.paid ? 'paid' : 'still unpaid'}`);
    } catch (e) {
      console.error(`[billing] auto-retry ${count + 1} for sub ${sub._id} failed:`, e.message);
    }
  }
  return attempted;
};

module.exports = { expireAddons, retryFailedPayments };
