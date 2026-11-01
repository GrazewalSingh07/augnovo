#!/bin/bash
# LEGACY (Virginia account, parked since 1 Nov 2026). Production is the London
# account and deploys through .github/workflows/deploy-uk.yml on push to main of
# augnovo-ai/root-monorepo. Keep this only for the old account's emergency use.
# Augnovo deployment script — images built locally, EC2 only pulls + runs
# Usage:
#   ./deploy.sh backend          — build + push backend, restart on EC2
#   ./deploy.sh ai-service       — build + push AI service, restart on EC2
#   ./deploy.sh internal         — build + push internal backend, restart on EC2
#   ./deploy.sh dashboard        — build dashboard, push to S3/CloudFront
#   ./deploy.sh all              — deploy everything
#
# ⚠  PRODUCTION ONLY — always test locally first with: make dev-backend

set -e

# ── Production gate ────────────────────────────────────────────────────────────
# Require explicit confirmation before touching prod. Skip with SKIP_CONFIRM=1.
if [[ "${SKIP_CONFIRM}" != "1" ]]; then
  echo ""
  echo "  ⚠️  PRODUCTION DEPLOYMENT"
  echo "  Target: EC2 ${EC2_IP:-44.205.231.170} (live)"
  echo ""
  read -r -p "  Type 'deploy' to confirm: " confirm
  if [[ "${confirm}" != "deploy" ]]; then
    echo "  Aborted."
    exit 0
  fi
  echo ""
fi

EC2_ID="i-09db3417686c9c6dc"
EC2_AZ="us-east-1a"
EC2_IP="44.205.231.170"  # Elastic IP — permanent, survives restarts
ECR="203320211923.dkr.ecr.us-east-1.amazonaws.com"
REGION="us-east-1"
KEY_FILE="/tmp/ec2_temp_key"

# ── ECR login (local Mac) ─────────────────────────────────────────────────────
ecr_login() {
  aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $ECR 2>&1 | tail -1
}

# ── SSH helpers ───────────────────────────────────────────────────────────────
_refresh_key() {
  rm -f "$KEY_FILE" "$KEY_FILE.pub"
  ssh-keygen -t rsa -b 2048 -f "$KEY_FILE" -N "" -q 2>/dev/null || true
  aws ec2-instance-connect send-ssh-public-key \
    --instance-id $EC2_ID --availability-zone $EC2_AZ \
    --instance-os-user ec2-user \
    --ssh-public-key "file://${KEY_FILE}.pub" \
    --region $REGION --query 'Success' --output text > /dev/null
}

ec2_ssh() { _refresh_key; ssh -i "$KEY_FILE" -o StrictHostKeyChecking=no ec2-user@$EC2_IP "$@"; }
ec2_scp() { _refresh_key; scp -i "$KEY_FILE" -o StrictHostKeyChecking=no "$@"; }

# ── Shared: copy compose file + ECR login on EC2 ─────────────────────────────
ec2_update_compose() {
  ec2_scp docker-compose.prod.yml ec2-user@$EC2_IP:~/augnovo/docker-compose.prod.yml
  ec2_ssh "
    aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $ECR 2>&1 | tail -1
    cd ~/augnovo && cp docker-compose.prod.yml docker-compose.yml
  "
}

# ── Backend ───────────────────────────────────────────────────────────────────
deploy_backend() {
  echo "▶ Building backend locally (arm64)..."
  ecr_login
  docker buildx build --platform linux/arm64 \
    -t $ECR/augnovo-backend:latest \
    -f apps/backend/Dockerfile \
    --push \
    .

  echo "▶ Restarting backend on EC2..."
  ec2_update_compose
  ec2_ssh "
    set -e
    cd ~/augnovo
    docker-compose pull backend 2>&1 | tail -2
    docker-compose up -d --no-build backend
    sleep 3
    curl -s -o /dev/null -w 'Backend: %{http_code}\n' http://localhost/api/billing/plans
  "
  echo "✓ Backend deployed"
}

