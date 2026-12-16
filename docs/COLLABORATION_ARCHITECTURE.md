# Benclub Collaboration Architecture

Day 3 implements real-time CRDT synchronization over authenticated WebSockets using Yjs, while keeping Day 4 offline refresh persistence (`y-indexeddb`) and MongoDB binary CRDT persistence cleanly decoupled behind explicit hooks.

## 1. Separation of Concerns

| Concern | Source of Truth | Transport |
|---|---|---|
| Users, sessions, workspaces, membership roles, future invitations/comments/snapshots | MongoDB via Express REST API | HTTPS REST (`/api/*`) |
| Shared canvas nodes, edges, and board metadata | Yjs CRDT (`Y.Doc`) — in-memory active rooms on Day 3; durable MongoDB binary store + `y-indexeddb` on Day 4 | Authenticated WebSocket (`/collaboration/:roomId`) |
| Ephemeral cursors, selections, online collaborator list | Yjs Awareness API (server-sanitized collaborator identity) | Ephemeral WebSocket frames (never persisted) |
| Local UI state (active tool, own selection, editing node ID, zoom) | Zustand `useCanvasUiStore` | Client-only transient state |

## 2. Workspace-to-Document Identity Convention

Every `Workspace` carries an immutable unique `collaborationRoomId`:

```text
ws_<uuid-v4>
```

- **WebSocket room path (implemented Day 3):** `/collaboration/<collaborationRoomId>` (Vite dev proxy forwards `/collaboration` with `ws: true` so `benclub.sid` cookies stay same-origin).
- **IndexedDB local database key (planned Day 4):** `benclub:doc:<collaborationRoomId>`.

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

## 6. Temporary Day 3 Persistence Boundary & Day 4 Integration Hook

- **Day 3 boundary:** Active rooms live in server memory (with a 5-minute empty-room grace period). Reconnection while the browser tab stays open converges all in-memory edits, but browser refresh offline persistence (`y-indexeddb`) and server-restart durability (MongoDB binary updates) are **not yet implemented** and ship on Day 4.
- **Day 2 local draft migration:** Once `WebsocketProvider` reaches `synced === true`, `YjsCollaborationProvider` checks for a legacy `benclub:day2-draft:<roomId>` snapshot. If the shared room is empty, it shows an explicit `DraftMigrationBanner` (`Import to board` / dismiss) backed by `importSnapshotIfEmpty()`, which is idempotent and never overwrites existing collaborative content.
- **Day 4 persistence hook:** `CollaborationRoom` and `attachCollaborationServer` already accept a `RoomPersistenceHook` (`loadDocument`, `onDocumentUpdate`, `unloadDocument`) for Day 4 MongoDB binary update storage + compaction, and `YjsCanvasAdapter` exposes `encodeStateAsUpdate()`.
