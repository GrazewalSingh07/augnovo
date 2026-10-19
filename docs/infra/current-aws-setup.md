# Augnovo production infrastructure — as of 19 Oct 2026

Everything that runs the product today, gathered from the live AWS account and the
server itself. No secret values are in this file; only the names of things. Use it
to rebuild the stack in a new account and to understand how a deploy reaches
production.

## 1. Accounts and identities

| What | Value |
|---|---|
| AWS account | 203320211923, region us-east-1 |
| IAM users | `graze` (human), `findmysia` (other project) |
| EC2 instance role | `augnovo-ec2-role` (instance profile `augnovo-ec2-profile`) with `AmazonEC2ContainerRegistryPowerUser` + `AmazonEC2ContainerRegistryReadOnly`; S3/SES calls from the backend use access keys in the server `.env`, not this role |
| GitHub repo today | `GrazewalSingh07/augnovo` (private, personal account) |
| GitHub secrets today | `EC2_HOST`, `EC2_SSH_KEY` (unused), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` |
| GitHub variables today | `INTERNAL_DASHBOARD_CLOUDFRONT_ID=E12VGXS01R39AL`, `INTERNAL_DASHBOARD_S3_BUCKET=augnovo-internal-dashboard` |
| DNS | Hostinger (`ns1/ns2.dns-parking.com`). Nothing in Route53. |
| Database | MongoDB Atlas cluster `augnovo.x0fsexc.mongodb.net`, hosted on MongoDB's own IPs outside AWS — ~190 ms round trip from the EC2 box. Moving it to AWS us-east-1 is the single biggest latency win left. |
| Email | SES, domain identity `augnovo.com` verified, production access enabled, 200/day quota |
| Google Cloud | project `nice-champion-509517-n8` (#818471626523) — Picker key, OAuth client (console only), service account for Sheets |

## 2. The server

| What | Value |
|---|---|
| Instance | `i-09db3417686c9c6dc`, **t4g.medium (arm64)**, 2 vCPU, 3.7 GB RAM, 16 GB disk (~8 GB free) |
| Elastic IP | `44.205.231.170` (permanent) |
| AZ / VPC / subnet / SG | us-east-1a / `vpc-041c5ee5d9e433a7a` / `subnet-048f8882c072b9dae` / `sg-02cc717f9eb063db8` |
| AMI / key pair | `ami-0f47531f8c49bd1c6` (Amazon Linux 2023), key pair `augnovo-ec2` |
| Security group inbound | 80 and 8080 from anywhere (API + Heimdall API via CloudFront), 22 from anywhere (Instance Connect), 8000 / 4000 / 4100 have no public source |
| OS software | Docker 25, Docker Compose v5, GitHub Actions runner (`actions.runner.GrazewalSingh07-augnovo.augnovo-ec2.service`, labels self-hosted/Linux/ARM64). No nginx or caddy — CloudFront fronts the box directly. |
| App directory | `~/augnovo/` holding `.env`, `docker-compose.yml` (copied from `docker-compose.prod.yml` on each deploy) |
| Persistent data | Docker volume `augnovo_ai-workspaces` → `/data/workspaces` inside the AI service (PageIndex JSON per bot/doc, ConDB SQLite). ~55 MB. **This is the only state on the box.** Everything else is in Atlas or S3. |

### Containers (docker-compose.prod.yml)

| Container | Image (ECR) | Host port → container | Notes |
|---|---|---|---|
| augnovo-backend | augnovo-backend:latest | 80 → 4000 | Express API. `AI_SERVICE_URL=http://augnovo-ai-service:80`, `PORTAL_CF_DISTRIBUTION_ID=E214B0PFMNQMJT` |
| augnovo-ai-service | augnovo-ai-service:latest | 8000 → 80 | FastAPI + litellm. `WORKSPACE_ROOT=/data/workspaces`; model env: LLM/GUARD/MEMORY = `openrouter/google/gemini-2.5-flash`, NAVIGATION = `openrouter/openai/gpt-5-mini`, INDEXING = `openrouter/anthropic/claude-haiku-4.5` |
| augnovo-crawler | augnovo-crawler:latest | none | Playwright crawler, called by the AI service |
| augnovo-internal-backend | augnovo-internal-backend:latest | 8080 → 4100 | Heimdall API. **8080 is load-bearing**: the heimdall CloudFront `/api/*` behaviour targets host port 8080 |

