# Benclub

**Create together. Stay in sync. Turn ideas into action.**

Benclub is an AI-powered, offline-capable collaborative visual creation platform built over a 7-day engineering roadmap and validated end to end against MongoDB Atlas and the Gemini API. It combines a React Flow visual canvas (`@xyflow/react`), Yjs CRDT multiplayer editing, `y-indexeddb` browser offline persistence, durable MongoDB binary update logs & compacted snapshots, a canvas-aware Gemini AI assistant (`gemini-3.5-flash-lite`), threaded comments, hashed single-use invitations, and CRDT-safe version history restoration.

## Tech Stack

- **Frontend (`apps/web`):** React 19, TypeScript, Vite 6, `@xyflow/react` 13, `yjs` 13, `y-websocket` 3, `y-indexeddb` 9, SCSS Modules, React Router 7, Zustand, Lucide React, Framer Motion, Zod, Fontsource (`Geist` + `IBM Plex Mono`)
- **Backend (`apps/api`):** Node.js, Express 4, TypeScript, `ws` 8, `yjs` 13, `y-protocols`, `@google/genai`, MongoDB, Mongoose 8, Zod, `bcryptjs`, `express-session` + `connect-mongo`, `helmet`, `cors`, `express-rate-limit`
- **Design Methodology:** [Unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky (CC BY 4.0) — installed locally in `.agents/skills/unslop` and enforced via `AGENTS.md`

## Folder Structure

```text
BenClub/
  .agents/skills/unslop/     # Installed Unslop design skill
  apps/
    api/                     # Express + TypeScript + MongoDB + Yjs WS + Gemini AI API
    web/                     # React + TypeScript + Vite + React Flow SPA (+ vercel.json)
  docs/                      # Architecture, security, API, deployment, demo & milestone reports
  .env.example               # Local development environment template
  .env.production.example    # Production environment template (no secrets)
  render.yaml                # Single-instance persistent backend deployment manifest
  AGENTS.md                  # Permanent agent instructions (including mandatory Unslop workflow)
  package.json
```

## Prerequisites

- Node.js 20+ and npm 10+
- MongoDB running locally on `mongodb://127.0.0.1:27017` (or a MongoDB Atlas connection URI)

## Local Setup (Windows PowerShell)

```powershell
# 1. Install dependencies across workspaces
npm install

# 2. Create your local environment file from the template
Copy-Item .env.example .env
# Edit .env and set a random SESSION_SECRET (at least 16 chars in dev, 32+ in prod)

# 3. Ensure local MongoDB service is running
Get-Service *mongo*

# 4. Run API (port 4000) and Web (port 5173) together
npm run dev
```

Or run them in separate PowerShell terminals:

```powershell
# Terminal 1 — Backend API
npm run dev:api

# Terminal 2 — Frontend Vite dev server
npm run dev:web
```

Open `http://localhost:5173` in your browser. Vite proxies `/api/*` to `http://localhost:4000`.

## Environment Variables

See `.env.example` for local development and `.env.production.example` for production deployments:

| Variable | Description | Default (Dev) |
|---|---|---|
| `NODE_ENV` | `development`, `test`, or `production` | `development` |
| `PORT` | Express API + WebSocket server port | `4000` |
| `MONGODB_URI` | MongoDB / MongoDB Atlas URI (required in production) | `mongodb://127.0.0.1:27017/benclub` |
| `SESSION_SECRET` | Express session signing secret (32+ chars required in production) | Dev fallback only |
| `WEB_ORIGIN` | Allowed HTTPS origin for CORS, CSRF Origin, WS Origin, and invite links | `http://localhost:5173` |
| `COOKIE_SECURE` | Set `true` behind HTTPS in production | `false` in dev, `true` in prod |
| `COOKIE_SAMESITE` | Session and CSRF cookie `SameSite` policy (`lax`, `strict`, `none`) | `lax` |
| `TRUST_PROXY` | Reverse-proxy hop count for Express `trust proxy` | `0` in dev, `1` in prod |
| `GEMINI_API_KEY` | Server-only Google Gemini API key (never exposed to `apps/web`) | Unset |
| `GEMINI_MODEL` | Gemini model ID for Canvas Assistant | `gemini-3.5-flash-lite` |
| `VITE_API_BASE_URL` | Optional API/WS origin override for split frontend builds | Empty (uses Vite proxy) |

## Verification Commands

```powershell
npm run typecheck   # TypeScript check across API and Web
npm run lint        # ESLint across API and Web
npm run build       # Production TypeScript and Vite builds
npm test            # Backend MongoDB integration tests + Frontend unit tests
```

## Documentation

- [PRD](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Frontend Design System & Unslop Workflow](docs/FRONTEND_DESIGN_SYSTEM.md)
- [Collaboration & Persistence Architecture](docs/COLLABORATION_ARCHITECTURE.md)
- [Security Architecture](docs/SECURITY.md)
- [API Reference](docs/API.md)
- [Production Deployment Guide](docs/PRODUCTION_DEPLOYMENT.md)
- [Release Checklist](docs/RELEASE_CHECKLIST.md)
- [Final MVP Demo Script](docs/DEMO_SCRIPT.md)
- [Known Limitations](docs/KNOWN_LIMITATIONS.md)
- [Day 1](docs/DAY_1_COMPLETION.md) · [Day 2](docs/DAY_2_COMPLETION.md) · [Day 3](docs/DAY_3_COMPLETION.md) · [Day 4](docs/DAY_4_COMPLETION.md) · [Day 5](docs/DAY_5_COMPLETION.md) · [Day 6](docs/DAY_6_COMPLETION.md) · [Day 7](docs/DAY_7_COMPLETION.md)
- [Third-Party Notices](docs/THIRD_PARTY_NOTICES.md)
