# Legal pages — what they are based on, and what still needs filling in

The Privacy Policy and Terms of Service live in the dashboard at `/privacy` and
`/terms` (`apps/dashboard/src/pages/Privacy.tsx`, `Terms.tsx`, shared shell in
`components/LegalPage.tsx`). They are indexable (per-page title/description,
canonical, `public/robots.txt` + `sitemap.xml`) and linked from Register, Login
and the sidebar. The marketing site (augnovo.com) is not in this repo — link
to these URLs from there, or copy the text.

**They are drafts written by engineering to match the product. Counsel must
review before they are relied on.** Every `[bracketed]` value renders as a
yellow highlight on the page until replaced.

## Values counsel / founders must fill in

| Placeholder | Where |
|---|---|
| Legal entity name, registered address, company registration number | both pages |
| Governing law and courts (England & Wales? India? one for consumers?) | Terms §15 |
| Liability cap for free plans (draft says £100) | Terms §11 |
| Countries our team/providers operate from | Privacy §6 |
| Backup/log retention window (draft says 30 days) | Privacy §7 |
| DPO / UK-EU representative, if legally required | Privacy §13 |
| Mailboxes `privacy@` and `legal@` must exist (or change to support@) | both |

## Product facts each clause rests on (verified in code, Sept 2026)

- **Roles**: customers (User model) are our controllers; end users (Session,
  Message, Lead, ClientAccount) are the customer's — we are processor.
- **Account data**: name, email, phone, org name/website/description, hashed
  password, verification flags, Stripe customer id (`User.js`).
- **End-user data**: messages + feedback + sources used (`Message.js`);
  visitorId (random, localStorage), pageUrl, referrerUrl, deviceType, browser,
  country (`Session.js`); lead form fields (`Lead.js`); portal/chat accounts
  (`ClientAccount.js`). No raw IP stored on sessions.
- **AI processing**: all model calls go through OpenRouter to Google Gemini
  (`ai-service/config.py`, compose env). Content is only sent when needed
  for a question (agentic retrieval). Our claim "providers don't train on it"
  relies on OpenRouter's and Google's API terms — keep an eye on both.
- **Google connectors**: single service account
  (`augnovo@nice-champion-509517-n8.iam.gserviceaccount.com`) shared via the
  group `sheet@augnovo.com`; scopes `spreadsheets.readonly` and
  `documents.readonly`; Sheets read at answer time with a 60 s in-memory
  cache; Docs converted to Markdown, stored in S3 and indexed, re-synced on
  Sync/tab open. **Google API Services User Data Policy / Limited Use**
  disclosure is required for any app using Google user data — it is in
  Privacy §4; if we ever go through OAuth verification this exact wording is
  what Google looks for.
- **Crawling**: our own Playwright crawler; pages with injection-like content
  are excluded (`routes/crawl.js`). We do not currently read robots.txt —
  the policy says "honour standard blocking signals where practical"; if
  that becomes a complaint, implement robots.txt respect.
- **Safety scanning**: `utils/guardRails.js` (uploads, crawl, chat) and
  `ai-service/content_guard.py` (sheet rows) — the policy's "automatically
  scanned" claim.
- **Sub-processors**: AWS us-east-1 (EC2, S3, CloudFront), MongoDB Atlas,
  OpenRouter → Google, Google (APIs, Workspace SMTP), Stripe (GBP), Razorpay,
  CloudFront multi-tenant for custom domains (the policy also names
  Cloudflare — remove if not used).
- **Retention**: OTPs, magic links and chat sessions auto-expire (TTL
  indexes). Everything else is kept until the customer deletes it or closes
  the account — there is **no automatic account-deletion job**; the 30-day
  promise in Privacy §7 is a manual process today. Consider building it.
- **End-user rights tooling**: `/api/bots/:botId/gdpr` lookup / export /
  delete by email or session — the "Privacy tab" the policy refers to.
- **Billing**: plans in GBP, auto-renew, credits reset per period and don't
  roll over, overage on Enterprise with `overageCapGBP` pause; coupons.
- **Cookies**: dashboard auth token in localStorage; widget visitor id in
  localStorage and conversation in sessionStorage; no third-party cookies.

## Things the drafts promise that we should make true (or soften)

1. **Sub-processor change notice (30 days)** — needs a mailing step when we
   add one.
2. **Data export on request within 30 days** — manual today.
3. **Breach notification** — have an internal runbook.
4. **Age 18+** — Register form has no age gate; a checkbox or a line under
   the button would back the clause.
5. **"We honour standard blocking signals"** for crawling — implement
   robots.txt / `noai` meta respect to make this unarguable.
