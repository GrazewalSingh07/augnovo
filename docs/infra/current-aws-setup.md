# Augnovo production infrastructure — audited 19 Oct 2026, **cut over to London 1 Nov 2026**

> **Since 1 Nov 2026 06:05 UTC production runs in the London account (046491878722).**
> The Virginia account (203320211923) is parked: distributions disabled, containers
> stopped, GitHub runner disabled. Sections 1–6 describe Virginia as it was; section 9
> is the live layout. Deploys go through `.github/workflows/deploy-uk.yml` on
> `augnovo-ai/root-monorepo`; `deploy.sh` targets Virginia and is legacy.

Everything that runs the product today, gathered from a sweep of **every enabled
region** of AWS account 203320211923, the server itself, and the code. No secret
values are in this file, only names. Use it to rebuild a clean stack in the new
account and to understand how a deploy reaches production.

Three-month spend (Jul–Oct 2026): **≈ $69 incl. VAT ≈ $23/month**. EC2 $38.84, VPC
(public IPv4) $9.54, ELB $3.60 (leftover, since deleted), ECR $2.70, EC2-other
(EBS) $2.79, CloudWatch $0.57, ECS $0.41 (leftover), S3 $0.06. Budget alarm: $50/month.

## 1. What is actually used (and nothing else)

| Service | What | Region |
|---|---|---|
| EC2 | one t4g.medium (arm64) + 16 GB gp3 volume + one Elastic IP | us-east-1 |
| ECR | 4 repos: augnovo-backend, augnovo-ai-service, augnovo-crawler, augnovo-internal-backend (tag `latest` only) | us-east-1 |
| S3 | augnovo-dashboard, augnovo-widget-host, augnovo-internal-dashboard (static sites) | us-east-1 |
| S3 | augnovo-uploads (customer files, 36 MB) | **eu-north-1** (Stockholm — the odd one out; backend `AWS_REGION=eu-north-1`) |
| CloudFront | 6 distributions + 1 CloudFront Function + 1 multi-tenant connection group (customer portal domains) | global |
| ACM | 5 live certs (app, api, chat + *.chat, heimdall, admin-unused) — CloudFront can only use certs in us-east-1, so these stay there in any design | us-east-1 |
| IAM | role `augnovo-ec2-role` (ECR pull) on the instance; user `graze` (console); access keys in the server `.env` for S3 + CloudFront calls | global |
| Budgets | "My Monthly Cost Budget" $50 | global |

The backend's AWS SDK use is exactly: S3 (uploads), CloudFront (creating portal
tenants for custom domains), and the SES client package is installed but **not
called** — all email goes through **Gmail SMTP** (`smtp.gmail.com:465`, from
no-reply@augnovo.com). SES has `augnovo.com` verified with production access, but it
is unused today. Not used anywhere: ECS, ALB/ELB, Lambda, RDS, DynamoDB, SQS, SNS,
Route53, Secrets Manager, KMS, NAT gateways, VPC endpoints.

## 2. Leftovers in the current account (do NOT recreate)

| Leftover | Where | Still costing |
|---|---|---|
| ECS cluster `default` with service `augnovo-ai-service-ff7c` (ACTIVE, 0 tasks) and 6 task definitions — an ECS Express experiment | us-east-1 | ECS $0.41 + ELB $3.60 over 3 months; the ALB is gone, the service and its autoscaling are not |
| 3 CloudWatch alarms (TargetTracking AlarmHigh/AlarmLow, RollbackAlarm) for that service | us-east-1 | — |
| 4 CloudWatch log groups `/aws/ecs/default/*` (~50 MB) | us-east-1 | pennies |
| 4 security groups: `launch-wizard-1`, `launch-wizard-2`, `ecs-express-gateway-alb-sg-…`, `default-augnovo-ai-service-ff7c-…` | us-east-1 | — |
| IAM roles `ecsInfrastructureRoleForExpressServices`, `ecsTaskExecutionRole` | global | — |
| 7 FAILED `*.portal.augnovo.com` ACM requests (20 Sep) and an unused `admin.augnovo.com` cert | us-east-1 | — |
| CloudWatch billing ($0.57) — only from the ECS leftovers | | |
| `findmysia` IAM user (active access key), policy `findmysia-prod-team-access`, bucket `findmysia-prod` (eu-west-2), distribution EA577SX73UFMQ | | **different project** — needs its own home before this account is closed |

Every other region holds only its AWS-created `default` security group (nothing to
clean, nothing billed).

## 3. The server

