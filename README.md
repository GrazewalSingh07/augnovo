# Augnovo — Development Setup

## Requirements

| Tool | Minimum version | Notes |
|---|---|---|
| **Node.js** | 20.x | Use `nvm install 20` if needed |
| **Python** | 3.11+ | 3.14 also works |
| **pnpm** | 8.x | `npm install -g pnpm` |
| **Docker Desktop** | Latest | Required for EC2 deploys |
| **AWS CLI** | Latest | `brew install awscli` |

---

## Monorepo structure

```
apps/
  backend/          Node.js API (port 4000)
  ai-service/       Python FastAPI — RAG + LLM pipeline (port 8000)
  dashboard/        React customer dashboard (port 3000)
  widget-host/      React chat widget + loader.js (port 3002)
  crawler/          Node.js Playwright web crawler (port 3003)
  internal/
    backend/        Node.js admin API (port 4100)
    dashboard/      React internal admin panel (port 3100)
packages/
  db/               Shared Mongoose models
examples/
  index.html        Widget embed demo page
```

---

## First-time setup

```bash
# 1. Install Node dependencies
make install

# 2. Create Python venv and install AI service dependencies
make install-ai

# 3. Copy env files and fill in secrets
make env
```

After `make env`, open and fill in:
- `apps/backend/.env` — `MONGODB_URI`, `JWT_SECRET`, `STRIPE_SECRET_KEY`, `OPENROUTER_API_KEY`
- `apps/ai-service/.env` — `OPENROUTER_API_KEY`, `MONGODB_URI`

---

## Running locally

Open **four terminals**:

```bash
# Terminal 1 — Backend API
make dev-backend

# Terminal 2 — AI service
make dev-ai

# Terminal 3 — Customer dashboard
make dev-dashboard

# Terminal 4 — Widget host (for embed testing)
make dev-widget-host
```

To test the embed widget, serve the examples page:

```bash
cd examples && python3 -m http.server 8080
# Open http://localhost:8080
```

For the internal admin panel:

```bash
make dev-internal
# Backend: http://localhost:4100
# Dashboard: http://localhost:3100
```

---

## All `make` commands

```
make setup              Full first-time setup (install + env)
make install            Install all Node.js dependencies
make install-ai         Create Python venv and install requirements
make env                Create .env files from examples

make dev-backend        Customer API (port 4000)
make dev-dashboard      Customer dashboard (port 3000)
make dev-ai             AI service (port 8000)
make dev-widget-host    Widget host (port 3002)
make dev-internal       Internal backend + dashboard

make clean              Remove all build artifacts and node_modules
```

---

## Deploying to production

All deploys build locally and push to AWS. Requires:
- `aws login` (SSO — re-run when session expires)
- Docker Desktop running (for backend/AI/crawler image builds)

```bash
./deploy.sh backend           # Backend API → ECR → EC2
./deploy.sh ai-service        # AI service → ECR → EC2
./deploy.sh crawler           # Crawler → ECR → EC2
./deploy.sh internal          # Internal backend → ECR → EC2
./deploy.sh widget            # Widget → S3 + CloudFront
./deploy.sh dashboard         # Customer dashboard → S3 + CloudFront
./deploy.sh internal-dashboard  # Admin dashboard → S3 + CloudFront
./deploy.sh all               # Everything
```

The pre-commit hook (`git push`) runs typecheck + builds on all frontends before allowing a push.

---

## Infrastructure

| Service | URL | How served |
|---|---|---|
| Customer dashboard | `app.augnovo.com` | S3 + CloudFront |
| Customer API | `api.augnovo.com` | CloudFront → EC2 :80 |
| Widget host | `chat.augnovo.com`, `*.chat.augnovo.com` | S3 + CloudFront |
| Admin dashboard | `admin.augnovo.com` | S3 + CloudFront |
| Admin API | `admin.augnovo.com/api/*` | CloudFront → EC2 :8080 |

EC2 instance: `i-09db3417686c9c6dc` — Elastic IP `44.205.231.170` (us-east-1a)

SSH access uses **EC2 Instance Connect** (no permanent key needed):

```bash
# The deploy script handles this automatically.
# To SSH manually:
KEY=/tmp/ec2_key
ssh-keygen -t rsa -b 2048 -f $KEY -N "" -q
aws ec2-instance-connect send-ssh-public-key \
  --instance-id i-09db3417686c9c6dc --availability-zone us-east-1a \
  --instance-os-user ec2-user --ssh-public-key file://${KEY}.pub \
  --region us-east-1
ssh -i $KEY ec2-user@44.205.231.170
```

---

## Environment variables reference

### `apps/backend/.env`

| Variable | Description |
|---|---|
| `MONGODB_URI` | MongoDB Atlas connection string |
| `JWT_SECRET` | Secret for signing user JWTs |
| `STRIPE_SECRET_KEY` | Stripe live/test secret key (`sk_live_...`) |
| `STRIPE_PUBLISHABLE_KEY` | Stripe publishable key (`pk_live_...`) |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret (`whsec_...`) |
| `OPENROUTER_API_KEY` | OpenRouter API key |
| `DASHBOARD_URL` | `https://app.augnovo.com` |
| `INTERNAL_JWT_SECRET` | Secret for internal admin JWTs |
| `INTERNAL_ADMIN_USER` | Admin login username |
| `INTERNAL_ADMIN_PASS` | Admin login password |

### `apps/ai-service/.env`

| Variable | Description |
|---|---|
| `MONGODB_URI` | MongoDB Atlas connection string |
| `OPENROUTER_API_KEY` | OpenRouter API key |
| `LLM_MODEL` | Default chat model (default: `openrouter/google/gemini-2.5-flash`) |
| `INDEXING_MODEL` | Model for document indexing (default: `openrouter/google/gemini-2.5-flash`) |
| `NAVIGATION_MODEL` | Model for RAG tree navigation (default: `openrouter/google/gemini-2.5-flash`) |
| `CHAT_MODEL_DEFAULT` | Default answer model (default: `openrouter/anthropic/claude-haiku-4.5`) |
| `GUARD_MODEL` | Response guard model (default: `openrouter/google/gemini-2.5-flash`) |

---

## Tech stack

| Layer | Technology |
|---|---|
| Customer + Admin frontends | React 18, Vite, Tailwind CSS, TanStack Query |
| Widget | React 18, Vite (served from S3/CloudFront) |
| Backend API | Node.js, Express, MongoDB (Mongoose) |
| AI service | Python 3.11+, FastAPI, LiteLLM, PyMuPDF |
| Crawler | Node.js + Playwright |
| Database | MongoDB Atlas |
| Payments | Stripe (GBP) |
| LLM routing | OpenRouter |
| Hosting | AWS EC2 (t4g.medium, arm64), S3, CloudFront |
