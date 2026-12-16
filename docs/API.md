# Benclub Day 1 API Reference

All responses follow a consistent envelope:

**Success:**
```json
{
  "success": true,
  "data": {},
  "message": "Human-readable status"
}
```

**Error:**
```json
{
  "success": false,
  "message": "Error summary",
  "errors": {
    "field": ["Validation message"]
  }
}
```

All mutating requests (`POST`, `PATCH`, `PUT`, `DELETE`) require the `benclub.csrf` cookie and a matching `X-CSRF-Token` header.

---

## Health

### `GET /api/health`
Returns service and MongoDB connection health.

---

## Authentication

### `GET /api/auth/csrf`
Issues or returns the `benclub.csrf` token cookie and `{ data: { csrfToken } }`.

### `POST /api/auth/register`
Creates a user account, regenerates the session, sets `benclub.sid` (HttpOnly), and rotates CSRF token.
- **Body:** `{ name, email, password, confirmPassword }`
- **Responses:** `201 Created`, `400 Validation failed`, `409 Conflict` (duplicate email)

### `POST /api/auth/login`
Authenticates credentials, regenerates the session, and rotates CSRF token.
- **Body:** `{ email, password }`
- **Responses:** `200 OK`, `400 Validation failed`, `401 Invalid email or password`

### `POST /api/auth/logout` *(Authenticated)*
Destroys the server session and clears `benclub.sid`.
- **Responses:** `200 OK`, `401 Unauthorized`

### `GET /api/auth/me` *(Authenticated)*
Returns the active session user (`{ data: { user, csrfToken } }`).
- **Responses:** `200 OK`, `401 Unauthorized`

---

## Workspaces *(All endpoints require authentication)*

### `POST /api/workspaces`
Creates a workspace and its `owner` membership record atomically (transaction on replica set, compensating rollback on standalone MongoDB).
- **Body:** `{ name, description? }`
- **Responses:** `201 Created` (`{ data: { workspace } }`), `400 Validation failed`

### `GET /api/workspaces`
Lists workspaces where the authenticated user is an `owner` or `editor`, ordered by `updatedAt` descending.
- **Query:** `search` (optional substring match on name or description)
- **Responses:** `200 OK` (`{ data: { workspaces } }`)

### `GET /api/workspaces/:id` *(Owner or Editor)*
Returns detailed workspace metadata, `collaborationRoomId`, caller's `role`, and authorized member roster.
- **Responses:** `200 OK`, `400 Invalid ID`, `403 Forbidden`, `404 Not Found`

### `PATCH /api/workspaces/:id` *(Owner only)*
Updates workspace `name` and/or `description`.
- **Body:** `{ name?, description? }` (at least one required)
- **Responses:** `200 OK`, `400 Validation failed`, `403 Forbidden` (non-members and editors), `404 Not Found`

---

## Real-Time Collaboration (Day 3)

### `WebSocket /collaboration/:roomId` *(Authenticated Owner or Editor)*
Binary Yjs synchronization (`y-protocols/sync`) and server-verified presence (`y-protocols/awareness`) endpoint attached to the main HTTP server.
- **Room parameter:** Workspace's immutable `collaborationRoomId` (`ws_<uuid>`).
- **Authentication:** Reuses the HTTP-only `benclub.sid` session cookie and validates `Origin` against `WEB_ORIGIN`.
- **Authorization:** Requires active `WorkspaceMember` (`owner` or `editor`) for the workspace owning `:roomId`.
- **Rejection responses (prior to upgrade):** `400 Bad Request` (invalid room path), `401 Unauthorized` (missing/expired session), `403 Forbidden` (invalid origin, unknown room, or non-member), `429 Too Many Requests` (connection limit exceeded), `503 Service Unavailable` (MongoDB persistence recovery failed).
- **Opt-in Persistence Status Channel (Day 4):** Authenticated clients may send binary message type `4` (`[4]`) to subscribe to real-time MongoDB durability frames (`{ state: 'idle' | 'saving' | 'saved' | 'error', lastPersistedAt, pendingCount, errorMessage? }`). Standard `y-websocket` clients that do not opt in receive only `y-protocols/sync` (`0`) and `y-protocols/awareness` (`1`) frames.

---

## AI Canvas Assistant (Day 5) *(Authenticated Owner or Editor + CSRF + Rate Limited)*

All AI routes read the authoritative workspace Yjs document on the server (either the active `CollaborationRoom.doc` cloned into a read-only `Y.Doc`, or reconstructed from MongoDB via `MongoRoomPersistence` when the room is inactive). Client-supplied canvas JSON is never trusted.

