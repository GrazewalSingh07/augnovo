FROM node:20-alpine
ENV NODE_ENV=production

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/ ./packages/
COPY apps/internal/backend/ ./apps/internal/backend/
# The enterprise routes reuse the main backend's enterpriseService (Stripe
# metered billing, emails), so the backend workspace ships in this image too.
COPY apps/backend/ ./apps/backend/

RUN npm ci --workspace=apps/internal/backend --workspace=apps/backend --workspace=packages/db --ignore-scripts

WORKDIR /app/apps/internal/backend

EXPOSE 4000

CMD ["node", "src/index.js"]
