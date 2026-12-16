# Benclub Collaboration Architecture

Day 4 completes both offline-first browser persistence (`y-indexeddb`) and durable server-side MongoDB binary Yjs persistence (`CanvasDocument` compacted snapshots + `CanvasDocumentUpdate` append-only update log) on top of the Day 3 collaboration engine.

## 1. Separation of Concerns

| Concern | Source of Truth | Transport |
|---|---|---|
| Users, sessions, workspaces, membership roles, future invitations/comments/snapshots | MongoDB via Express REST API | HTTPS REST (`/api/*`) |
| Shared canvas nodes, edges, and board metadata | Yjs CRDT (`Y.Doc`) persisted locally in IndexedDB (`benclub:doc:<roomId>`) and durably in MongoDB (`CanvasDocument` + `CanvasDocumentUpdate` binary buffers) | Authenticated WebSocket (`/collaboration/:roomId`) + `y-indexeddb` |
| Ephemeral cursors, selections, online collaborator list | Yjs Awareness API (server-sanitized collaborator identity) | Ephemeral WebSocket frames (never persisted) |
| Local UI state (active tool, own selection, editing node ID, zoom) | Zustand `useCanvasUiStore` | Client-only transient state |

## 2. Workspace-to-Document Identity Convention

Every `Workspace` carries an immutable unique `collaborationRoomId`:

```text
ws_<uuid-v4>
```

- **WebSocket room path (implemented Day 3):** `/collaboration/<collaborationRoomId>` (Vite dev proxy forwards `/collaboration` with `ws: true` so `benclub.sid` cookies stay same-origin).
- **IndexedDB local database key (implemented Day 4):** `benclub:doc:<collaborationRoomId>`.

## 3. Shared `Y.Doc` Structure (Implemented Day 3)

```text
Y.Doc
  ├── nodes    (Y.Map<nodeId, Y.Map>)
  │     ├── id, type, x, y, width, height, createdAt, updatedAt, createdBy
  │     ├── sticky: content (Y.Text), tone
  │     ├── text: content (Y.Text)
  │     ├── diagram: title (Y.Text), description (Y.Text), tag
  │     └── shape: shapeKind, label (Y.Text)
  ├── edges    (Y.Map<edgeId, Y.Map>)
  │     └── id, source, target, sourceHandle, targetHandle, type, label (Y.Text), dashed
  └── metadata (Y.Map)
        └── roomId, updatedAt, importedDraftKey
```

Independent scalar coordinates (`x`, `y`, `width`, `height`, `tone`) plus `Y.Text` fields edited via minimal character-level prefix/suffix diffing (`applyMinimalTextDiff`) allow concurrent property and text edits to converge without overwriting teammates.

## 4. `YjsCanvasAdapter`, Transaction Origins & `Y.UndoManager`

- `YjsCanvasAdapter` (`apps/web/src/features/collaboration/adapters/YjsCanvasAdapter.ts`) implements the Day 2 `CanvasStateAdapter` contract directly so React Flow nodes, toolbars, and shortcuts required zero rewrites.
- **Transaction origins:** All local user mutations run inside `doc.transact(..., LOCAL_CANVAS_ORIGIN)`. Incoming remote updates carry the `WebsocketProvider` origin. Day 2 draft migrations use `MIGRATION_CANVAS_ORIGIN`.
- **Undo/Redo:** `Y.UndoManager([nodesMap, edgesMap], { trackedOrigins: new Set([LOCAL_CANVAS_ORIGIN]), captureTimeout: 400 })` tracks only the local user's edits and never undoes another collaborator's changes. Continuous drag/resize gestures call `checkpoint()` (`stopCapturing()`) at drag start and drag stop.

## 5. Authenticated WebSocket Server & Anti-Spoofing Awareness

Integrated into the existing Express HTTP server (`apps/api/src/modules/collaboration/`):

