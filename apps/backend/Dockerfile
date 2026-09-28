FROM node:20-alpine
ENV NODE_ENV=production

WORKDIR /app

# Copy root package files for workspaces
COPY package.json package-lock.json ./

# Copy shared packages
COPY packages/ ./packages/

# Copy backend app
COPY apps/backend/ ./apps/backend/

# Install dependencies. --ignore-scripts skips the root package.json's
# `prepare: husky` hook, which would otherwise fail with exit 127 (husky is a
# dev-only git-hooks tool and isn't installed in the container).
RUN npm ci --workspace=apps/backend --workspace=packages/db --ignore-scripts

WORKDIR /app/apps/backend

EXPOSE 4000

CMD ["node", "src/index.js"]
