require('dotenv').config();
require('express-async-errors');

// Sentry MUST be initialized before requiring express (patches its internals
// for stack trace fidelity). No-ops when SENTRY_DSN is unset — safe in dev.
const Sentry = require('@sentry/node');
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'development',
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0.1),
    release: process.env.SENTRY_RELEASE,
  });
}

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { connectDB } = require('@augnovo/db');
const { PORT, DASHBOARD_URL } = require('./config');
const errorHandler = require('./middleware/errorHandler');

const app = express();

connectDB();

// Sessions from before read-tracking existed have no readAt field at all.
// Treat them as read once (as of their last message) so the owner's history
// does not light up as hundreds of unread chats on the first deploy. New
// sessions are created with readAt: null and show as unread. Idempotent —
// after the first run nothing matches.
const { mongoose: _mongoose, Session: _Session, Subscription: _Subscription } = require('@augnovo/db');
_mongoose.connection.once('open', () => {
  // In-flight chat reservations are process-local; a restart orphans them.
  _Subscription.updateMany({ reservedTokens: { $ne: 0 } }, { $set: { reservedTokens: 0 } })
    .then((r) => { if (r.modifiedCount) console.log(`[startup] cleared ${r.modifiedCount} stale token reservation(s)`); })
    .catch((e) => console.error('[startup] reservation reset failed:', e.message));
  const Session = _Session;
  Session.updateMany(
    { readAt: { $exists: false } },
    [{ $set: { readAt: { $ifNull: ['$endedAt', '$updatedAt'] } } }],
  ).then((r) => { if (r.modifiedCount) console.log(`[startup] marked ${r.modifiedCount} pre-existing session(s) as read`); })
    .catch((e) => console.error('[startup] session readAt backfill failed:', e.message));
});

// Behind a reverse proxy/ALB, set TRUST_PROXY to the number of hops so
// req.ip (and every rate limiter keyed on it) sees the real client address.
// Off by default — enabling it without a proxy makes X-Forwarded-For spoofable.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);

// contentSecurityPolicy off — we serve raw JSON, not HTML pages, and the
// embed script is loaded from a different origin. crossOriginResourcePolicy
// off so the widget can fetch from chat.augnovo.com without CORP blocking.
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: false,
}));

// Widget endpoints must accept any origin — the widget is embedded on customer
// websites and the PWA (slug.chat.augnovo.com) fetches its config/manifest
// cross-origin. No credentials; auth is the per-bot key + origin check.
const widgetCors = cors({ origin: true, credentials: false });
app.use('/api/widget', widgetCors);

// All other routes: restrict to the dashboard/admin origins with credentials.
// /api/widget is EXCLUDED from this credentialed handler — otherwise a widget
// response could carry a reflected origin together with Allow-Credentials.
// The wildcard *.augnovo.com regex is gone on purpose: customer-facing chat
// subdomains must never get credentialed CORS against the dashboard API.
const TRUSTED_ORIGINS = new Set([
  'https://app.augnovo.com',
  'https://heimdall.augnovo.com',
]);
const dashboardCors = cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true); // server-to-server or same-origin
    if (TRUSTED_ORIGINS.has(origin)) return cb(null, true);
    // Client-portal subdomains (acme.portal.augnovo.com) — Augnovo-served
    // pages, needed for /api/portal and /api/client-auth calls
    if (/^https:\/\/[a-z0-9-]+\.portal\.augnovo\.com$/.test(origin)) return cb(null, true);
    if (process.env.NODE_ENV !== 'production' && /^http:\/\/[a-z0-9-]+\.portal\.localhost(:\d+)?$/.test(origin)) return cb(null, true);
    if (process.env.NODE_ENV !== 'production' && /^http:\/\/localhost/.test(origin)) return cb(null, true);
    // Customer-owned portal domains (CNAMEd onto our CloudFront) — DB-backed
    // allow-list with a 60s cache; HTTPS-only, checked last so the static
    // rules above stay the fast path. Portal API calls are normally
    // same-origin (no Origin header), so this mostly covers preflights.
    const { isPortalCustomOrigin } = require('./services/portalDomainService');
    isPortalCustomOrigin(origin).then((ok) => cb(null, ok)).catch(() => cb(null, false));
  },
  credentials: true,
});
app.use((req, res, next) => {
  if (req.path.startsWith('/api/widget')) return next();
  return dashboardCors(req, res, next);
});

// Stripe webhook — raw body required before express.json() parses it
app.post('/api/billing/webhook', express.raw({ type: 'application/json' }), require('./routes/billing').webhookHandler);

// 1 MB is generous for any form here; documents go through multer, not JSON.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(require('./middleware/sanitizeInput').sanitizeInput);

app.get('/', (req, res) => res.json({ status: 'ok' }));
app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/auth',     require('./routes/auth'));
app.use('/api/projects', require('./routes/projects'));
app.use('/api/bots',     require('./routes/bots'));
app.use('/api/bots',     require('./routes/documents'));
app.use('/api/bots',     require('./routes/connectors'));
app.use('/api/google',   require('./routes/google'));
app.use('/api/microsoft', require('./routes/microsoft'));
app.use('/api/bots',     require('./routes/chat'));
app.use('/api/widget',    require('./routes/widget'));
app.use('/api/billing',   require('./routes/billing'));
app.use('/api/analytics', require('./routes/analytics'));
app.use('/api/exports',   require('./routes/exports'));
app.use('/api/bots',      require('./routes/crawl'));
app.use('/api/bots/:botId/gdpr', require('./routes/gdpr'));
app.use('/api/portal',      require('./routes/portal'));
app.use('/api/client-auth', require('./routes/clientAuth'));
app.use('/api/offers',    require('./routes/offers'));
app.use('/api',           require('./routes/team'));