1. `collaboration.server.ts` intercepts HTTP `upgrade` requests on `/collaboration/:roomId` using `ws` (`noServer: true`, 2 MiB max payload, per-user and per-room connection limits).
2. `collaboration.auth.ts` validates `Origin` against `WEB_ORIGIN`, validates the room ID format, executes the shared Express `sessionMiddleware` to validate `benclub.sid`, loads the `User`, resolves `Workspace` by `collaborationRoomId`, and verifies `WorkspaceMember` role (`owner` or `editor`). Unauthorized requests are rejected cleanly (`400`/`401`/`403`) before socket upgrade.
3. `awareness-sanitizer.ts` decodes every incoming `y-protocols/awareness` update, prevents `clientID` hijacking across sockets, sanitizes `cursor` and `selectedNodeIds`, and **forcibly overwrites `user` with the socket's MongoDB-authenticated `{ id, name, role, color }`** so clients cannot impersonate other collaborators.
4. `collaboration.room.ts` manages `y-protocols/sync` and `y-protocols/awareness` with 30s ping/pong heartbeats and immediate awareness removal on socket close.

## 6. Dual Persistence Architecture (Implemented Day 4)

### Layer A — Browser Persistence (`y-indexeddb`)
- `YjsCollaborationProvider` initializes `new IndexeddbPersistence('benclub:doc:' + roomId, doc)` and awaits `whenSynced` (with a bounded fallback timeout and graceful error degradation) **before** connecting `WebsocketProvider`, ensuring locally persisted edits restore prior to network sync.
- Browser `online` / `offline` listeners transition status accurately between `Offline · Local` and `Reconnecting` / `Synced`.
- **Offline limitation:** IndexedDB persists workspace Yjs documents across refreshes and disconnects, but a cold-start launch with zero network connectivity still requires the frontend application bundle to be cached (e.g., via a future PWA service worker).

### Layer B — Durable MongoDB Persistence (`MongoRoomPersistence`)
- **Models (`apps/api/src/models/`):**
  - `CanvasDocument`: stores compacted `snapshotState` (`Buffer`), `stateVector` (`Buffer`), `snapshotVersion`, `workspaceId` (unique), `roomId` (unique), and `lastPersistedAt`.
  - `CanvasDocumentUpdate`: append-only binary update log storing `workspaceId`, `roomId`, SHA-256 `updateId` (unique per `roomId` for idempotency), `updateData` (`Buffer`), and `createdAt`.
- **Deduplicated Room Initialization:** `CollaborationRoom.ensureLoaded()` shares a single restoration promise across concurrent joiners, applies the latest snapshot plus ordered incremental updates using `PERSISTENCE_LOAD_ORIGIN`, and attaches `doc.on('update')` observers only after restoration completes. If MongoDB recovery fails, the room is destroyed and the WebSocket upgrade is rejected with `503 Service Unavailable` so an empty room can never overwrite stored data.
- **Serialized Queue & Retry (`RoomPersistenceQueue`):** Writes and compactions are serialized per room (independent rooms do not block each other), coalesce buffered updates via `Y.mergeUpdates` if queue depth exceeds `200`, and retry transient database errors with exponential backoff (default 3 retries).
- **Safe Snapshot Compaction (`document-compactor.ts`):** Captures the exact `_id`s of fetched updates (`coveredIds`), reconstructs a fresh `Y.Doc`, persists the replacement snapshot to `CanvasDocument` **first**, and only after durability is confirmed deletes `{ roomId, _id: { $in: coveredIds } }`. Concurrent updates arriving during compaction are preserved; compaction failure leaves all update logs intact.
- **Honest Durability Confirmation:** Clients opt into message type `4` (`MESSAGE_PERSISTENCE`) over the existing WebSocket so the server pushes real `saving` / `saved` / `error` transitions directly from `MongoRoomPersistence`. The UI never displays `Saved to server` based solely on `provider.synced`.
- **Single-Writer MVP Limitation:** Per-room in-process serialization assumes a single Node.js collaboration backend writer in the 7-day MVP. Horizontal multi-instance deployment requires distributed room ownership / locking (e.g., Redis pub-sub or sticky room routing + optimistic version guards).

