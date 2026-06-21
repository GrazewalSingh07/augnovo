FROM node:20-alpine

WORKDIR /app

# Copy root package files for workspaces
COPY package.json package-lock.json ./

# Copy shared packages
COPY packages/ ./packages/

# Copy backend app
COPY apps/backend/ ./apps/backend/

# Install dependencies (workspaces)
RUN npm ci --workspace=apps/backend --workspace=packages/db

WORKDIR /app/apps/backend

EXPOSE 4000

CMD ["node", "src/index.js"]
