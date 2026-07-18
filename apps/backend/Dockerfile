FROM node:20-alpine

WORKDIR /app

# Copy root package files for workspaces
COPY package.json package-lock.json ./

# Copy shared packages
COPY packages/ ./packages/

# Copy backend app
COPY apps/backend/ ./apps/backend/

# Install dependencies (workspaces). HUSKY=0 disables the root package.json's
# `prepare: husky` postinstall hook — husky is a dev-only tool for git hooks
# and shouldn't run inside the container.
RUN HUSKY=0 npm ci --workspace=apps/backend --workspace=packages/db

WORKDIR /app/apps/backend

EXPOSE 4000

CMD ["node", "src/index.js"]