// Sentry error handler — before the app's errorHandler so it captures first.
// @sentry/node v8 auto-installs the handler when init is called, but calling
// setupExpressErrorHandler explicitly is safer for older versions.
if (process.env.SENTRY_DSN && Sentry.setupExpressErrorHandler) {
  Sentry.setupExpressErrorHandler(app);
}

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Backend running on port ${PORT}`);

  // Analytics cron jobs
  const cron = require('node-cron');
  const { aggregateDay, refreshSnapshots } = require('./jobs/aggregateDailyAnalytics');
  const { summarizeIdleSessions } = require('./jobs/summarizeSessions');

  // Refresh bot analytics snapshots every 10 minutes
  // This is what the dashboard reads — zero aggregation at query time
  cron.schedule('*/10 * * * *', async () => {
    try {
      const count = await refreshSnapshots();
      console.log(`[cron] Refreshed ${count} analytics snapshots`);
    } catch (e) {
      console.error('[cron] Snapshot refresh failed:', e.message);
    }
  });

  // Nightly daily rollup at 2 AM — aggregates yesterday into DailyAnalytics
  // for historical time-series charts
  cron.schedule('0 2 * * *', async () => {
    try {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const count = await aggregateDay(yesterday);
      console.log(`[cron] Daily rollup: ${count} bot-days aggregated`);
    } catch (e) {
      console.error('[cron] Daily rollup failed:', e.message);
    }
  });

  // Also aggregate today every hour so time-series charts stay current
  cron.schedule('5 * * * *', async () => {
    try {
      await aggregateDay(new Date());
    } catch (e) {
      console.error('[cron] Hourly today-rollup failed:', e.message);
    }
  });

  // Add-on expiry + failed-payment retries, hourly
  const { expireAddons, retryFailedPayments } = require('./jobs/addonLifecycle');
  cron.schedule('20 * * * *', async () => {
    try {
      const expired = await expireAddons();
      if (expired > 0) console.log(`[cron] Expired ${expired} add-on(s)`);
      const retried = await retryFailedPayments();
      if (retried > 0) console.log(`[cron] Attempted ${retried} renewal retry(ies)`);
    } catch (e) {
      console.error('[cron] Add-on lifecycle failed:', e.message);
    }
  });

  // Google Doc connectors: pick up edits without the owner visiting the
  // dashboard. One Drive metadata read per doc per run; a changed doc is
  // re-fetched and queued for indexing (credits are checked by the queue).
  const { syncAllDocs } = require('./services/connectorService');
  cron.schedule('*/15 * * * *', async () => {
    try {
      const r = await syncAllDocs();
      if (r.checked || r.failed) console.log(`[cron] Docs sync: ${r.checked} checked, ${r.changed} changed, ${r.skipped} skipped, ${r.failed} failed`);
    } catch (e) {
      console.error('[cron] Docs sync failed:', e.message);
    }
  });

  // Summarize idle sessions every 5 minutes — keeps the Leads & Chats tab
  // useful (each finished conversation gets a 1-2 sentence overview).
  cron.schedule('*/5 * * * *', async () => {
    try {
      const { processed } = await summarizeIdleSessions();
      if (processed > 0) console.log(`[cron] Summarized ${processed} session(s)`);
    } catch (e) {
      console.error('[cron] Session summarization failed:', e.message);
    }
  });

  // Document processing queue — every 15s tops up to MAX_CONCURRENT_DOCS
  // parallel jobs, one doc per bot at a time
  const { processNext } = require('./jobs/processDocumentQueue');
  const { Document } = require('@augnovo/db');

  // On startup: reset any stuck "processing" docs back to "queued"
  Document.updateMany({ status: 'processing' }, { status: 'queued' })
    .then(r => { if (r.modifiedCount) console.log(`[queue] reset ${r.modifiedCount} stuck doc(s) to queued`); })
    .catch(() => {});

  cron.schedule('*/15 * * * * *', async () => {
    try { await processNext(); } catch (e) { console.error('[queue] error:', e.message); }
  });

  // Enterprise metered billing — pushes unbilled token usage to Stripe as
  // pending invoice items daily at 03:15 UTC; Stripe sweeps them into the
  // next monthly platform-fee invoice.
  cron.schedule('15 3 * * *', async () => {
    try {
      const billing = require('./services/billing');
      if (typeof billing.billAllEnterpriseUsage === 'function') {
        await billing.billAllEnterpriseUsage();
        console.log('[cron] Enterprise usage billed');
      }
    } catch (e) {
      console.error('[cron] Enterprise usage billing failed:', e.message);
    }
  });

  // Deactivated accounts: warn at 30/7/1 days, then erase product data six
  // months after deactivation (accountRetentionService). Daily, 04:30 UTC.
  cron.schedule('30 4 * * *', async () => {
    try {
      const { runRetention } = require('./services/accountRetentionService');
      const r = await runRetention();
      if (r.candidates) console.log(`[cron] Account retention: ${r.candidates} deactivated, ${r.warned} warned, ${r.purged} purged, ${r.failed} failed`);
    } catch (e) {
      console.error('[cron] Account retention failed:', e.message);
    }
  });

  // Seed bot templates (idempotent — skips if already populated)
  const { seedBotTemplates } = require('./seeds/botTemplates');
  seedBotTemplates().catch(e => console.error('[seed] Bot templates failed:', e.message));

  // Run initial snapshot + today rollup 30s after startup
  setTimeout(async () => {
    try {
      await refreshSnapshots();
      await aggregateDay(new Date());
      console.log('[cron] Initial analytics refresh complete');
    } catch (e) {
      console.error('[cron] Initial refresh failed:', e.message);
    }
  }, 30000);
});
