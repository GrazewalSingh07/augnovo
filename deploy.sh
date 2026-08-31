#!/bin/bash
# Augnovo deployment script
# Usage:
#   ./deploy.sh backend          — build + deploy backend to EC2
#   ./deploy.sh internal         — build + deploy internal backend to EC2
#   ./deploy.sh dashboard        — build + deploy dashboard to S3/CloudFront
#   ./deploy.sh all              — deploy everything

set -e

EC2_ID="i-09db3417686c9c6dc"
EC2_AZ="us-east-1a"
# Always fetch current IP/hostname from AWS — survives reboots and resizes
EC2_IP=$(aws ec2 describe-instances --instance-ids $EC2_ID --region us-east-1 \
  --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)
EC2_HOST=$(aws ec2 describe-instances --instance-ids $EC2_ID --region us-east-1 \
  --query 'Reservations[0].Instances[0].PublicDnsName' --output text)
ECR="203320211923.dkr.ecr.us-east-1.amazonaws.com"
REGION="us-east-1"
KEY_FILE="/tmp/ec2_temp_key"

# ── SSH helper ────────────────────────────────────────────────────────────────
ec2_ssh() {
  # Refresh Instance Connect key (60s window)
  ssh-keygen -t rsa -b 2048 -f "$KEY_FILE" -N "" -q -y 2>/dev/null || true
  aws ec2-instance-connect send-ssh-public-key \
    --instance-id $EC2_ID --availability-zone $EC2_AZ \
    --instance-os-user ec2-user \
    --ssh-public-key "file://${KEY_FILE}.pub" \
    --region $REGION --query 'Success' --output text > /dev/null
  ssh -i "$KEY_FILE" -o StrictHostKeyChecking=no ec2-user@$EC2_IP "$@"
}

ec2_scp() {
  ssh-keygen -t rsa -b 2048 -f "$KEY_FILE" -N "" -q -y 2>/dev/null || true
  aws ec2-instance-connect send-ssh-public-key \
    --instance-id $EC2_ID --availability-zone $EC2_AZ \
    --instance-os-user ec2-user \
    --ssh-public-key "file://${KEY_FILE}.pub" \
    --region $REGION --query 'Success' --output text > /dev/null
  scp -i "$KEY_FILE" -o StrictHostKeyChecking=no "$@"
}

# ── Backend ───────────────────────────────────────────────────────────────────
deploy_backend() {
  echo "▶ Building backend..."
  tar -czf /tmp/backend-src.tar.gz \
    --exclude='node_modules' --exclude='.git' --exclude='dist' \
    package.json package-lock.json packages/ apps/backend/

  echo "▶ Uploading to EC2..."
  ec2_scp /tmp/backend-src.tar.gz ec2-user@$EC2_IP:/tmp/

  echo "▶ Building image on EC2 and deploying..."
  ec2_ssh "
    set -e
    aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $ECR 2>&1 | tail -1
    mkdir -p /tmp/backend-build && tar -xzf /tmp/backend-src.tar.gz -C /tmp/backend-build 2>/dev/null || true
    cd /tmp/backend-build
    docker build --platform linux/arm64 -t $ECR/augnovo-backend:latest -f apps/backend/Dockerfile . 2>&1 | tail -5
    docker push $ECR/augnovo-backend:latest 2>&1 | tail -3
    rm -rf /tmp/backend-build /tmp/backend-src.tar.gz
    docker pull $ECR/augnovo-backend:latest 2>&1 | tail -1
    HOST_IP=\$(hostname -I | awk '{print \$1}')
    docker stop augnovo-backend && docker rm augnovo-backend
    docker run -d --name augnovo-backend \
      --env-file ~/augnovo/.env -e PORT=4000 -e AI_SERVICE_URL=http://\${HOST_IP}:8000 \
      -p 80:4000 --restart unless-stopped $ECR/augnovo-backend:latest
    sleep 3 && curl -s -o /dev/null -w 'Backend: %{http_code}\n' http://localhost/api/billing/plans
  "
  echo "✓ Backend deployed"
}

# ── Internal backend ──────────────────────────────────────────────────────────
deploy_internal() {
  echo "▶ Building internal backend..."
  tar -czf /tmp/internal-src.tar.gz \
    --exclude='node_modules' --exclude='.git' --exclude='dist' \
    package.json package-lock.json packages/ apps/internal/backend/

  echo "▶ Uploading to EC2..."
  ec2_scp /tmp/internal-src.tar.gz ec2-user@$EC2_IP:/tmp/

  echo "▶ Building image on EC2 and deploying..."
  ec2_ssh "
    set -e
    aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $ECR 2>&1 | tail -1
    mkdir -p /tmp/internal-build && tar -xzf /tmp/internal-src.tar.gz -C /tmp/internal-build 2>/dev/null || true
    cd /tmp/internal-build
    docker build --platform linux/arm64 -t $ECR/augnovo-internal-backend:latest -f apps/internal/backend/Dockerfile . 2>&1 | tail -5
    docker push $ECR/augnovo-internal-backend:latest 2>&1 | tail -3
    rm -rf /tmp/internal-build /tmp/internal-src.tar.gz
    docker pull $ECR/augnovo-internal-backend:latest 2>&1 | tail -1
    docker stop augnovo-internal-backend && docker rm augnovo-internal-backend
    docker run -d --name augnovo-internal-backend \
      --env-file ~/augnovo/.env -e INTERNAL_PORT=4100 \
      -p 8080:4100 --restart unless-stopped $ECR/augnovo-internal-backend:latest
    sleep 3 && curl -s -o /dev/null -w 'Internal: %{http_code}\n' http://localhost:8080/api/plans
  "
  echo "✓ Internal backend deployed"
}

# ── Dashboard ─────────────────────────────────────────────────────────────────
deploy_dashboard() {
  echo "▶ Building dashboard..."
  pnpm --filter dashboard build

  echo "▶ Syncing to S3..."
  aws s3 sync apps/dashboard/dist s3://augnovo-dashboard --delete --region $REGION 2>&1 | tail -3

  echo "▶ Invalidating CloudFront..."
  aws cloudfront create-invalidation \
    --distribution-id E2RXMYYIM8V4GK --paths "/*" \
    --region $REGION --query 'Invalidation.Status' --output text
  echo "✓ Dashboard deployed"
}

# ── Main ──────────────────────────────────────────────────────────────────────
case "${1:-all}" in
  backend)   deploy_backend ;;
  internal)  deploy_internal ;;
  dashboard) deploy_dashboard ;;
  all)
    deploy_backend
    deploy_internal
    deploy_dashboard
    ;;
  *)
    echo "Usage: ./deploy.sh [backend|internal|dashboard|all]"
    exit 1
    ;;
esac
