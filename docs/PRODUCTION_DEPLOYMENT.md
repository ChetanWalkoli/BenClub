# Benclub Production Deployment Guide

This guide documents the production topology, MongoDB Atlas setup, environment variables, and verification steps for deploying **Benclub MVP v1.0**.

## 1. Deployment Topology

Benclub combines a React SPA (`apps/web`) with a stateful HTTP + WebSocket API server (`apps/api`) backed by MongoDB Atlas and Google Gemini:

| Component | Recommended Host | Artifact / Entry | Key Constraints |
|---|---|---|---|
| **Frontend SPA** | Vercel (or Render Static / CDN) | `apps/web` (`npm run build --workspace=@benclub/web`) | Configure `VITE_API_BASE_URL` when hosted separately from the API. Ships `Referrer-Policy: no-referrer` via `apps/web/vercel.json`. |
| **API + WebSocket Server** | Render Web Service (`render.yaml`) | `apps/api` (`npm run start --workspace=@benclub/api`) | **Must run as `numInstances: 1`** (`WEB_CONCURRENCY=1`) because active Yjs rooms and per-room `MongoRoomPersistence` queues live in-process. Requires persistent HTTP-to-WebSocket upgrades on `/collaboration/:roomId`. |
| **Database** | MongoDB Atlas (M0/M2/M10+) | `MONGODB_URI` (`mongodb+srv://`) | TLS enabled by default; replica set supports atomic invitation acceptance transactions and continuous oplog backups. |
| **AI Provider** | Google Gemini API | `GEMINI_API_KEY` (server-only) | Default model `gemini-3.5-flash-lite`. Never expose key to `VITE_*` variables. |

### Recommended Cookie & Origin Architecture

1. **Preferred — Shared Registrable Domain (Same-Site):**
   - Frontend: `https://app.your-benclub-domain.com`
   - Backend + WS: `https://api.your-benclub-domain.com`
   - Set `WEB_ORIGIN=https://app.your-benclub-domain.com`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=lax`, `TRUST_PROXY=1`.
   - `VITE_API_BASE_URL=https://api.your-benclub-domain.com`.
2. **Split Default Hosting Domains (Cross-Site, e.g., `*.vercel.app` + `*.onrender.com`):**
   - Because `vercel.app` and `onrender.com` are different sites, set `COOKIE_SAMESITE=none` and `COOKIE_SECURE=true` so browsers include `benclub.sid` and `benclub.csrf` on cross-origin `fetch(..., { credentials: 'include' })` and WebSocket upgrades.
   - `apps/api/src/config/env.ts` rejects `COOKIE_SAMESITE=none` if `COOKIE_SECURE=false`.

---

## 2. MongoDB Atlas Readiness Checklist

1. **Cluster & Network Access:**
   - Provision a MongoDB Atlas cluster in the same region as Render (`oregon` recommended in `render.yaml`).
   - Restrict **IP Access List** to Render's outbound IPs (or VPC peering on dedicated tiers). Never leave `0.0.0.0/0` open unnecessarily in production.
2. **Database User & Least Privilege:**
   - Create a dedicated application user scoped to the `benclub` database with role **`readWrite` on database `benclub` only** (avoid `atlasAdmin` or cluster-wide read/write).
3. **Connection String & Pool Configuration:**
   - Use `mongodb+srv://` (forces TLS).
   - Set `MONGODB_MAX_POOL_SIZE=20`, `MONGODB_SERVER_SELECTION_TIMEOUT_MS=10000`, `MONGODB_SOCKET_TIMEOUT_MS=45000`.
