# Benclub

**Create together. Stay in sync. Turn ideas into action.**

Benclub is an AI-powered, offline-capable collaborative visual creation platform built as a 7-day MVP. This repository currently contains the **Day 1 Foundation**: authentication, MongoDB-backed sessions, workspace management with owner/editor RBAC foundations, a workspace shell ready for React Flow and Yjs, and an Unslop-crafted light/dark design system.

## Tech Stack

- **Frontend (`apps/web`):** React 19, TypeScript, Vite 6, SCSS Modules, React Router 7, Zustand, Lucide React, Framer Motion, Zod, Fontsource (`Geist` + `IBM Plex Mono`)
- **Backend (`apps/api`):** Node.js, Express 4, TypeScript, MongoDB, Mongoose 8, Zod, `bcryptjs`, `express-session` + `connect-mongo`, `helmet`, `cors`, `express-rate-limit`
- **Design Methodology:** [Unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky (CC BY 4.0) — installed locally in `.agents/skills/unslop` and enforced via `AGENTS.md`

## Folder Structure

```text
BenClub/
  .agents/skills/unslop/   # Installed Unslop design skill
  apps/
    api/                   # Express + TypeScript + MongoDB API
    web/                   # React + TypeScript + Vite + SCSS Modules SPA
  docs/
    PRD.md
    ARCHITECTURE.md
    FRONTEND_DESIGN_SYSTEM.md
    COLLABORATION_ARCHITECTURE.md
    SECURITY.md
    API.md
    DAY_1_COMPLETION.md
    THIRD_PARTY_NOTICES.md
  .env.example
  AGENTS.md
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

See `.env.example` for the full template:

| Variable | Description | Default (Dev) |
|---|---|---|
| `NODE_ENV` | `development`, `test`, or `production` | `development` |
| `PORT` | Express API port | `4000` |
| `MONGODB_URI` | MongoDB connection string (required in production) | `mongodb://127.0.0.1:27017/benclub` |
| `SESSION_SECRET` | Express session signing secret (32+ chars required in production) | Dev fallback only |
| `WEB_ORIGIN` | Allowed frontend origin for CORS and CSRF Origin checks | `http://localhost:5173` |
| `COOKIE_SECURE` | Set `true` behind HTTPS in production | `false` in dev, `true` in prod |
| `VITE_API_BASE_URL` | Optional API origin override for frontend builds | Empty (uses Vite `/api` proxy) |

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
- [Collaboration Architecture (Day 2–4 Plan)](docs/COLLABORATION_ARCHITECTURE.md)
- [Security Architecture](docs/SECURITY.md)
- [API Reference](docs/API.md)
- [Day 1 Completion Report](docs/DAY_1_COMPLETION.md)
- [Third-Party Notices](docs/THIRD_PARTY_NOTICES.md)
