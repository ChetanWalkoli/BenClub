# Benclub MVP v1.0 — Known Limitations & Post-MVP Scope

This document transparently records architectural boundaries and deliberate MVP scoping decisions in Benclub v1.0.

## 1. Single-Writer Collaboration Backend (In-Process Room Ownership)
- **Constraint:** Active `Y.Doc` rooms and per-room serialized `RoomPersistenceQueue` chains live in memory inside a single Node.js backend process (`numInstances: 1` in `render.yaml`, `WEB_CONCURRENCY=1` in `.env.production.example`).
- **Impact:** Horizontal autoscaling or multiple API replicas without coordination would risk split-brain room state or concurrent compaction races.
- **Post-MVP Path:** Introduce Redis pub/sub for cross-node Yjs sync + distributed room leases (or sticky room routing + MongoDB optimistic document epoch guards).

## 2. Offline App-Shell Boot (No Service Worker Asset Cache)
- **Constraint:** `y-indexeddb` (`benclub:doc:<roomId>`) durably persists previously opened workspace documents across browser refreshes and offline edits as long as the React/Vite app shell loads from browser cache or server. A full cold-start launch in a completely offline fresh tab without cached assets is not supported without a Service Worker.
- **Rationale:** Avoiding an aggressive Service Worker prevents stale authenticated bundles or accidental caching of `/api/*` user data during MVP delivery.
- **Post-MVP Path:** Add an explicit static-asset-only PWA Service Worker (`dist/assets/*` only, never caching `/api/*` or `/collaboration/*`).

## 3. MVP Permission Granularity & Comment Scoping
- **Constraint:** Workspaces implement two roles (`owner` and `editor`); a read-only `viewer` role is excluded from the MVP. Comment threads are intentionally capped at 1 reply level and updated via authenticated REST mutations rather than pushed over WebSocket frames.

## 4. Large-Canvas Performance & AI Context Bounds
- **Measurement:** Real Chromium + MongoDB Atlas benchmarks ran cleanly up to **1,000 canvas objects** (initial render `558 ms`, local object creation `32.2 ms`, JS heap `86.8 MB`, remote propagation `107 ms`). Beyond `1,000+` nodes, React Flow DOM/edge overhead grows monotonically and React Flow edge virtualization/viewport culling should be considered.
- **AI Context Guard:** Gemini requests enforce `AI_MAX_CANVAS_NODES` (default `300`), `AI_MAX_CANVAS_EDGES` (default `500`), and `60,000` text characters (`413 AI_CONTEXT_TOO_LARGE` when exceeded) so prompts never hit silent truncation or runaway token costs.

## 5. Production Deployment Readiness vs. Active Public Hosting
- Production manifests (`render.yaml`, `apps/web/vercel.json`, `.env.production.example`) and readiness endpoints (`/api/health`, `/api/ready`) have been built and verified locally against live **MongoDB Atlas** and the live **Gemini API** (`gemini-3.5-flash-lite`). Live public deployment to Render/Vercel awaits operator provisioning and secret entry as documented in [PRODUCTION_DEPLOYMENT.md](PRODUCTION_DEPLOYMENT.md).
