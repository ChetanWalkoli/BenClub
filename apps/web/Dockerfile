# syntax=docker/dockerfile:1

# ------------------------------------------------------------------------------
# Stage 1: Build @benclub/web static bundle
# ------------------------------------------------------------------------------
FROM node:22-alpine AS builder

WORKDIR /app

ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json

RUN npm ci --workspace=@benclub/web --include-workspace-root

COPY apps/web/tsconfig.json apps/web/tsconfig.app.json apps/web/tsconfig.node.json apps/web/
COPY apps/web/vite.config.ts apps/web/index.html apps/web/
COPY apps/web/src apps/web/src

RUN npm run build --workspace=@benclub/web

# ------------------------------------------------------------------------------
# Stage 2: Serve static SPA and reverse-proxy /api + /collaboration via Nginx
# ------------------------------------------------------------------------------
FROM nginx:1.27-alpine AS runner

COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