Common response envelope (`data`):
```json
{
  "operation": "roadmap",
  "workspaceId": "...",
  "canvasRevision": "rev_...",
  "generatedAt": "2026-12-16T...",
  "model": "gemini-2.5-flash",
  "data": {},
  "meta": {
    "contextSource": "active-room",
    "nodeCount": 3,
    "edgeCount": 0,
    "durationMs": 420,
    "attempts": 1
  }
}
```

### `POST /api/ai/workspaces/:id/summarize`
Generates a structured summary (`title`, `overview`, `mainThemes`, `importantIdeas`, `decisions`, `unresolvedQuestions`, `keyRelationships`, `sourceNodeIds`).
- **Body:** `{ prompt? }` (optional focus instruction, max `AI_MAX_PROMPT_LENGTH`)
- **Requires non-empty canvas:** Yes (`400 AI_EMPTY_CANVAS` if empty)

### `POST /api/ai/workspaces/:id/roadmap`
Converts brainstorming notes and diagram objects into phased implementation roadmaps (`title`, `overview`, `phases[].tasks[]`, `assumptions`, plus deterministic `canvasProposal` with positioned nodes and directional dependency edges).
- **Body:** `{ prompt? }`
- **Requires non-empty canvas:** Yes (`400 AI_EMPTY_CANVAS` if empty)

### `POST /api/ai/workspaces/:id/explain-diagram`
Explains diagram components, execution flow, dependencies, architectural relationships, design concerns, and ambiguities referencing verbatim canvas node IDs.
- **Body:** `{ prompt? }`
- **Requires non-empty canvas:** Yes (`400 AI_EMPTY_CANVAS` if empty)

### `POST /api/ai/workspaces/:id/generate-canvas`
Drafts a preview proposal (`proposalId`, `title`, `summary`, `nodes[]`, `edges[]`) using only supported Benclub node types (`sticky`, `text`, `diagram`, `shape`) with deterministic non-overlapping layout.
- **Body:** `{ prompt }` (required, 3..`AI_MAX_PROMPT_LENGTH` chars)
- **Requires non-empty canvas:** No (allowed on empty boards)

### `POST /api/ai/workspaces/:id/extract-tasks`
Extracts prioritized implementation tasks (`tasks[]`, `incompleteIdeas`, `possibleDuplicates`, `unclearRequirements`, plus `canvasProposal`).
- **Body:** `{ prompt? }`
- **Requires non-empty canvas:** Yes (`400 AI_EMPTY_CANVAS` if empty)

### AI Error Codes
- `400 AI_EMPTY_CANVAS`: Analysis operation requested on an empty canvas
- `401` / `403`: Unauthenticated, invalid CSRF, or non-member workspace access
- `413 AI_CONTEXT_TOO_LARGE`: Canvas exceeds `AI_MAX_CANVAS_NODES`, `AI_MAX_CANVAS_EDGES`, or 60,000 text characters
- `429 AI_RATE_LIMITED` / `AI_QUOTA_EXCEEDED`: Per-user AI rate limit or Gemini provider quota reached
- `502 AI_INVALID_OUTPUT` / `AI_PROVIDER_ERROR`: Model output failed JSON, Zod, or semantic safety validation (after 1 bounded retry) or upstream failure
- `503 AI_NOT_CONFIGURED` / `AI_DISABLED`: Server `GEMINI_API_KEY` unset or `AI_ENABLED=false`
- `504 AI_TIMEOUT`: Gemini request exceeded `AI_REQUEST_TIMEOUT_MS`

---

## Members & Invitations (Day 6)

### `GET /api/workspaces/:id/members` *(Owner or Editor)*
Returns workspace members ordered with owners first, then editors by `joinedAt`.

### `DELETE /api/workspaces/:id/members/:memberId` *(Owner removes editor, or Editor leaves self)*
Removes a membership record scoped strictly to `:id`, immediately closing any active collaboration WebSocket for that user in the room.
- **Protections:** Editors cannot remove other members (`403`); the last workspace owner can never be removed (`400`); cross-workspace member IDs return `404`.

### `POST /api/workspaces/:id/invitations` *(Owner only, rate-limited)*
Generates a single-use `editor` invitation with a 32-byte cryptographically random token (`crypto.randomBytes`). Only the SHA-256 `tokenHash` is persisted in MongoDB; the raw token and `${WEB_ORIGIN}/invite/<rawToken>` URL are returned once on creation.
- **Body:** `{ expiresInHours?: number }` (1..720, default `72`)

