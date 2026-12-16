# Benclub Architecture

## 1. Repository Layout

Benclub is organized as a TypeScript npm-workspaces monorepo with clear boundaries between the web client, API server, and documentation.

```text
BenClub/
  .agents/skills/unslop/    # Project-local Unslop design skill (CC BY 4.0)
  apps/
    api/                    # Express + TypeScript + Mongoose API server
      src/
        config/             # Zod env validation and MongoDB connection
        middleware/         # Auth, RBAC authorization, CSRF, Zod validation, rate-limit, error handler
        models/             # User, Workspace, WorkspaceMember, CanvasDocument, CanvasDocumentUpdate, Comment, Invitation, WorkspaceSnapshot
        modules/
          ai/               # Gemini client, CanvasContextService, 5 structured operations, Zod/semantic validation
          auth/             # Controller, service, routes, validation
          collaboration/    # Authenticated Yjs WebSocket server, rooms, awareness sanitizer, MongoDB persistence
          comments/         # Threaded workspace/object comments, soft deletion, orphan detection
          invitations/      # Hashed single-use editor invitation links, lookup, atomic acceptance
          snapshots/        # Manual binary Yjs snapshots, preview, serialized diff-based CRDT restore
          workspaces/       # Workspace CRUD and member listing/removal
        types/              # Express request/session type augmentations
        utils/              # AppError hierarchy, response helpers, safe logger
        app.ts              # Express app factory
        server.ts           # HTTP bootstrap and graceful shutdown
      tests/                # Vitest + Supertest integration tests against MongoDB
    web/                    # React + TypeScript + Vite + SCSS Modules SPA
      src/
        app/                # App shell and React Router v7 routes
        components/ui/      # Reusable accessible UI primitives
        features/
          ai/               # Native Canvas Assistant panel, previews, stale-context & approval controls
          auth/             # Login, Register pages, validation, service
          canvas/           # Interactive @xyflow/react canvas engine, custom nodes, state adapter, revision hash
          collaboration/    # YjsCanvasAdapter, YjsCollaborationProvider, awareness, presence UI
          comments/         # CommentPanel, CommentThread, CommentItem, CommentComposer, ReplyComposer
          dashboard/        # Authenticated Dashboard page
          invitations/      # InviteDialog (Members & Sharing), InvitationList, InviteLink, InvitationAcceptPage
          snapshots/        # VersionHistoryPanel, snapshot preview, RestoreConfirmDialog
          workspaces/       # Workspace page, list item, create/edit dialogs, service
        layouts/            # AuthLayout and DashboardLayout
        lib/                # Fetch API client with automatic CSRF handling & formatters
        stores/             # Zustand auth and theme stores
        styles/             # SCSS tokens, light/dark themes, mixins, reset, globals
        types/              # Shared API contract types
  docs/                     # Architecture, design system, security, API, and milestone docs
  AGENTS.md                 # Permanent agent instructions (including mandatory Unslop workflow)
```

## 2. Frontend Architecture (`apps/web`)

- **Framework:** React 19, TypeScript, Vite 6, React Router 7, `@xyflow/react` 13, `yjs` 13, `y-websocket` 3, `y-indexeddb` 9.
- **Styling:** SCSS Modules (`sass-embedded`) with semantic CSS custom properties for light and dark themes. No Tailwind CSS or overlapping CSS frameworks.
- **State:** Zustand stores for session identity (`useAuthStore`), theme preference (`useThemeStore`), and transient canvas UI state (`useCanvasUiStore`). Shared canvas document state (nodes and edges) is backed by `YjsCanvasAdapter` (`Y.Doc` + `WebsocketProvider`) implementing `CanvasStateAdapter`.
- **Validation:** Zod schemas mirror backend validation rules for immediate client-side feedback.
- **Dev Proxy:** Vite proxies `/api/*` and `/collaboration/*` (`ws: true`) to `http://localhost:4000`, keeping authentication, CSRF, and WebSocket session cookies strictly same-origin during local development.

## 3. Backend Architecture (`apps/api`)

- **Framework:** Node.js, Express 4, TypeScript (`NodeNext` ESM).
- **Layering:** Routes → Middleware (`rateLimit`, `csrfProtection`, `authenticate`, `requireWorkspaceRole`, `validate`) → Controllers → Services → Mongoose Models.
- **Database:** MongoDB via Mongoose 8 with strict indexes:
  - `users`: unique index on normalized `email`
  - `workspaces`: indexes on `ownerId`, `updatedAt`, and unique `collaborationRoomId`
  - `workspacemembers`: unique compound index on `{ workspaceId: 1, userId: 1 }` and index on `{ userId: 1, joinedAt: -1 }`
  - `canvasdocuments`: unique indexes on `workspaceId` and `roomId` storing binary compacted Yjs snapshots (`Buffer`)
  - `canvasdocumentupdates`: unique compound index `{ roomId: 1, updateId: 1 }` (SHA-256 idempotency) and `{ roomId: 1, _id: 1 }` for ordered recovery and compaction
- **Consistency:** Workspace + owner membership creation attempts a MongoDB transaction when running on a replica set and safely falls back to sequential creation with compensating workspace rollback on standalone local MongoDB instances.
- **Sessions:** `express-session` backed by `connect-mongo` (`sessions` collection in MongoDB) using an HTTP-only `benclub.sid` cookie.
- **AI Orchestration (Day 5):** `apps/api/src/modules/ai/` integrates `@google/genai` (`ai.interactions.create()` with `store: false` and structured JSON schema output). `CanvasContextService` reads active collaboration rooms read-only via `CollaborationServerHandle.getActiveRoomDoc()` or reconstructs inactive rooms through `MongoRoomPersistence` into a temporary `Y.Doc`. Generated canvas/roadmap/task proposals are validated via Zod + semantic checks and returned for explicit user preview and atomic `YjsCanvasAdapter.applyBatch()` insertion on the client.
- **Observability & Production Readiness (Day 7):**
  - `GET /api/health`: Process liveness probe returning `status`, `environment`, `uptimeSeconds`, and database health status (`200 OK`).
  - `GET /api/ready`: Readiness probe reporting live database state, active collaboration room/client counts, and `MongoRoomPersistence` queue/error summary (`200 OK` when ready, `503 Service Unavailable` when disconnected).
  - `requestCorrelation` middleware assigns `X-Request-Id` to every response and logs safe completion timings with `/api/invitations/:token` paths redacted to `[REDACTED]`.
  - Production deployment manifests in `render.yaml` (`numInstances: 1` persistent WebSocket + REST backend), `apps/web/vercel.json` (static SPA + security headers), and `.env.production.example`. See [PRODUCTION_DEPLOYMENT.md](PRODUCTION_DEPLOYMENT.md).
