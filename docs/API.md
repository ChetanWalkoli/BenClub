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
