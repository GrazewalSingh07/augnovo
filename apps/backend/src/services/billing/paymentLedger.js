/**
 * Exactly-once helpers for the payment ledger.
 *
 * Stripe/Razorpay redeliver webhooks on any non-2xx or timeout, and two
 * replicas can process the same redelivery concurrently. findOne-then-create
 * dedupe checks are therefore racy. Instead every ledger write carries a
 * deterministic `dedupeKey` backed by a partial UNIQUE index on Payment
 * (see packages/db/src/models/Payment.js) — the database, not application
 * code, is the arbiter of "already processed".
 */
const { Payment } = require('@augnovo/db');

/**
 * Insert a Payment row exactly once per dedupeKey.
 * Returns the created doc, or null when a previous/concurrent delivery
 * already created it (unique-index loser). Any other error propagates so the
 * webhook 500s and the provider retries.
 */
async function createPaymentOnce(fields) {
  try {
    return await Payment.create(fields);
  } catch (err) {
    if (err && err.code === 11000) return null;
    throw err;
  }
}

/**
 * Atomically claim the one-time side effect attached to a payment (e.g.
 * granting top-up credits). Returns true for exactly one caller per payment,
 * even across replicas — and remains crash-safe: if the delivery that CREATED
 * the row died before performing the side effect, a later redelivery finds
 * creditsGranted:false and takes over.
 */
async function claimCreditsGrant(paymentId) {
  const claimed = await Payment.findOneAndUpdate(
    { _id: paymentId, creditsGranted: false },
    { $set: { creditsGranted: true } },
  );
  return !!claimed;
}

module.exports = { createPaymentOnce, claimCreditsGrant };