| What | Value |
|---|---|
| Instance | `i-09db3417686c9c6dc`, t4g.medium, 2 vCPU, 3.7 GB RAM, 16 GB disk (~8 GB free), Amazon Linux 2023, AMI `ami-0f47531f8c49bd1c6` |
| Elastic IP | `44.205.231.170` |
| Network | `vpc-041c5ee5d9e433a7a` (default VPC) / `subnet-048f8882c072b9dae` / SG `augnovo-ec2-sg` `sg-02cc717f9eb063db8` |
| SG inbound | 80 + 8080 from anywhere (CloudFront → API and Heimdall API), 22 from anywhere (Instance Connect); 8000/4000/4100 rules have no source and do nothing |
| Software | Docker 25, Docker Compose v5, GitHub Actions runner service `actions.runner.GrazewalSingh07-augnovo.augnovo-ec2` (labels self-hosted, Linux, ARM64). No nginx/caddy — CloudFront fronts the box directly. |
| App dir | `~/augnovo/` with `.env` and `docker-compose.yml` (copied from `docker-compose.prod.yml` each deploy) |
| Persistent data | Docker volume `augnovo_ai-workspaces` → `/data/workspaces` in the AI service (PageIndex JSON per bot/doc + ConDB SQLite), ~55 MB. **The only state on the box**; everything else is in Atlas or S3. |

### Containers (docker-compose.prod.yml)

| Container | Host port → container | Notes |
|---|---|---|
| augnovo-backend | 80 → 4000 | `AI_SERVICE_URL=http://augnovo-ai-service:80`, `PORTAL_CF_DISTRIBUTION_ID=E214B0PFMNQMJT` |
| augnovo-ai-service | 8000 → 80 | `WORKSPACE_ROOT=/data/workspaces`; LLM/GUARD/MEMORY `openrouter/google/gemini-2.5-flash`, NAVIGATION `openrouter/openai/gpt-5-mini`, INDEXING `openrouter/anthropic/claude-haiku-4.5` |
| augnovo-crawler | none | Playwright; called by the AI service |
| augnovo-internal-backend | 8080 → 4100 | **8080 is load-bearing**: heimdall's CloudFront `/api/*` targets host port 8080 |

### Server `.env` — names only

```
MONGODB_URI JWT_SECRET INTERNAL_JWT_SECRET
AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_REGION(=eu-north-1) AWS_S3_BUCKET(=augnovo-uploads)
STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET
RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_CURRENCY
TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN
OPENROUTER_API_KEY LLM_MODEL
SMTP_HOST(=smtp.gmail.com) SMTP_PORT(=465) SMTP_USER SMTP_FROM(=no-reply@augnovo.com) SMTP_PASS
GOOGLE_SERVICE_ACCOUNT_JSON GOOGLE_SHEETS_SHARE_EMAIL(=sheet@augnovo.com) GOOGLE_PICKER_API_KEY
GOOGLE_CLOUD_PROJECT_NUMBER GOOGLE_OAUTH_CLIENT_ID GOOGLE_OAUTH_CLIENT_SECRET
PORTAL_CF_DISTRIBUTION_ID PORTAL_CNAME_TARGET(=d1sawhq2wxf07j.cloudfront.net)
MICROSOFT_CLIENT_ID MICROSOFT_CLIENT_SECRET   (Excel/Word connectors — Entra app; optional MICROSOFT_SCOPES)
DASHBOARD_URL(=https://app.augnovo.com) INTERNAL_PORT INTERNAL_ADMIN_USER INTERNAL_ADMIN_PASS NODE_ENV
```

### Frontend build variables (gitignored, needed by any CI build)

| App | Variables |
|---|---|
| apps/dashboard | `VITE_API_URL`, `VITE_STRIPE_PUBLIC_KEY`; optional `VITE_SENTRY_DSN`, `VITE_SENTRY_TRACES_SAMPLE_RATE`, `VITE_SENTRY_RELEASE`, `VITE_BASE_DOMAIN` |
| apps/widget-host | `VITE_API_URL` (`.env.production` is committed) |
| apps/internal/dashboard | `VITE_API_URL` |

## 4. Buckets, CDN, certificates — exact shapes to recreate

### S3

| Bucket | Config |
|---|---|
| augnovo-dashboard, augnovo-widget-host, augnovo-internal-dashboard | static website hosting (index + error = index.html), public-read bucket policy `s3:GetObject` on `*`, no versioning. CloudFront uses the **website endpoint** as origin (http-only). |
| augnovo-uploads | no website; policy: public `GetObject` on `bot-icons/*` only; CloudFront service principal `GetObject` on `bots/*` conditioned on `AWS:SourceArn` = distribution E35DSXZ9LS5XR8 (Origin Access Control). |

