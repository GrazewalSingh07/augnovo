FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/ ./packages/
COPY apps/internal/backend/ ./apps/internal/backend/

RUN npm ci --workspace=apps/internal/backend --workspace=packages/db --ignore-scripts

WORKDIR /app/apps/internal/backend

EXPOSE 4000

CMD ["node", "src/index.js"]
