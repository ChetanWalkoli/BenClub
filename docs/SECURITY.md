# Benclub Security Architecture

## 1. Authentication & Session Strategy

- **Password Storage:** Passwords are hashed using `bcryptjs` with cost factor `12`. Plaintext passwords are never logged or stored. `User.passwordHash` is marked `select: false` in Mongoose and stripped by `toSafeUser()` before any API serialization.
- **Email Normalization:** Emails are trimmed and lowercased prior to uniqueness checks and persistence.
- **Account Enumeration Resistance:** `POST /api/auth/login` compares against a dummy bcrypt hash when an account does not exist and returns the identical generic message (`Invalid email or password`) for both unknown emails and wrong passwords.
- **Session Storage:** `express-session` with `connect-mongo` persists sessions server-side in MongoDB (`sessions` collection, 7-day rolling TTL).
- **Cookie Flags:** `benclub.sid` is issued with `HttpOnly: true`, `SameSite: Lax`, `Path: /`, and `Secure: true` in production (configurable via `COOKIE_SECURE`). No tokens are stored in `localStorage` or `sessionStorage`.
- **Session Fixation Protection:** `req.session.regenerate()` is executed on both registration and login before assigning `req.session.userId`. `POST /api/auth/logout` destroys the server session and clears `benclub.sid`.

## 2. CSRF Protection

- All state-changing requests (`POST`, `PATCH`, `PUT`, `DELETE`) pass through `csrfProtection` middleware (`apps/api/src/middleware/csrf.ts`).
- **Mechanism:** Double-submit cookie (`benclub.csrf`, 32-byte cryptographically random hex token) verified against the `X-CSRF-Token` request header using `crypto.timingSafeEqual`, combined with `Origin` / `Referer` validation against `WEB_ORIGIN`.
- CSRF tokens are rotated on register, login, and logout.

## 3. Server-Side Authorization

- Every `/api/workspaces/*` route requires `authenticate` (valid active MongoDB session resolving to an existing user).
- Every `/api/workspaces/:id` route passes through `requireWorkspaceRole(allowedRoles)` which validates ObjectId format, checks workspace existence, verifies a `WorkspaceMember` record exists for `(workspaceId, currentUser.id)`, and enforces role permissions:
  - `GET /api/workspaces/:id`: `['owner', 'editor']`
  - `PATCH /api/workspaces/:id`: `['owner']` only (editors receive `403 Forbidden`)
- Workspace listing (`GET /api/workspaces`) strictly scopes results to IDs present in `WorkspaceMember` for the authenticated user.

## 4. Transport, Headers, Validation & Rate Limiting

- **Headers:** `helmet()` sets protective HTTP headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, etc.).
- **CORS:** Explicit single-origin policy (`origin: env.WEB_ORIGIN`, `credentials: true`).
- **Rate Limiting:** `express-rate-limit` restricts `/api/auth/register` and `/api/auth/login` to 25 requests per 15-minute window per IP.
- **Validation:** All request bodies and query parameters are validated with Zod before reaching controllers.
- **Error Handling:** Centralized error handler maps `AppError`, malformed JSON, invalid ObjectIds, and duplicate keys to clean JSON responses without leaking stack traces or internal schema details.
- **Environment Fail-Fast:** `apps/api/src/config/env.ts` validates required secrets at startup and refuses to boot in `production` if `MONGODB_URI`, `SESSION_SECRET` (>= 32 chars), or `WEB_ORIGIN` are missing.

## 5. WebSocket Collaboration Security (Day 3)