# ── Crawler ──────────────────────────────────────────────────────────────────
deploy_crawler() {
  echo "▶ Clearing local Docker cache before Playwright build..."
  docker system prune -af --volumes 2>/dev/null || true

  echo "▶ Building crawler locally (arm64)..."
  ecr_login
  docker buildx build --platform linux/arm64 \
    -t $ECR/augnovo-crawler:latest \
    -f apps/crawler/Dockerfile \
    --push \
    .

  echo "▶ Deploying crawler on EC2..."
  ec2_update_compose
  ec2_ssh "
    set -e
    cd ~/augnovo
    # Remove old crawler image before pulling new one to avoid ENOSPC
    docker stop augnovo-crawler 2>/dev/null || true
    docker rm augnovo-crawler 2>/dev/null || true
    docker rmi $ECR/augnovo-crawler:latest 2>/dev/null || true
    docker image prune -f 2>/dev/null || true
    docker-compose pull crawler 2>&1 | tail -3
    docker-compose up -d --no-build crawler
    sleep 4
    docker ps --filter name=augnovo-crawler --format '{{.Status}}'
    docker image prune -f 2>/dev/null || true
  "
  echo "✓ Crawler deployed"
}

# ── AI service ────────────────────────────────────────────────────────────────
deploy_ai_service() {
  echo "▶ Building AI service locally (arm64)..."
  ecr_login
  docker buildx build --platform linux/arm64 \
    -t $ECR/augnovo-ai-service:latest \
    -f apps/ai-service/Dockerfile \
    --push \
    .

  echo "▶ Restarting AI service on EC2..."
  ec2_update_compose
  ec2_ssh "
    set -e
    cd ~/augnovo
    docker-compose pull ai-service 2>&1 | tail -2
    docker-compose up -d --no-build ai-service
    sleep 10
    curl -s -o /dev/null -w 'AI service: %{http_code}\n' http://localhost:8000/
  "
  echo "✓ AI service deployed"
}

# ── Internal backend ──────────────────────────────────────────────────────────
deploy_internal() {
  echo "▶ Building internal backend locally (arm64)..."
  ecr_login
  docker buildx build --platform linux/arm64 \
    -t $ECR/augnovo-internal-backend:latest \
    -f apps/internal/backend/Dockerfile \
    --push \
    .

  echo "▶ Restarting internal backend on EC2..."
  ec2_update_compose
  ec2_ssh "
    set -e
    cd ~/augnovo
    docker-compose pull internal-backend 2>&1 | tail -2
    docker-compose up -d --no-build internal-backend
    sleep 3
    curl -s -o /dev/null -w 'Internal: %{http_code}\n' http://localhost:8080/
  "
  echo "✓ Internal backend deployed"
}

# ── Internal dashboard ────────────────────────────────────────────────────────
deploy_internal_dashboard() {
  echo "▶ Building internal dashboard..."
  # Built from the monorepo root (pnpm) so a worktree with linked node_modules
  # works too; a missing dist must abort, not sync nothing and claim success.
  pnpm --filter internal-dashboard build || { echo "✗ Internal dashboard build failed"; exit 1; }
  [ -f apps/internal/dashboard/dist/index.html ] || { echo "✗ No dist produced"; exit 1; }

  echo "▶ Syncing to S3..."
  aws s3 sync apps/internal/dashboard/dist s3://augnovo-internal-dashboard --delete --region $REGION 2>&1 | tail -3

  echo "▶ Invalidating CloudFront..."
  aws cloudfront create-invalidation \
    --distribution-id E12VGXS01R39AL --paths "/*" \
    --region $REGION --query 'Invalidation.Status' --output text
  echo "✓ Internal dashboard deployed"
}

# ── Widget host ──────────────────────────────────────────────────────────────
deploy_widget() {
  echo "▶ Building widget-host..."
  cd apps/widget-host && npm install --silent && npm run build && cd ../..
  # Stamp the loader so every deploy points the iframe at a fresh /embed URL —
  # visitors holding a cached copy of the old one get replaced automatically.
  STAMP=$(date -u +%Y%m%d%H%M)
  sed -i '' "s/BUILD_STAMP/${STAMP}/g" apps/widget-host/dist/loader.js 2>/dev/null || sed -i "s/BUILD_STAMP/${STAMP}/g" apps/widget-host/dist/loader.js
  echo "  loader stamped ${STAMP}"

  echo "▶ Syncing to S3..."
  aws s3 sync apps/widget-host/dist s3://augnovo-widget-host --delete --region $REGION 2>&1 | tail -3
  # The entry files must never be cached: visitors load the widget from a
  # customer's page, so a stale index.html/loader.js keeps old code running
  # long after a deploy. Hashed assets under /assets are safe to cache.
  aws s3 cp s3://augnovo-widget-host/index.html s3://augnovo-widget-host/index.html \
    --metadata-directive REPLACE --cache-control "no-cache, must-revalidate" --content-type "text/html" --region $REGION >/dev/null
  aws s3 cp s3://augnovo-widget-host/loader.js s3://augnovo-widget-host/loader.js \
    --metadata-directive REPLACE --cache-control "no-cache, must-revalidate" --content-type "application/javascript" --region $REGION >/dev/null

  echo "▶ Invalidating CloudFront..."
  aws cloudfront create-invalidation \
    --distribution-id E35DSXZ9LS5XR8 --paths "/*" \
    --region $REGION --query 'Invalidation.Status' --output text
  echo "✓ Widget host deployed"
}