4. **Indexes Verified in Schemas:**
   - `users`: unique `email`
   - `workspaces`: `ownerId`, `updatedAt`, unique `collaborationRoomId`
   - `workspacemembers`: unique `{ workspaceId, userId }`, `{ userId, joinedAt }`
   - `canvasdocuments`: unique `workspaceId`, unique `roomId`
   - `canvasdocumentupdates`: unique `{ roomId, updateId }`, `{ roomId, _id }`
   - `comments`: `{ workspaceId, createdAt }`, `{ workspaceId, objectId, createdAt }`, `{ parentCommentId, createdAt }`
   - `invitations`: unique `tokenHash`, `{ workspaceId, status, createdAt }`, `{ expiresAt }`
   - `workspacesnapshots`: `{ workspaceId, createdAt }`, `{ workspaceId, roomId, createdAt }`
5. **Backups & Recovery:**
   - Enable Atlas Continuous Cloud Backup or Daily Snapshots on M10+ clusters (or scheduled `mongodump` exports on lower tiers).
   - Test snapshot restoration into a staging cluster quarterly and confirm `CanvasDocument`, `CanvasDocumentUpdate`, and `WorkspaceSnapshot` binary fields remain intact.

---

## 3. Deploying Backend (`render.yaml` + `Dockerfile`)

1. Connect the repository in Render as a Blueprint (`render.yaml`, configured for `runtime: docker` using root `Dockerfile`) or Docker Web Service.
2. Confirm settings:
   - **Instance count:** `1` (`numInstances: 1` — mandatory for single-writer Yjs rooms).
   - **Runtime / Dockerfile:** `docker` (`./Dockerfile`, `PORT=4000`, `CMD ["node", "apps/api/dist/server.js"]`).
   - **Health Check Path:** `/api/ready`
   - **Cookie Policy:** `COOKIE_SAMESITE=none` in `render.yaml` for cross-origin `*.vercel.app` + `*.onrender.com` deployments (change to `lax` if hosting both on subdomains of one custom domain).
3. Configure secrets in Render Dashboard (never commit them to Git):
   - `MONGODB_URI`
   - `SESSION_SECRET` (minimum 64 hex chars via `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)
   - `WEB_ORIGIN` (exact `https://...` URL, no trailing slash)
   - `GEMINI_API_KEY`
4. Verify deployment:
   - `GET https://<api-host>/api/health` → `200 OK` (`status: "ok"`)
   - `GET https://<api-host>/api/ready` → `200 OK` (`status: "ready"`, `database: "connected"`, `persistence.errorRooms: 0`)

---

## 4. Deploying Frontend (`vercel.json` / `apps/web/vercel.json`)

1. Create a Vercel project rooted at **`apps/web`** (uses `apps/web/vercel.json`) or at the **repository root** (uses root `vercel.json`, which builds `@benclub/web` and outputs `apps/web/dist`).
2. Configure environment variable in Vercel:
   - `VITE_API_BASE_URL=https://<api-host>`
   - Ensure **zero** server secrets (`GEMINI_API_KEY`, `SESSION_SECRET`, `MONGODB_URI`) are added to Vercel.
3. Verify deployed headers (`vercel.json` + `apps/web/index.html`):
   - `Referrer-Policy: no-referrer`
   - `X-Content-Type-Options: nosniff`
   - `X-Frame-Options: DENY`
4. Run a smoke test in production Chrome:
   - Sign up → Create workspace → Open canvas → Verify `Saved to server` → Invite a second browser via `/invite/<token>` → Run AI Summary → Save & restore a snapshot.

---

## 5. Docker & Docker Compose (`Dockerfile`, `apps/web/Dockerfile`, `docker-compose.yml`)

To run or self-host the entire stack (MongoDB + API + Nginx SPA reverse proxy) via Docker:

```powershell
docker compose up --build -d
```

- `web` serves the built Vite SPA on port `8080` and proxies `/api/*` and `/collaboration/*` (WebSockets) to the single-instance `api` container via `apps/web/nginx.conf`.
- For public HTTPS behind a domain, set `DOCKER_NODE_ENV=production`, `DOCKER_WEB_ORIGIN=https://your-domain`, `DOCKER_COOKIE_SECURE=true`, and a strong `SESSION_SECRET`.
