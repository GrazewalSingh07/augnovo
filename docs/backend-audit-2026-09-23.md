# Backend audit — 2026-09-23

> **Status (2026-09-23):** All P0s and the P1 concurrency/auth/spend bugs are
> FIXED in commits `08f8fd0`, `536f32a`, `43e616b`, `d77182c`, `88c65da`
> (the last one addresses findings from a code review of the fixes).
> Still open: P1 money-semantics (Plan.price USD/GBP split, amountUsd naming),
> Stripe API-version fragility, analytics timezone/returning-visitor bugs,
> account-deletion orphans, unbounded CSV exports, /check-email oracle — and
> all of P2/P3 (dead code, separation, duplication, config, magic numbers,
> multi-replica cron locking).

Scope: `apps/backend` (~10,400 lines). Method: full read of all routes, controllers,
middleware, services, jobs and utils by three parallel reviewers, with the highest-severity
claims independently re-verified against the code (marked ✅). Same categories as the
ai-service audit: real bugs, separation of concerns, duplication, config hygiene, magic
numbers, dead code.

---

## P0 — Critical (money, data corruption, security)

1. ✅ **Payment webhook dedupe has no unique index — credits can double-grant.**
   `packages/db/src/models/Payment.js:39-41` indexes on `stripe.paymentIntentId`/`invoiceId`/
   `razorpay.paymentId` are `sparse` but NOT `unique`. Every dedupe is check-then-act
   (`stripe.js:1115` findOne → create → `$inc bonusCredits`): concurrent webhook redelivery
   grants credits twice. Same pattern at stripe.js:944/973/182/1293, razorpay.js:195/225.
   Inverse bug: Payment row is written *before* the `$inc` (stripe.js:1127-1141) — a crash
   between the two means payment recorded, credits never granted, and redelivery no-ops.
   **Fix:** unique indexes + write Payment and credits in the right order (or transaction).

2. ✅ **Every successful crawl gets overwritten to `cancelled` / 0 pages.**
   `src/routes/crawl.js:60-68` — `req.on('close')` fires on normal completion too (verified
   empirically on the installed Node runtime: close fires with `writableEnded=true`). The
   completed status write happens first, then the close handler stomps it.
   **Fix:** guard with `res.writableEnded`.

3. ✅ **Guard-rail and SSRF rejections return 500, not 400.**
   `src/utils/guardRails.js:59` and `src/utils/validateUrl.js:58,64,73,91` set
   `err.statusCode = 400`, but `errorHandler.js:49` and `controllerWrapper.js:6` read
   `err.status`. Nothing anywhere reads `statusCode`. Every prompt-injection block and
   blocked crawl URL surfaces as a 500 with internal message text.

4. ✅ **teamMembers plan quota is never enforced.**
   `src/middleware/entitlements.js:39` counts `TeamMember.countDocuments({ owner: userId })`
   but the TeamMember schema has **no `owner` field** (verified) → always 0; and
   `routes/team.js` never mounts `requireQuota('teamMembers')` on the invite route anyway.
   Any plan can invite unlimited team members.

5. ✅ **Portal token disclosure via guessable subdomain.**
   `src/routes/portal.js:153-164` `GET /resolve-domain` returns the portal bearer token for
   any subdomain (subdomains are slugified project names — enumerable), and
   `GET /:token` (portal.js:168) serves project info + full bot roster with **no clientProtect**,
   unlike every route below it. The file's own header comment says the bare token stopped
   being sufficient. **Fix:** pre-auth response should carry only login-screen branding.

6. **Dashboard chat forwards raw client `history` to the LLM.**
   `src/services/chatService.js:36,57` — the widget path refuses this with an explicit
   comment ("unguarded prompt channel", widgetService.js:439); the dashboard path forwards
   it uncapped and unguarded (`guardChatMessage` only scans `question`). ✅ verified.

