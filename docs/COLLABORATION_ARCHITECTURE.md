# Benclub Collaboration Architecture (Day 2–4 Readiness)

Day 1 establishes the workspace identity, server-side membership authorization, and UI shell without prematurely installing Yjs or WebSocket dependencies. This document defines the contract for Days 2–4.

## 1. Separation of Concerns

| Concern | Source of Truth | Transport |
|---|---|---|
| Users, sessions, workspaces, membership roles, invitations, comments, snapshot metadata | MongoDB via Express REST API | HTTPS REST (`/api/*`) |
| Shared canvas nodes, edges, and board metadata | Yjs CRDT (`Y.Doc`) persisted as binary updates in MongoDB (`CanvasDocument`) | WebSocket (`/collaboration/:workspaceId`) + local `y-indexeddb` |
| Ephemeral cursors, selections, online collaborator list | Yjs Awareness API | Ephemeral WebSocket frames (never persisted) |

## 2. Workspace-to-Document Identity Convention

Every `Workspace` record created on Day 1 receives an immutable, unique `collaborationRoomId`:

```text
ws_<uuid-v4>
```

- **IndexedDB local database key (Day 4):** `benclub:doc:<collaborationRoomId>`
- **WebSocket room path (Day 3):** `/collaboration/<workspaceId>` (server resolves `workspaceId` → verifies `WorkspaceMember` → binds to `collaborationRoomId`)
- Using a dedicated `collaborationRoomId` decouples room storage from workspace renames and makes future room compaction or archival clean.

## 3. Planned Shared `Y.Doc` Structure

```text
Y.Doc
  ├── nodes    (Y.Map<nodeId, Y.Map>)
  ├── edges    (Y.Map<edgeId, Y.Map>)
  └── metadata (Y.Map)
```

### Node Entry (`nodes.get(nodeId)`)
- `id`: string (unique node identifier)
- `type`: `'sticky' | 'text' | 'diagram' | 'shape'`
- `position`: `{ x: number, y: number }`
- `dimensions`: `{ width: number, height: number }`
- `content`: string (or `Y.Text` if collaborative inline text editing is expanded)
- `style`: `{ tone?: string, border?: string }`
- `createdBy`: userId string
- `updatedAt`: ISO timestamp string

### Edge Entry (`edges.get(edgeId)`)
- `id`: string
- `source`: nodeId string
- `target`: nodeId string
- `label`: string
- `type`: `'smoothstep' | 'straight' | 'bezier'`

Using keyed `Y.Map` collections for `nodes` and `edges` ensures concurrent node additions, moves, edits, and deletions merge deterministically without replacing the entire document array.

## 4. Planned Sync & Persistence Flow (Days 3–4)

1. Authenticated client opens `/workspaces/:id` and fetches workspace metadata + `collaborationRoomId` over REST.
2. Frontend creates a `Y.Doc` and attaches `IndexeddbPersistence(roomKey, doc)` so previously loaded workspaces render immediately even while offline.
3. Frontend connects `WebsocketProvider` to `/collaboration/:workspaceId` carrying the existing HTTP-only `benclub.sid` session cookie.
4. During the WebSocket HTTP `upgrade` handshake, the backend:
   - Parses and validates the Express session from MongoDB (`sessions` collection).
   - Verifies that `session.userId` has a `WorkspaceMember` record (`owner` or `editor`) for `:workspaceId`.
   - Rejects unauthorized upgrades with `401` or `403` before passing the socket to `y-websocket`.
5. Server loads persisted Yjs state from MongoDB `CanvasDocument` into the active in-memory `Y.Doc` on first client join, exchanges missing state vectors, and persists incremental updates (with debounced compaction/snapshotting) back to MongoDB so server restarts never lose state.
6. Yjs Awareness broadcasts `{ user: { id, name }, cursor: { x, y } | null, selectedNodeIds: string[] }` ephemerally to connected peers.

## 5. Day 2 → Day 3 Integration Contract (`CanvasStateAdapter`)

Day 2 decouples React Flow from document storage through `apps/web/src/features/canvas/adapters/CanvasStateAdapter.ts`.

- **Shared document state (`CanvasNode`, `CanvasEdge`, `CanvasSnapshot`):** Strictly JSON-serializable objects stored in keyed `Map` collections inside `LocalCanvasAdapter` (mirroring `Y.Map<nodeId, Y.Map>` and `Y.Map<edgeId, Y.Map>`).
- **Transient UI state (`useCanvasUiStore`):** Selection, active tool (`select` | `pan`), active inline editor ID, and viewport zoom live strictly outside the document adapter so local UI interactions never pollute shared CRDT state.
- **Temporary Day 2 draft storage:** `LocalCanvasAdapter` optionally caches a serialized draft in `localStorage` under `benclub:day2-draft:<collaborationRoomId>`. No REST canvas save endpoint was added, preventing any future conflict with Yjs.
- **Exact Day 3 swap point:**
  1. Implement `YjsCanvasAdapter implements CanvasStateAdapter` wrapping a `Y.Doc` (`doc.getMap('nodes')`, `doc.getMap('edges')`) + `WebsocketProvider('/collaboration/' + workspaceId)` + `Y.UndoManager`.
  2. Pass the `YjsCanvasAdapter` instance via `<Canvas roomId={workspace.collaborationRoomId} adapter={yjsAdapter} />` in `WorkspacePage.tsx` (or swap the default adapter factory inside `useCanvas.ts`).
  3. React Flow custom nodes, toolbar, shortcuts, serialization, and selection UI require zero rewrites.
  4. On Day 4, attach `IndexeddbPersistence('benclub:doc:' + collaborationRoomId, doc)` inside the same adapter and remove the temporary Day 2 `localStorage` draft helper.