# ── Dashboard ─────────────────────────────────────────────────────────────────
deploy_dashboard() {
  echo "▶ Building dashboard..."
  pnpm --filter dashboard build

  # Generate portal-index.html — same bundle but neutral branding so
  # WhatsApp/social crawlers don't show Augnovo title/favicon on *.portal.augnovo.com
  python3 -c "
import re, sys
html = open('apps/dashboard/dist/index.html').read()
html = re.sub(r'<link rel=\"icon\"[^>]*>', '', html)
html = re.sub(r'<title>.*?</title>', '<title>Client Portal</title><meta name=\"robots\" content=\"noindex, nofollow\" />', html, flags=re.DOTALL)
open('apps/dashboard/dist/portal-index.html', 'w').write(html)
print('portal-index.html generated')
"

  echo "▶ Syncing to S3..."
  aws s3 sync apps/dashboard/dist s3://augnovo-dashboard --delete --region $REGION 2>&1 | tail -3
  # Same for the dashboard and the portal shell — the HTML points at hashed
  # bundles, so it has to be re-fetched for a deploy to take effect.
  for f in index.html portal-index.html; do
    aws s3 cp s3://augnovo-dashboard/$f s3://augnovo-dashboard/$f \
      --metadata-directive REPLACE --cache-control "no-cache, must-revalidate" --content-type "text/html" --region $REGION >/dev/null 2>&1 || true
  done

  echo "▶ Invalidating CloudFront (dashboard + portal)..."
  aws cloudfront create-invalidation \
    --distribution-id E2RXMYYIM8V4GK --paths "/*" \
    --region $REGION --query 'Invalidation.Status' --output text
  aws cloudfront create-invalidation \
    --distribution-id E2ID4HU6C822YI --paths "/*" \
    --region $REGION --query 'Invalidation.Status' --output text
  # Customer custom domains are served by the multi-tenant distribution
  # (E214B0PFMNQMJT), which can only be invalidated per tenant.
  for tenant in $(aws cloudfront list-distribution-tenants --region $REGION \
      --query 'DistributionTenantList[].Id' --output text); do
    aws cloudfront create-invalidation-for-distribution-tenant --id "$tenant" \
      --invalidation-batch "{\"Paths\":{\"Quantity\":1,\"Items\":[\"/*\"]},\"CallerReference\":\"deploy-$(date +%s)-$tenant\"}" \
      --region $REGION --query 'Invalidation.Status' --output text || true
  done
  echo "✓ Dashboard deployed"
}

# ── Git push — triggers self-hosted runner to pull new images & restart ────────
git_push() {
  echo "▶ Pushing to git (triggers runner restart on EC2)..."
  git add -A && git diff --cached --quiet || git commit -m "chore: deploy $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  git push origin main
  echo "✓ Runner will pull new images and restart containers automatically"
}

# ── Main ──────────────────────────────────────────────────────────────────────
case "${1:-}" in
  backend)
    deploy_backend
    git_push
    ;;
  ai-service)
    deploy_ai_service
    git_push
    ;;
  crawler)
    deploy_crawler
    git_push
    ;;
  internal)
    deploy_internal
    git_push
    ;;
  widget)             deploy_widget ;;
  dashboard)          deploy_dashboard ;;
  internal-dashboard) deploy_internal_dashboard ;;
  all)
    deploy_backend
    deploy_ai_service
    deploy_crawler
    deploy_internal
    deploy_internal_dashboard
    deploy_dashboard
    git_push
    ;;
  *)
    echo "Usage: ./deploy.sh [backend|ai-service|crawler|internal|internal-dashboard|dashboard|all]"
    exit 1
    ;;
esac