### `GET /api/workspaces/:id/invitations` *(Owner only)*
Lists recent workspace invitations (`pending`, `accepted`, `revoked`, `expired`) without exposing `tokenHash`.

### `DELETE /api/workspaces/:id/invitations/:invitationId` *(Owner only)*
Revokes a pending invitation scoped to `:id`.

### `GET /api/invitations/:token` *(Public, rate-limited)*
Minimal safe token lookup returning `{ valid, status, role?, workspaceName?, inviterName?, expiresAt? }`. Never exposes `tokenHash`, internal `workspaceId`, or member details.

### `POST /api/invitations/:token/accept` *(Authenticated + CSRF, rate-limited)*
Atomically claims a pending, unexpired single-use invitation and adds the authenticated user as a workspace `editor`. Safe against concurrent acceptance races (atomic `findOneAndUpdate` + transaction when replica set is available, compensating rollback on standalone MongoDB).

---

## Comments & Replies (Day 6) *(Owner or Editor)*

### `POST /api/workspaces/:id/comments`
Creates a workspace-level comment (`objectId: null`) or object-attached comment (`objectId` validated against the authoritative Yjs canvas), or a 1-level reply (`parentCommentId`).
- **Body:** `{ content (1..2000), objectId?, parentCommentId? }`
- **Validation:** Rejects non-existent `objectId` (`400`) and replies deeper than 1 level (`400`).

### `GET /api/workspaces/:id/comments`
Lists threaded comments (`?scope=all|workspace|object&objectId=...`). Flags comments attached to deleted canvas nodes with `objectDeleted: true` and preserves soft-deleted parent threads that still have active replies (`isDeleted: true`).

### `PATCH /api/comments/:commentId` *(Author only + CSRF)*
Updates the caller's own active comment content.

### `DELETE /api/comments/:commentId` *(Author or Workspace Owner moderation + CSRF)*
Soft-deletes a comment, preserving thread structure when active replies exist.

---

## Version History & Collaborative Snapshots (Day 6)

### `POST /api/workspaces/:id/snapshots` *(Owner or Editor, rate-limited)*
Captures a named binary Yjs snapshot (`WorkspaceSnapshot`) from the live active room or MongoDB persisted document without mutating it. Enforces `DEFAULT_MAX_SNAPSHOT_BYTES` (`10 MiB`).
- **Body:** `{ name (1..120) }`

### `GET /api/workspaces/:id/snapshots` *(Owner or Editor)*
Lists bounded snapshots (`?limit=1..100`, default `50`) plus `currentRevision`. Binary `snapshotState` is never included in API responses.

### `GET /api/workspaces/:id/snapshots/:snapshotId` *(Owner or Editor)*
Returns snapshot metadata and a decoded human-readable preview (`nodes[]` summaries + `edgeCount`).

### `POST /api/workspaces/:id/snapshots/:snapshotId/restore` *(Owner only + CSRF)*
Performs CRDT-safe collaborative restoration serialized per room:
- Verifies optional `expectedRevision` (`409 SNAPSHOT_STALE_REVISION` if concurrent edits occurred).
- Saves an automatic safety backup snapshot before mutating the canvas.
- Generates forward Yjs diff mutations inside a single transaction on the live room `Y.Doc` (broadcasting to all connected WebSocket clients) and flushes to MongoDB before returning `200 OK`.
  5. For active rooms, `CollaborationRoom.handleDocUpdate` immediately broadcasts the binary Yjs update to all connected clients and persists it through `MongoRoomPersistence`; for inactive rooms, the generated update is persisted directly and flushed to MongoDB before returning `200 OK`.
- Never deletes historical snapshots and never modifies comments or workspace members.

---

## Operational Health & Readiness (Day 7)

All API responses include an `X-Request-Id` correlation header.

### `GET /api/health`
Liveness check returning `{ status: 'ok', timestamp, uptimeSeconds, environment, database }`. Never leaks connection strings or secrets.

### `GET /api/ready`
Readiness check verifying MongoDB connectivity and exposing safe collaboration/persistence telemetry `{ status: 'ready' | 'not_ready', timestamp, database, collaboration: { activeRooms, activeConnections }, persistence: { trackedRooms, pendingWrites, bufferedUpdates, errorRooms } }`. Returns `200` when MongoDB is connected and `503` otherwise.
