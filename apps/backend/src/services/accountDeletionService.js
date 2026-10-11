const { User, Subscription } = require('@augnovo/db');
const { invalidateEntitlements } = require('./entitlementsService');
const { invalidateOwnerStatus } = require('./ownerStatus');

// "Delete account" in Settings DEACTIVATES the account. Nothing the owner
// built is removed — projects, bots, knowledge (records, S3 files, AI index),
// conversations, leads, portals, team and client access all stay exactly as
// they were. While deactivated:
//   • the dashboard refuses the owner's existing sessions (middleware/auth.js)
//   • every bot answers with the "unavailable" message and serves no config
//     (widgetService.assertOwnerActive)
//   • every client portal returns 404 (routes/portal.js resolvePortalToken)
//   • background workers skip the owner's queued documents and sessions
//   • the paid subscription is set to cancel at period end so nothing renews
// Signing in again with the password reactivates everything in one step
// (authService.login → reactivateAccount).
//
// Six months after deactivation the product data is erased for good, with
// warning emails first — see accountRetentionService. `deletedAt` is set by
// that purge (and by any support-side erasure) and honoured everywhere.

const DELETED_EMAIL_MESSAGE =
  'This email address belonged to an account that was deleted and cannot be used to create a new account. ' +
  'Contact support@augnovo.com if you need help.';

const DEACTIVATED_EMAIL_MESSAGE =
  'This account is deactivated, not deleted. Log in with your existing password to reactivate it — everything is still there.';

const httpError = (message, status) => Object.assign(new Error(message), { status });

const deactivateAccount = async (userId) => {
  const user = await User.findById(userId);
  if (!user) throw httpError('User not found', 404);
  if (user.deletedAt) throw httpError('This account has already been deleted', 410);
  if (user.deactivatedAt) throw httpError('This account is already deactivated', 409);

  // Stop renewals. The subscription itself stays (cancel at period end) so a
  // quick return keeps the plan; resumeSubscription undoes it on reactivation.
  // A missing paid subscription (404) or an unconfigured provider (500 in dev)
  // is fine; a real gateway failure aborts so a paying customer is never left
  // being charged for an account they cannot reach.
  try {
    const billing = require('./billing');
    const current = await Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] }, 'stripe.subscriptionId': { $ne: null } }).select('status').lean();
    if (current?.status === 'past_due' && typeof billing.cancelForNonPayment === 'function') {
      // Unpaid already: end it now (open invoice voided) rather than leave
      // the automatic retry to charge an account nobody can reach.
      await billing.cancelForNonPayment(userId);
    } else {
      await billing.cancelSubscription(userId);
    }
  } catch (err) {
    if (err?.status !== 404 && err?.status !== 500) {
      console.error('[account-deactivate] subscription cancel failed:', err.message);
      throw httpError(
        'We could not pause your subscription, so your account was not deactivated. Please try again or email support@augnovo.com.',
        502,
      );
    }
  }

  // Bumping passwordChangedAt revokes every JWT ever issued for the account,
  // so a session left open in another browser dies with the deactivation
  // instead of coming back to life when the owner reactivates.
  user.set({ deactivatedAt: new Date(), passwordChangedAt: new Date(), purgeWarnings: [] });
  await user.save();
  invalidateEntitlements(userId);
  invalidateOwnerStatus(userId);
  // Tell the owner what happens next and when the data would be erased.
  const { sendDeactivationEmail } = require('./accountRetentionService');
  sendDeactivationEmail(user).catch((e) => console.error('[account-deactivate] email failed:', e.message));
  return { deactivatedAt: user.deactivatedAt };
};

// Called from login once the password has matched.
const reactivateAccount = async (user) => {
  user.deactivatedAt = null;
  user.purgeWarnings = [];
  await user.save();
  invalidateEntitlements(user._id);
  invalidateOwnerStatus(user._id);

  // Undo the cancel-at-period-end if the paid period is still running. If
  // the period already ended the subscription is gone and the owner is on
  // Free until they pick a plan again — nothing to resume.
  const sub = await Subscription.findOne({ user: user._id, status: 'active', cancelAtPeriodEnd: true, 'stripe.subscriptionId': { $ne: null } }).lean();
  if (sub) {
    try {
      const billing = require('./billing');
      await billing.resumeSubscription(user._id);
    } catch (err) {
      console.error('[account-reactivate] subscription resume failed:', err.message);
    }
  }
  return { reactivatedAt: new Date() };
};

module.exports = { deactivateAccount, reactivateAccount, DELETED_EMAIL_MESSAGE, DEACTIVATED_EMAIL_MESSAGE };