Exported full JSON of each distribution config lives in the deploy notes
(`cf-<id>.json`); the parts that matter:

### CloudFront

| ID | Alias | Price class | Origin(s) | Behaviours / errors |
|---|---|---|---|---|
| E1ASMHFYIO1MUJ | api.augnovo.com | 100 | EC2 public DNS, http-only | default: redirect-to-https, cache policy CachingDisabled `4135ea2d`, origin-request policy AllViewer `b689b0a8` |
| E2RXMYYIM8V4GK | app.augnovo.com | All | augnovo-dashboard website endpoint | 404 → 200 `/index.html` |
| E2ID4HU6C822YI | *.portal.augnovo.com | 100 | augnovo-dashboard website endpoint | cache CachingOptimized `658327ea`; 403 and 404 → 200 `/portal-index.html` |
| E214B0PFMNQMJT | (multi-tenant) | — | augnovo-dashboard website endpoint | one **distribution tenant** per customer domain; connection group `cg_3Jjn5lTmx3XTm6TPAxLUrUw0tic`, routing endpoint `d1sawhq2wxf07j.cloudfront.net` (= `PORTAL_CNAME_TARGET`); each tenant gets a CloudFront-managed cert; tenants today: test2.agroviaexports.com, test.agroviaglobal.org, chat-portal.vincetechs.com |
| E35DSXZ9LS5XR8 | chat.augnovo.com, *.chat.augnovo.com | All | augnovo-widget-host website endpoint; augnovo-uploads (S3 origin + OAC) | default: cache `658327ea`, 404 → 200 `/index.html`; `/files/*` → uploads origin with viewer-request function `augnovo-strip-files-prefix` |
| E12VGXS01R39AL | heimdall.augnovo.com | 100 | augnovo-internal-dashboard website endpoint; EC2 public DNS **port 8080** | `/api/*` → EC2 with CachingDisabled; 403 and 404 → 200 `/index.html` |

CloudFront Function `augnovo-strip-files-prefix` (viewer-request):

```js
// /files/<key> on the chat domain -> <key> in the uploads bucket
function handler(event) {
  var req = event.request;
  if (req.uri.indexOf('/files/') === 0) req.uri = req.uri.substring(6);
  return req;
}
```

All distributions: HTTP/2, IPv6 on, redirect-to-https, ACM certs in us-east-1.
The chat distribution (E35DSXZ9LS5XR8) carries response-headers policy `augnovo-noindex`
(`X-Robots-Tag: noindex, nofollow, noarchive`) on both behaviours; the widget host also
ships `robots.txt` (Disallow: /) and a robots meta tag — nothing on `*.chat.augnovo.com`
is meant to be a search result. Recreate the policy in any new account.

### ACM (us-east-1) — needed

app.augnovo.com, api.augnovo.com, chat.augnovo.com (+ `*.chat`), heimdall.augnovo.com.
`*.portal.augnovo.com` and the customer domains are CloudFront-managed certificates
(created by the multi-tenant setup), not ACM requests you make.

### DNS (Hostinger, `ns1/ns2.dns-parking.com`)

`api`, `app`, `chat`, `*.chat`, `heimdall`, `*.portal` → the distribution hostnames;
ACM validation CNAMEs; customers' custom domains → `PORTAL_CNAME_TARGET` + a
`_cf-challenge` TXT each.

## 5. How a deploy works today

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
  box**: ECR login via the instance role, `docker-compose pull`, `up -d`, health
  checks on `localhost/api/billing/plans` and `localhost:8000/`, image prune.
- The workflow references `AWS_ACCESS_KEY_ID/SECRET` secrets that do not exist; it
  works only because the runner sits on the instance with the role.
- Two deploys at once race on the Instance Connect key; run them one at a time.
- Dashboard deploy also invalidates every portal tenant individually.

## 6. Where chat latency goes (19 Oct 2026)

