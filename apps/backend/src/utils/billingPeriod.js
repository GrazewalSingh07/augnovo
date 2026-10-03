// Monthly usage window for a subscription.
//
// Credit allowances (limits.creditsPerMonth) are monthly, but a yearly
// subscription's currentPeriodStart is up to 12 months old — counting usage
// from there would give yearly customers one month of credits for the whole
// year. The window is therefore the most recent monthly anniversary of
// currentPeriodStart that is <= now.

function addMonthsClamped(date, months) {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  // Clamp to the last day of the target month (Jan 31 + 1mo -> Feb 28/29)
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

function monthlyWindowStart(sub, asOf = null) {
  const start = sub?.currentPeriodStart ? new Date(sub.currentPeriodStart) : null;
  if (!start || Number.isNaN(start.getTime())) {
    const n = asOf ? new Date(asOf) : new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  }

  // Step monthly for EVERY interval, not just yearly. For a healthy monthly
  // sub this is a no-op (elapsed < 1 month → the anchor itself). But if a
  // renewal webhook is ever missed and currentPeriodStart goes stale, the
  // window still rolls forward — otherwise months of usage would be compared
  // against a single month's allowance (billing/blocking customers wrongly).
  const now = asOf ? new Date(asOf) : new Date();
  const monthsElapsed = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  let window = addMonthsClamped(start, Math.max(0, monthsElapsed));
  if (window > now) window = addMonthsClamped(start, Math.max(0, monthsElapsed - 1));
  return window;
}

module.exports = { monthlyWindowStart, addMonthsClamped };