### Day 5 AI Integration (Implemented)
- `CollaborationServerHandle.getActiveRoomDoc(roomId)` exposes loaded active room `Y.Doc`s for read-only cloning (`Y.encodeStateAsUpdate` into an isolated temporary `Y.Doc` that is immediately destroyed after extraction).
- Inactive workspaces are reconstructed into a temporary `Y.Doc` via `MongoRoomPersistence.loadDocument(roomId, tempDoc)` without creating an active collaboration room or mutating stored updates.
- Both backend (`computeCanvasRevisionFingerprint`) and frontend (`computeCanvasRevision`) compute an identical deterministic dual-FNV-1a revision fingerprint over canonical sorted nodes and edges so the AI Assistant detects concurrent edits made while a response was generating and blocks silent stale application.
- User-approved AI proposals are applied via `CanvasStateAdapter.applyBatch({ nodes, edges })` inside a single `YjsCanvasAdapter` transaction (`LOCAL_CANVAS_ORIGIN`) bracketed by `undoManager.stopCapturing()`, ensuring one `Ctrl+Z` reverses the entire AI insertion while broadcasting to all collaborators via WebSocket and persisting durably to IndexedDB and MongoDB.

### Day 6 Manual Version History & CRDT-Safe Restoration (Implemented)
- **Why naive `Y.applyUpdate(oldSnapshot)` is NOT used:** In Yjs, applying an older binary update merges historical logical clocks with newer edits rather than rolling them back.
- **Forward Diff-Based Restoration (`apps/api/src/modules/snapshots/snapshot-restorer.ts`):**
  1. Serialized per `roomId` via `SnapshotService.runSerializedRestore()` so concurrent restores cannot race.
  2. Verifies optional `expectedRevision` against the live/persisted document revision (`409 SNAPSHOT_STALE_REVISION` on concurrent edits).
  3. Persists an automatic `Safety backup` snapshot (`isAutoSafety: true`) before mutating any state.
  4. Decodes the target binary `WorkspaceSnapshot.snapshotState` into a temporary `Y.Doc`, computes the exact diff against the authoritative `Y.Doc`, and applies deletions (removing post-snapshot nodes/edges), restorations (re-creating missing nodes/edges), and in-place scalar/`Y.Text` updates inside ONE coordinated `liveDoc.transact(..., SNAPSHOT_RESTORE_ORIGIN)` transaction.
  5. For active rooms, `CollaborationRoom.handleDocUpdate` immediately broadcasts the binary Yjs update to all connected clients and persists it through `MongoRoomPersistence`; for inactive rooms, the generated update is persisted directly and flushed to MongoDB before returning `200 OK`.
- **Undo/Redo Boundary:** Because restoration is a server-originated transaction (`SNAPSHOT_RESTORE_ORIGIN`, not `LOCAL_CANVAS_ORIGIN`), clients' local `Y.UndoManager` stacks are preserved without corrupting collaborators' edits, and the automatically saved **Safety backup** snapshot provides deterministic one-click rollback.
- **Live Member Revocation:** Removing a workspace member triggers `CollaborationServerHandle.disconnectUserFromRoom(roomId, userId)` to close active collaboration sockets immediately.

### Day 7 Production Readiness & Stress Verification
- **1,000-Object Stress Validation:** Real headless Chrome + MongoDB Atlas benchmarks verified interactive operation up to 1,000 canvas objects (local create latency `15.6–32.2 ms`, selection `0.8–1.5 ms`, viewport zoom roundtrip `49.3–64.8 ms`, JS heap `86.8 MB`, remote propagation `107 ms`), while API stress tests verified saving, compacting, and recovering 1,000 persisted nodes across graceful server shutdown.
- **Single-Instance Production Constraint:** `render.yaml` sets `numInstances: 1` and `.env.production.example` sets `WEB_CONCURRENCY=1` so the in-memory `CollaborationRoom` registry and serialized `RoomPersistenceQueue` never split-brain across multiple writers. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).