7. **Unbilled/free AI spend paths:**
   - Widget stream `end` handler (`widgetService.js:464-541`) has no try/catch — a Mongo
     error = unhandled rejection AND the TokenUsage row for an already-streamed chat is
     never written. (chatService.js:91 wraps; widget doesn't.)
   - Dashboard SSE has no disconnect handling (`chatController.js:7` never passes `req`) —
     client abort leaves AI running and possibly unbilled.
   - Crawl/site-index spends tokens with no credit gate (`crawl.js` bills after the fact;
     `chat.js:23` gates before). A zero-credit user can index 100 pages ×10/window.
   - `generateSummary` (`botController.js:121-144`) — no token gate, no TokenUsage record,
     no rate limit.
   - `chat.js:23` runs `checkTokenLimit` but NOT `checkProjectCreditLimit` (widget runs
     both, widgetService.js:405-406) — project credit caps unenforced on dashboard chat.

8. **Stripe cross-webhook lost updates.** `_onSubscriptionUpdated` and `_onPaymentSucceeded`
   both load-mutate-save the same Subscription doc (stripe.js:646/696, 870/940); renewal +
   concurrent top-up can clobber `$inc: bonusCredits` (stripe.js:927-931 resets
   `bonusCredits = 0`). A user topping up during renewal can lose paid credits.

9. **Auth token races (one-shot things that aren't one-shot):**
   - Magic link redeemable twice concurrently (`widgetService.js:112-130`).
   - Client invite token: password can be planted by racing requests
     (`clientAuth.js:186-200`, `:129-142`).
   - OTP attempt counter is read-modify-write (`otpService.js:59-60`) — MAX_ATTEMPTS
     bypassable by parallel guesses; `/verify-otp` + `/reset-password` also have no rate
     limiter (`auth.js:130,150`).
   - Team invite accept is non-atomic (`team.js:32-58`); also removed members can never
     rejoin (unique index + blind create → 409 "project already exists", team.js:49/200).
   **Fix pattern for all:** consume with `findOneAndUpdate({..., used:false}, {used:true})`.

10. **Multi-replica hazards (same disease as ai-service, Node edition):**
    - All 7 cron jobs + startup tasks in `src/index.js` run on every replica, no locking:
      duplicate credit-alert emails (also check-then-set, stripe.js:1216-1224 — and the
      `=== false` comparison means pre-schema docs never alert at all), duplicate paid
      summarize calls (summarizeSessions has no claim), startup `Document.updateMany
      (processing→queued)` (index.js:166) re-queues docs another replica is indexing →
      double-billed indexing.
    - In-memory state: entitlements cache (30s TTL, invalidation is local-only —
      webhook plan changes don't propagate to other replicas), planModel cache (60s, no
      invalidation at all), per-bot chat rate limiter Map (cap becomes 120×replicas;
      overflow `.clear()` wipes all windows at once), document-queue concurrency Set.

## P1 — High

- **Quota/credit checks are all check-then-act** (entitlements.js:56-57, storage check :82,
  connector count, checkTokenLimit aggregate) — N concurrent requests all pass. Needs atomic
  counters or acceptance of small overshoot (document the choice).
- **Uploads hit disk before quota + ownership checks, no cleanup on rejection**
  (routes/documents.js:10 order: multer → quota → controller; ✅ verified). Disk-fill by any
  authenticated user against any bot id.
- **Money math:** `Plan.price` treated as USD by razorpay provider, GBP by stripe provider;
  `amountUsd` fields store GBP values; hardcoded `USD_TO_INR = 84` fallback FX rate;
  coupon discount subtraction unrounded in `routes/billing.js:198-202` so quoted credits ≠
  granted credits (utils/coupons.js rounds, route copy doesn't); `CREDITS_PER_DOLLAR = 1800`
  declared in two files with a "keep in sync" comment.
- **Stripe API-version fragility:** `invoice.subscription` read unguarded at stripe.js:868
  (on 2025-03-31+ API accounts every renewal webhook silently no-ops), :310, :964;
  `retrieveUpcoming` (:410) removed on newer versions, swallowed into null quote.
- **Crawl route:** async `'data'` listener → unhandled rejections + out-of-order NDJSON
  (crawl.js:86-123); `maxPages`/`maxDepth` unvalidated (NaN flows to Mongo); normalized URL
  from validateCrawlUrl discarded.
- **Session preview uses `$last` with no sort before `$group`** (botController.js:66-78) —
  arbitrary message shown as "last message".
- **Account deletion** (auth.js:89-111): no confirmation, no transaction, orphans 6
  collections (CrawlJob, CrawledPage, Connector, ChatSession, DailyAnalytics, snapshots).
- **Analytics:** local-timezone day buckets (aggregateDailyAnalytics.js:161-164, cron at
  local 02:00) — DST/TZ shifts duplicate day rows; returningVisitors counts sessions not
  distinct visitors (:225-227); stale snapshots never zeroed (:111); scans soft-deleted bots.
- **errorHandler:** 5xx responses echo raw internal error messages (:49-53); message-substring
  classification `/supported|invalid|allowed/` (:32) silently downgrades real faults to 400;
  teamAuth swallows errors unlogged (:33-35).
- **Unvalidated query input reaching Mongo:** `?period[$ne]=x` object injection
  (analytics.js multiple), Invalid Date from `?from=garbage` (analytics.js:266, exports.js:30),
  non-string email crashes GDPR (gdpr.js:30), non-array tags crash botController (:104,:114).
- **Unbounded CSV exports** — `Session.find().lean()` with no limit/cursor into one string
  (exports.js:68,102) — OOM risk.
- **`/check-email` is an account-existence oracle** (auth.js:63) contradicting the neutral
  responses used at :141-146.
- **Unhandled fire-and-forget**: portal.js:142 `updateOne(...).exec()` with no .catch().
- **Reset-password consume step skips the eligibility re-check** (clientAuth.js:174 vs :160).
- **CLIENT_JWT_SECRET falls back to JWT_SECRET** (config/index.js:28) — portal + dashboard
  tokens share a signing key; survives only because protect() looks up User by id. Also
  absent from the production-required env list.

## P2 — Structure / separation

- **Dead code:** `billingService.js`, `billingServiceStripe.js`, `billingServiceRazorpay.js`
  (~980 lines, required by nothing — ✅ verified by require-graph); repo-root `coupons.js`
  CLI (internal dashboard now has coupon CRUD); `documentService.processDocument` (:57-102,
  superseded by the queue AND missing the injection quarantine — dangerous to revive);
  `@aws-sdk/client-ses` dep (unused, SMTP replaced it); assorted dead exports
  (guardRails.ALLOWED_DOC_MIMES — which the upload path *should* be importing,
  portalSubdomain.portalUrlFor, credits.creditsToTokens, planModel.HAIKU alias);
  widgetService.js:132 dead branch (sessionDays never written on ChatMagicLink).
- **Routes with no controller/service, whole domains inline:** crawl.js (~250 lines: NDJSON
  streaming, job lifecycle, upserts, AI call, billing), portal.js (aggregations + DTOs),
  billing.js (coupon math, aggregations, inline HTML emails), clientAuth.js (70-line
  invite flow + email body), team.js (74-line invite + email), gdpr.js (DSAR engine),
  analytics.js (aggregations + date helpers), exports.js (CSV/date helpers), auth.js
  (multi-collection account delete inline; profile mutation duplicating authService).
- **widgetService.js = 4 unrelated domains in 788 lines** (chat-auth, widget authn,
  billing/entitlements, streaming, leads, PWA config). checkTokenLimit lives here but is
  imported by the dashboard chat route — billing logic should move to entitlements/billing.
- **billing/index.js resolves provider at require time** (throws at module load; index.js
  already lazy-requires it inside crons to dodge this).
- ~25 inline mid-function `require()` calls across routes/services (several re-requiring
  models already imported at top of the same file).
- processDocumentQueue.js:140-143 bypasses aiServiceClient and hand-rolls the auth header.

## P2 — Duplication (consolidate)

- `getDateRange`/`daysToperiod` byte-identical in analytics.js + exports.js (incl. typo).
- SSE chat pipeline duplicated: chatService.streamChat vs widgetService.streamWidgetChat
  (~60-line shared core, already drifted 3 ways: history forwarding, try/catch, project
  credit check — the drift IS bugs 6 and 7).
- `ensureBotOwnership` ×4 (chat/document/connector/botService); project-ownership check ×8
  with 3 different error responses (teamAuth middleware already does it).
- Coupon validation ×4 in billing.js (utils/coupons.js owns it); discount math ×3 with
  divergent rounding.
- `syncDocsWithAI` verbatim ×2. Slug→title-case ×3. Regex-escape ×2. Portal URL built by
  hand ×2 (portalUrlFor exists). Monthly-window logic forked (bots.js:162 calendar month vs
  billing-anchored monthlyWindowStart elsewhere — the adjacent comment demands they agree).
- Stripe/razorpay providers duplicate DB-only methods base.js should own (getPlans identical,
  getPayments, usage block, cancel-other-subs ×4, resume).
- `Math.round(x*10000)/10000` ×10 across analytics/exports/portal. Bot-name map ×4.
  Rate-limiter blocks ×9 with two keyGenerator conventions.

## P2 — Config hygiene

- `process.env` read outside src/config in ~15 files (s3, email, googleSheets, planModel,
  index.js, seeds, team.js, billing.js, billing/index.js, razorpay.js, widgetService.js,
  projectService.js, otpService.js). Several defaults contradict config's own
  (DASHBOARD_URL localhost vs app.augnovo.com ×6 sites).
- Hardcoded: personal Gmail as sales/admin notification fallback (billing.js:38,
  authService.js:7); `*.chat.augnovo.com` PWA origin (widgetController.js:48 — breaks all
  non-prod envs); `*.portal.augnovo.com` in 4 places; brand colors in email HTML in 3 route
  files; model names in planModel; USD pricing table in tokenCost while billing is GBP;
  `currency: 'gbp'` ×5 in stripe.js; Vercel API pinned to v10 for add and v9 for remove of
  the same resource.
- `crawl.js:248` + `documentService.js:89` pass `model: ''` to estimateCost → default rate
  mis-prices indexing.

## P3 — Magic numbers

Central candidates: TOKENS_PER_CREDIT (600 hardcoded ×2 though credits.js exports it),
CREDITS_PER_DOLLAR (1800 ×2), unlimited sentinel 999999999 ×2, yearly discount 0.8 ×3,
AI timeouts (10s/30s/2m/5m/10m each inline), upload caps (5MB vs 50MB, the 50 also
hardcoded in an error string that misleads for 5MB routes), rate-limit tuples ×9, period
buckets 7/14/30/90 ×2, page-size caps (50/100/200 five spellings), cost-rounding 10000 ×10,
grace days 5, magic-link TTL 15min, queue tunables, snapshot top-Ns, cache TTLs 30s/60s.

---

## Suggested fix order

1. **Money integrity** (P0.1, P0.8, unique indexes + write ordering + webhook idempotency) — do first, it's real revenue.
2. **Crawl status stomp + statusCode/status + teamMembers quota + portal token route** — small, surgical, high value.
3. **Chat parity**: extract the shared SSE core; kill history forwarding; add project-credit
   check + disconnect handling + try/catch on widget end handler; gate crawl/summarize spend.
4. **Auth one-shot atomicity sweep** (findOneAndUpdate pattern ×5 sites).
5. **Dead-code deletion + config centralization + duplication merges** (mechanical, big diff).
6. **Multi-replica decisions** (cron locking, shared cache/limits) — needs an infra choice
   (Redis or Mongo-based locks); decide before scaling past one instance.