Backend pre-work 1–2 s (Atlas is 190 ms per query from us-east-1; it is hosted on
MongoDB's own IPs, not in AWS), navigator 0–3.5 s, answer model 2–4 s, guard 0.5 s.
`[chat timing]` in backend logs, `[timing]` in ai-service logs.

## 7. Target layout for the new account (clean, UK-near)

Principle: only the rows in section 1, created once, in one region, nothing else.

| Service | New account | Why |
|---|---|---|
| Region for everything regional | **eu-west-2 (London)** — EC2, EBS, EIP, ECR, all four S3 buckets | closest to UK users; t4g.medium is $0.0376/h there (~$27/mo) vs $0.0336 in Virginia; SES and Instance Connect both available |
| EC2 | one t4g.medium (or t4g.large if the box should also build), 30 GB gp3, Elastic IP, SG with 80/8080 from anywhere + 22 for Instance Connect only, instance role with ECR pull + S3 (uploads) + CloudFront tenant management so **no access keys live in `.env`** | parity with today, minus the dead rules |
| ECR | the same 4 repos, lifecycle rule keeping the last 10 images | today keeps every untagged image until a manual prune |
| S3 | 3 site buckets + uploads, same policies as section 4 (names must differ from today's until the old account releases them) | |
| CloudFront | the same 6 distributions, 1 function, 1 multi-tenant connection group; price class 100 everywhere (Europe + NA covers UK users; "All" on two of today's dists just costs more) | |
| ACM | the 4 certs above, **in us-east-1** — the single thing that must stay in Virginia, because CloudFront requires it | |
| SES | optional. Email is Gmail SMTP today; verify augnovo.com only when switching off Gmail, and request production access the same day (sandbox otherwise) | |
| IAM | OIDC provider for GitHub + role for the pipeline; the instance role; one admin human. No access keys. | |
| Budgets | one monthly budget with an email alert | |
| MongoDB Atlas | new cluster in **AWS London** (Atlas startup credits apply); fixes the 190 ms per-query penalty | |
| Not created | ECS, ALB/ELB, NAT, Lambda, RDS, Route53 (DNS stays at Hostinger), Secrets Manager | nothing uses them |

### Rebuild order

1. Account (root tech@augnovo.com, MFA, one admin identity), Activate credits, budget.
2. IAM: OIDC provider `token.actions.githubusercontent.com`, role `augnovo-github-deploy`
   trusted by `augnovo-ai/root-monorepo` on `main` (ECR push, S3 write on the 3 site
   buckets, `cloudfront:CreateInvalidation` incl. tenants); instance role.
3. London: ECR ×4, EC2 + EIP + SG, S3 ×4 with the policies in section 4.
4. CloudFront ×6 + function + connection group; ACM ×4 in us-east-1, DNS-validated at
   Hostinger.
5. Data: `aws s3 sync` uploads; `docker run --rm -v augnovo_ai-workspaces:/d alpine tar`
   the volume and restore; new `.env` (drop the AWS keys; keep everything else).
6. Atlas → AWS London; new `MONGODB_URI`.
7. Deploy through the new GitHub pipeline; test on the new CloudFront hostnames.
8. Switch the Hostinger records. Stripe webhook URL and Google OAuth redirects are
   unchanged (same hostnames). Customers with custom portal domains must repoint to
   the new routing endpoint — introduce a stable alias `portal-cdn.augnovo.com` now so
   this never happens again.
9. Old account: keep a week, then delete the leftovers in section 2 and close it
   (findmysia first needs its own home).

## 8. New GitHub organisation (augnovo-ai, Team plan)

- Repo `augnovo-ai/root-monorepo` (full history pushed 19 Oct 2026, 539 commits).
- Larger runners → `ubuntu-24.04-arm` builds the arm64 images natively (billed per
  minute, ~½¢/min); frontend builds on included minutes.
- Variables: the `VITE_*` values from section 3. Secrets: none for AWS when OIDC is
  used. Razorpay secrets are not used by the pipeline.
- Restart job: a self-hosted runner on the new box, or the pipeline connects via
  Instance Connect from the OIDC role.
- Workflow: build images (path-filtered, tagged `sha` + `latest`) → build and sync
  frontends → restart on the box → health checks; `concurrency` group so two pushes
  never overlap; `workflow_dispatch` for manual redeploys.

## 9. London build — what exists in account 046491878722 (19 Oct 2026)

| Thing | Value |
|---|---|
| CLI profile | `augnovo-uk` (region eu-west-2) |
| IAM | user `graze-admin` (AdministratorAccess, console); role `augnovo-ec2-role` + profile `augnovo-ec2-profile` (ECR pull, SSM, S3 uploads bucket, CloudFront tenant management); OIDC provider for GitHub; role `augnovo-github-deploy` (inline policy `augnovo-deploy`) |
| EC2 | `i-072a5f1b18f88eb91` t4g.medium, 30 GB gp3, eu-west-2a, SG `sg-07c0cc5ad54d8ae43` (80/8080 open, 22 only from the Instance Connect prefix list), Elastic IP **18.169.177.197** (`eipalloc-0145efa40cbb7c8d6`), public DNS `ec2-18-169-177-197.eu-west-2.compute.amazonaws.com`. Docker 25 + compose v5, cron prunes images daily. Reached through **SSM** (`aws ssm send-command` / `start-session`), no SSH key. |
| On the box | `~/augnovo/.env` (no AWS keys; region/bucket/portal ids set for London), `~/augnovo/docker-compose.yml` (= `docker-compose.uk.yml`), volume `augnovo_ai-workspaces` restored (54.7 MB) |
| ECR | `046491878722.dkr.ecr.eu-west-2.amazonaws.com/augnovo-{backend,ai-service,crawler,internal-backend}`, lifecycle keeps 10 images |
| S3 | `augnovo-uk-dashboard`, `augnovo-uk-widget-host`, `augnovo-uk-internal-dashboard` (websites, public read, frontends synced), `augnovo-uk-uploads` (36 MB copied; `bot-icons/*` public; `bots/*` via OAC `E3FRA5E0DL2SZL` from the chat distribution; `_deploy/*` is the pipeline's compose hand-off) |
| CloudFront | api `E1SQW9XTMJFMBE` d2epp6817z3t0z · app `E3GY785W0WYPHQ` d2atciw085s9bo · portal wildcard `E2Y4TO4LESYE25` d3nk5aias2cf9f · portal tenants `ECR62DVDXNSSP` (connection group `cg_3KuLU7g7qdEyZ1MJf6NaJArZfw9`, routing endpoint **d7s5c0k4hyl62.cloudfront.net** = new `PORTAL_CNAME_TARGET`) · chat `E1X90SYWJ06SV` d3e400fwnw4bmq · heimdall `E2727A2QTJ2N1Y` deirh2pr36hso. Function `augnovo-strip-files-prefix`. All price class 100. Custom domains are attached once the certificates validate. |
| ACM (us-east-1) | re-requested 1 Nov 2026 after the first set expired unvalidated: app `766f3e18…`, api `8c12f3ea…`, heimdall `846437fd…`, chat + *.chat `ba5e7957…`; validation CNAMEs added at Hostinger through the Hostinger CLI (`brew install hostinger/tap/hostinger`, `hostinger auth login`) |
| Budget | `augnovo-monthly` $50, alerts at 80 % actual and 100 % forecast → tech@augnovo.com |
| Pipeline | `.github/workflows/deploy-uk.yml` in `augnovo-ai/root-monorepo`: path-filtered image builds on `ubuntu-24.04-arm` → ECR; frontends → buckets + invalidations; restart via SSM. Needs repo variables `VITE_API_URL`, `VITE_STRIPE_PUBLIC_KEY` (optional `VITE_BASE_DOMAIN`, `VITE_SENTRY_DSN`) and larger runners enabled. |

### Cutover runbook (prepared 1 Nov 2026)

- Hostinger zone is managed with the official CLI; a backup of the zone and three
  files live in the session scratchpad: `cutover-zone.json` (the seven records →
  London CloudFront), `rollback-zone.json` (today's targets), `acm-zone.json`.
  Apply with `hostinger dns records update augnovo.com --overwrite=true --zone @file`.
- TTL on `app`, `api`, `chat`, `*.chat`, `*.portal`, `heimdall`, `admin` is already
  300 s, so the switch propagates in minutes.
- Atlas cluster `augnovo.x0fsexc` sits near **Mumbai** (23 ms from India, 112 ms from
  London, 190 ms from Virginia). London is already a win; moving the cluster to AWS
  London (Atlas live migration) would make it ~1 ms.
- Order on the day: fresh copy of the AI workspace volume + `.env` (incl. the new
  `MICROSOFT_*` vars) → `touch ~/augnovo/.live` on the London box and
  `docker compose up -d` → smoke-test via the London CloudFront hostnames → apply
  `cutover-zone.json` → verify → stop the Virginia containers a week later.
- `internal-api` (dead ALB) and the old `_…acm-validations` CNAMEs can be deleted
  after cutover.

Cutover record (1 Nov 2026): data phase 05:40Z; London started 05:50Z; Virginia
distributions disabled 05:58Z; api/app/chat/heimdall moved with `associate-alias`; the
two wildcard aliases refused the TXT-based move and were released from the disabled
Virginia distributions and added to London directly; DNS switched 06:01Z; all six
hostnames verified 06:05Z. Old validation CNAMEs, `internal-api`, `admin` and the
ownership TXT records deleted from Hostinger. The two customer portal domains were
reset to pending_dns with the new routing endpoint (customers repoint, then Check status).

Still to do after cutover: validate the four certificates and attach the custom
domains to the distributions; start the containers on the box and test through the
CloudFront hostnames; move Atlas to London; switch Hostinger; customers with custom
portal domains repoint to the new routing endpoint.