### Server `.env` — variable names only

```
MONGODB_URI JWT_SECRET INTERNAL_JWT_SECRET
AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_REGION AWS_S3_BUCKET
STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET
RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_CURRENCY
TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN
OPENROUTER_API_KEY LLM_MODEL
SMTP_HOST SMTP_PORT SMTP_USER SMTP_FROM SMTP_PASS
GOOGLE_SERVICE_ACCOUNT_JSON GOOGLE_SHEETS_SHARE_EMAIL GOOGLE_PICKER_API_KEY
GOOGLE_CLOUD_PROJECT_NUMBER GOOGLE_OAUTH_CLIENT_ID GOOGLE_OAUTH_CLIENT_SECRET
PORTAL_CF_DISTRIBUTION_ID PORTAL_CNAME_TARGET
DASHBOARD_URL INTERNAL_PORT INTERNAL_ADMIN_USER INTERNAL_ADMIN_PASS NODE_ENV
```

`PORTAL_CNAME_TARGET=d1sawhq2wxf07j.cloudfront.net` — the raw hostname customers
point their custom portal domains at. Recreating that distribution changes it.

### Frontend build variables (gitignored `.env` files, needed by any CI build)

| App | Variables |
|---|---|
| apps/dashboard | `VITE_API_URL`, `VITE_STRIPE_PUBLIC_KEY`, optional `VITE_SENTRY_DSN`, `VITE_SENTRY_TRACES_SAMPLE_RATE`, `VITE_SENTRY_RELEASE`, `VITE_BASE_DOMAIN` |
| apps/widget-host | `VITE_API_URL` (`.env.production` is committed) |
| apps/internal/dashboard | `VITE_API_URL` |

## 3. Images, buckets, CDN, certificates

### ECR repositories (all arm64 images, tag `latest` only)

`augnovo-backend`, `augnovo-ai-service`, `augnovo-crawler`, `augnovo-internal-backend`

### S3 buckets

| Bucket | Holds | Served by |
|---|---|---|
| augnovo-dashboard | dashboard build + `portal-index.html` (neutral-branded copy for portals) | app.augnovo.com, *.portal.augnovo.com, customer domains |
| augnovo-widget-host | widget host build + `loader.js` (index.html and loader.js must be `no-cache`) | chat.augnovo.com, *.chat.augnovo.com |
| augnovo-internal-dashboard | Heimdall build | heimdall.augnovo.com |
| augnovo-uploads | customer files under `bots/*` (private; served via CloudFront `/files/<key>`), ~36 MB / 21 objects | `<slug>.chat.augnovo.com/files/...` |
| findmysia-prod | **different project** (eu-west-2) | EA577SX73UFMQ |

### CloudFront distributions

| ID | Alias | Origin | Purpose |
|---|---|---|---|
| E1ASMHFYIO1MUJ | api.augnovo.com | ec2-44-205-231-170.compute-1.amazonaws.com (port 80) | API proxy to the box |
| E2RXMYYIM8V4GK | app.augnovo.com | augnovo-dashboard (website endpoint) | Dashboard |
| E2ID4HU6C822YI | *.portal.augnovo.com | augnovo-dashboard | Client portal wildcard (serves portal-index.html) |
| E214B0PFMNQMJT | (none — multi-tenant) | augnovo-dashboard | Customers' custom portal domains; one *distribution tenant* per domain (today: test2.agroviaexports.com, test.agroviaglobal.org, chat-portal.vincetechs.com). `_cf-challenge` TXT + CNAME per tenant. |
| E35DSXZ9LS5XR8 | chat.augnovo.com, *.chat.augnovo.com | augnovo-widget-host | Embedded widget + PWA apps; also `/files/*` → augnovo-uploads |
| E12VGXS01R39AL | heimdall.augnovo.com | augnovo-internal-dashboard; `/api/*` → box port 8080 | Internal admin |
| EA577SX73UFMQ | — | findmysia-prod | other project |

### ACM certificates (us-east-1)

app, api, chat (+ *.chat), admin, heimdall, `*.portal.augnovo.com` (several copies, one per tenant flow). All DNS-validated through Hostinger.

### DNS records at Hostinger that point at AWS

`api`, `app`, `chat`, `*.chat`, `admin`, `heimdall`, `*.portal` → the CloudFront
hostnames above; ACM validation CNAMEs; SES DKIM CNAMEs. (augnovo.com itself is the
marketing site, not on AWS.)