- **Upgrade Authentication & Authorization:** Every `/collaboration/:roomId` HTTP upgrade runs the shared Express `sessionMiddleware` (`benclub.sid` HttpOnly cookie — never query-string tokens), verifies the `Origin` header against `WEB_ORIGIN`, resolves `Workspace` by `collaborationRoomId`, and requires an authoritative `WorkspaceMember` record (`owner` or `editor`). Invalid origins, missing/expired sessions, malformed room IDs, or non-members are rejected prior to socket upgrade (`400`/`401`/`403`) without disclosing private room existence.
- **Awareness Identity Integrity:** `apps/api/src/modules/collaboration/awareness-sanitizer.ts` validates every incoming `y-protocols/awareness` binary frame, blocks cross-socket `clientID` spoofing, sanitizes cursor coordinates and selection arrays, and forcibly overwrites the `user` object with the socket's MongoDB-authenticated collaborator identity.
- **Resource & Abuse Controls:** WebSocket frames are capped at `2 MiB` (`maxPayload`), concurrent connections are bounded per user (`20`) and per room (`50`), 30-second ping/pong heartbeats terminate stale sockets, and connection failure logs omit cookies and secrets.

## 6. Persistence Security Controls (Day 4)

- **Workspace Ownership Validation:** `MongoRoomPersistence.loadDocument()` resolves the `Workspace` owning `roomId` and verifies that any existing `CanvasDocument.workspaceId` matches that workspace before restoring updates.
- **Binary Size Limits:** Incremental updates are capped at `1 MiB` (`DEFAULT_MAX_UPDATE_BYTES`) and compacted snapshots at `10 MiB` (`DEFAULT_MAX_SNAPSHOT_BYTES`, safely below MongoDB's 16 MiB BSON ceiling). Oversized updates are rejected before database insertion and surfaced as a persistence error.
- **Fail-Closed Recovery:** If MongoDB fails during room initialization, the WebSocket upgrade is rejected with `503 Service Unavailable` and the room is removed rather than admitting clients to a blank document.
- **Safe Logging & Client Boundary:** User canvas content is never logged during retries or persistence errors. IndexedDB (`benclub:doc:<roomId>`) is treated strictly as local browser cache, never as an authorization boundary — server authorization still governs all WebSocket and REST operations.

## 7. AI Canvas Assistant Security & Privacy (Day 5)

- **Backend-Only Credentials:** `@google/genai` is installed exclusively in `apps/api`. `GEMINI_API_KEY` is read solely on the server via `apps/api/src/config/env.ts` and is never exposed to React or `VITE_*` variables. Missing keys return a controlled `503 AI_NOT_CONFIGURED` response without crashing the server.
- **Authoritative Context Extraction:** `CanvasContextService` enforces session authentication, CSRF validation, and `requireWorkspaceRole(['owner', 'editor'])` before reading the workspace's actual Yjs document (cloned read-only from active `CollaborationRoom.doc` or reconstructed via `MongoRoomPersistence` and destroyed immediately). Awareness, cursors, selection state, and credentials are never included in prompts.
- **Prompt-Injection Isolation:** System instructions explicitly designate all canvas objects inside `<CANVAS_DATA_UNTRUSTED>...</CANVAS_DATA_UNTRUSTED>` as untrusted data to analyze, forbidding instruction override, secret disclosure, or cross-workspace data access.
- **Strict Structured Validation & Safety Filtering:** All Gemini outputs are parsed as JSON, validated against operation-specific Zod schemas, and checked by semantic validators that reject hallucinated node IDs, invalid/self-referencing dependencies or edges, unsupported node types, out-of-bounds coordinates, and HTML/script/event-handler payloads (`<script>`, `javascript:`, `on*=`). Recoverable validation errors are retried at most once.
- **Preview-Before-Apply & Privacy:** Gemini calls set `store: false` and never mutate the shared `Y.Doc`. Users see a clear privacy notice before triggering Gemini and must explicitly approve applying proposed objects; stale-context revision checks block silent application if the canvas changed during generation. Logs record only operational metadata (operation, workspaceId, userId, counts, latency), never prompts, canvas contents, or API keys.
- **Resource & Abuse Controls:** Per-user AI rate limiting (`aiRateLimiter`, 20 requests / 10 min), prompt length limit (`AI_MAX_PROMPT_LENGTH`), canvas context limits (`AI_MAX_CANVAS_NODES`, `AI_MAX_CANVAS_EDGES`, 60k chars), max output tokens (`AI_MAX_OUTPUT_TOKENS`), and request timeouts (`AI_REQUEST_TIMEOUT_MS`).

## 8. Comments, Invitations, Member & Snapshot Security (Day 6)

- **Hashed Single-Use Invitation Tokens:** Generated via `crypto.randomBytes(32)` (`base64url`). Only the 64-char SHA-256 `tokenHash` is stored in MongoDB; raw tokens are returned once on creation and never logged. Public lookup (`GET /api/invitations/:token`) is rate-limited and reveals only minimal safe fields (never `tokenHash`, `workspaceId`, or member emails).
- **Race-Safe Acceptance & Role Boundaries:** Invitations always grant `editor` (never `owner`) and are owner-only to generate or revoke. Atomic conditional `findOneAndUpdate({ status: 'pending', expiresAt: { $gt: now } })` guarantees at most one concurrent caller can claim a single-use token, and existing members are rejected with `409` without consuming the link.
- **Membership Integrity & Live Revocation:** Editors cannot remove other members (`403`), the last workspace owner can never be removed (`400`), cross-workspace removals return `404`, and removing a member immediately terminates their active WebSocket collaboration sockets for that room (`disconnectUserFromRoom`).
- **Authoritative Comment Validation:** Object-attached comments validate `objectId` against the server's authoritative Yjs canvas document. Editing is strictly author-only; deletion permits author or workspace owner moderation; soft-deletion preserves reply threads.
- **Snapshot & Restoration Protection:** Snapshot creation is rate-limited and capped at `10 MiB`; binary `snapshotState` is never returned in REST JSON; destructive restoration is restricted to workspace `owner`s, strictly scoped to `workspaceId`, serialized per collaboration room, guarded by `expectedRevision` (`409 SNAPSHOT_STALE_REVISION`), and preceded by an automatic safety backup snapshot.

## 9. Production Hardening, Headers & Readiness Security (Day 7)

- **Invitation Token Referrer & Log Protection:** `apps/web/index.html`, API `helmet` middleware, and `apps/web/vercel.json` enforce `Referrer-Policy: no-referrer` so single-use `/invite/<token>` URLs cannot leak via third-party `Referer` headers. HTTP correlation logging (`apps/api/src/middleware/request-id.ts`) automatically masks `/api/invitations/<token>` paths to `/api/invitations/[REDACTED]`.
- **Content Security Policy & Transport Headers:** Express `helmet` applies a CSP with `defaultSrc: ['self']`, explicit `connectSrc` (`'self'`, `ws:`, `wss:`, `WEB_ORIGIN`), `objectSrc: ['none']`, and `frameAncestors: ['none']` (alongside `X-Content-Type-Options: nosniff` and `X-Frame-Options: DENY`).
- **Reverse-Proxy & Cookie Configuration:** `apps/api/src/config/env.ts` rejects `localhost`/`127.0.0.1` in `WEB_ORIGIN` when `NODE_ENV=production`, rejects `COOKIE_SAMESITE=none` paired with `COOKIE_SECURE=false`, wires `TRUST_PROXY` into Express `trust proxy`, and propagates `COOKIE_SAMESITE` (`lax | strict | none`) to both `benclub.sid` sessions and `benclub.csrf` cookies.
- **Atlas Pool & TLS Safety:** `apps/api/src/config/database.ts` configures bounded connection pool limits (`MONGODB_MAX_POOL_SIZE`, default `20`), `serverSelectionTimeoutMS`, and `socketTimeoutMS`, while Atlas `mongodb+srv://` enforces TLS by default.
- **Safe Readiness Telemetry:** `/api/health` and `/api/ready` expose only non-sensitive operational booleans and aggregate counts (`activeRooms`, `activeConnections`, `pendingWrites`, `errorRooms`) without URI strings, user IDs, or canvas content.
