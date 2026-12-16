# syntax=docker/dockerfile:1

# ------------------------------------------------------------------------------
# Stage 1: Install workspace deps for @benclub/api and compile TypeScript
# ------------------------------------------------------------------------------
FROM node:22-alpine3.22 AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json

RUN npm ci --workspace=@benclub/api --include-workspace-root

COPY apps/api/tsconfig.json apps/api/tsconfig.json
COPY apps/api/src apps/api/src

RUN npm run build --workspace=@benclub/api

# ------------------------------------------------------------------------------
# Stage 2: Minimal production runtime (single-instance Express + Yjs WS server)
# ------------------------------------------------------------------------------
FROM node:22-alpine3.22 AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
ENV WEB_CONCURRENCY=1

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json

RUN npm ci --omit=dev --workspace=@benclub/api --include-workspace-root \
  && npm cache clean --force

COPY --from=builder /app/apps/api/dist apps/api/dist

RUN chown -R node:node /app
USER node

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/ready').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/api/dist/server.js"]