## 4. How a deploy works today

Images are **built on a developer's Mac** and pushed to ECR; the box only pulls.

```
SKIP_CONFIRM=1 ./deploy.sh backend|ai-service|crawler|internal   # buildx arm64 → ECR → ssh restart
SKIP_CONFIRM=1 ./deploy.sh dashboard|widget|internal-dashboard  # vite build → S3 sync → CloudFront invalidation
```

- SSH is **EC2 Instance Connect**: deploy.sh makes a throwaway key, pushes the
  public half with `aws ec2-instance-connect send-ssh-public-key` (valid 60 s), then
  ssh/scp as `ec2-user`. No permanent key on the box. Needs a live `aws login`.
- Each container deploy also commits "chore: deploy …" and pushes; the GitHub
  workflow `.github/workflows/deploy.yml` then runs **on the self-hosted runner on the
  box**: ECR login (via the instance role), `docker-compose pull`, `up -d`, health
  checks on `localhost/api/billing/plans` and `localhost:8000/`, image prune.
- The workflow references `AWS_ACCESS_KEY_ID/SECRET` secrets that do not exist; it
  works only because the runner sits on the instance with the role.
- Two deploys at once race on the Instance Connect key; run them one at a time.
- Dashboard deploy also invalidates every portal tenant individually.

Health URLs: `https://api.augnovo.com/api/billing/plans` (backend), box-local
`:8000/` (AI), `:8080/` (internal).

## 5. Where the chat latency goes (measured 19 Oct 2026)

Backend pre-work ≈ 1–2 s (was 5–6 s; Atlas is 190 ms per query), navigator 0–3.5 s,
answer model 2–4 s, guard 0.5 s. Look at `[chat timing]` lines in backend logs and
`[timing]` lines in ai-service logs.

## 6. Rebuilding in a new AWS account — checklist

1. New account (root = tech@augnovo.com, MFA, one admin identity), Activate credits.
2. IAM: OIDC provider for `token.actions.githubusercontent.com` + role
   `augnovo-github-deploy` trusted by the new repo on `main`, allowed: ECR push (4
   repos), S3 write (3 site buckets), `cloudfront:CreateInvalidation` (+ tenant
   invalidations). EC2 instance role with ECR pull, plus S3 (uploads) and SES send so
   the server needs no access keys.
3. ECR ×4, EC2 t4g.medium+ with Elastic IP (consider 8 GB RAM / 30 GB disk so the
   box can also build), security group as above.
4. S3 ×4 (new names until the old account releases them), CloudFront ×6 incl. the
   multi-tenant portal distribution, ACM certs re-validated via Hostinger.
5. SES: re-verify augnovo.com, **request production access on day one** (≈24 h; the
   account starts in sandbox and sends nothing to customers until approved).
6. Copy data: `aws s3 sync` augnovo-uploads; tar the `augnovo_ai-workspaces` volume
   and restore it; recreate `.env` with new AWS keys (everything else carries over).
7. Move Atlas to AWS us-east-1 at the same time (Atlas startup credits exist too).
8. Deploy through the new GitHub pipeline; test against the new CloudFront
   hostnames; switch the Hostinger records; Stripe webhooks and Google OAuth redirect
   URIs are unchanged because hostnames do not change.
9. Custom portal domains: customers point at a raw cloudfront.net hostname today.
   Introduce a stable alias (e.g. `portal-cdn.augnovo.com`) so future moves are one
   record change; existing tenants need one DNS update by the customer.
10. Keep the old account a week, then close it (findmysia needs a home first).

## 7. New GitHub organisation (augnovo-ai, Team plan)

- Repo `augnovo-ai/root-monorepo`; push this repo's full history to it.
- Enable larger runners → `ubuntu-24.04-arm` builds the arm64 images natively
  (billed per minute, ~½¢/min). Frontend builds use included minutes.
- Variables: the `VITE_*` values from section 2; secrets: none needed for AWS if OIDC
  is used; Razorpay secrets are not used by the pipeline.
- Install a self-hosted runner on the new box for the restart job, or let the pipeline
  ssh via Instance Connect from the OIDC role.
- Workflow shape: build images (path-filtered, tagged `sha` + `latest`) → build and
  sync frontends → restart on the box → health checks; `concurrency` group so two
  pushes never overlap; `workflow_dispatch` for manual redeploys.
