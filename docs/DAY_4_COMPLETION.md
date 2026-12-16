# Benclub — Day 4 Completion Report

**Phase:** Day 4 — Offline-First Persistence (`y-indexeddb`) & Durable MongoDB Recovery  
**Date:** 2026-12-16

## 1. Implemented Scope

- **Browser persistence (`y-indexeddb@9.0.12`):** Integrated into `YjsCollaborationProvider` under `benclub:doc:<collaborationRoomId>`. Local IndexedDB restoration completes before `WebsocketProvider` connects, handles missing/failing IndexedDB gracefully, and reacts to browser `online`/`offline` events.
- **MongoDB binary models:**
  - `CanvasDocument` (`apps/api/src/models/canvas-document.model.ts`): compacted `snapshotState` (`Buffer`), `stateVector` (`Buffer`), `snapshotVersion`, `workspaceId` (unique), `roomId` (unique), `lastPersistedAt`.
  - `CanvasDocumentUpdate` (`apps/api/src/models/canvas-document-update.model.ts`): append-only `updateData` (`Buffer`) with SHA-256 `updateId` unique compound index `{ roomId: 1, updateId: 1 }` and `{ roomId: 1, _id: 1 }`.
- **Durable persistence engine (`apps/api/src/modules/collaboration/persistence/`):**
  - `MongoRoomPersistence` implementing `RoomPersistenceHook` (`loadDocument`, `onDocumentUpdate`, `unloadDocument`, `onStatusChange`, `getRoomStatus`).
  - `RoomPersistenceQueue` providing per-room serialized writes, bounded queue coalescing via `Y.mergeUpdates`, exponential backoff retries, and bounded unload flushing.
  - `compactRoomDocument` capturing exact covered `_id`s, persisting the replacement snapshot first, and deleting only covered update rows so concurrent updates and failure recovery stay lossless.
- **Fail-closed room restoration & server status push:** `CollaborationRoom.ensureLoaded()` restores from MongoDB before attaching update observers or admitting clients (`503 Service Unavailable` on recovery failure). Opt-in binary message type `4` pushes real MongoDB `saving` / `saved` / `error` confirmations to Benclub clients without disrupting standard `y-websocket` clients.
- **Honest status UI (`ConnectionStatus.tsx`):** Distinguishes `Loading local data`, `Offline · Local`, `Reconnecting`, `Syncing`, `Synced`, `Synced · Saving`, `Saved to server`, and `Persistence error`.

## 2. Unslop Visual Audit & Refinements

Inspected live Chrome screenshots across `1440×900` (Light, Dark, Offline) and `390×844` (Mobile):
- Confirmed crisp `Saved to server` and `Offline · Local` indicators in light and dark themes.
- Caught mobile header title crowding on `390px` viewports and refined `ConnectionStatus` to render compact mobile labels (`Saved`, `Offline`, `Saving`) while switching the mobile owner `Settings` button to a `32×32` icon button so the workspace title remains readable.

## 3. Verification Results

- `npm run typecheck` — Passed (API + Web, 0 errors)
- `npm run lint` — Passed (API + Web, 0 errors, 0 warnings)
- `npm run build` — Passed (`tsc` + `vite build`)
- `npm run test:api` — Passed (18/18: 10 Day 1 + 4 Day 3 + 4 Day 4 MongoDB persistence, compaction failure & concurrent update safety, retry backoff, oversized rejection, and full server restart 3-client recovery tests)
- `npm run test:web` — Passed (17/17: 4 Day 1 + 6 Day 2 + 4 Day 3 + 3 Day 4 IndexedDB reload/isolation and persistence status UI tests)
- Live 3-user Chrome offline/IndexedDB/MongoDB audit — Passed (9/9 checks, 0 console errors, 0 page errors, canonical node IDs identical across all 3 browsers, real `benclub:doc:<roomId>` IndexedDB verified, page reload verified)

## 4. Remaining Limitations & Day 5 AI Preparation

- **Frontend app shell offline cold start:** IndexedDB persists workspace documents across refreshes and disconnects, but launching the app completely offline from a cold start requires a service worker / PWA asset cache (not part of Day 4).
- **Single-writer backend assumption:** Per-room serialized persistence assumes one backend instance in the 7-day MVP; multi-instance horizontal scaling requires distributed coordination.
- **Day 5 AI integration:** Backend AI services can extract normalized canvas JSON from either the active `CollaborationRoom.doc` or a reconstructed read-only `Y.Doc` via `MongoRoomPersistence.loadDocument()` without touching raw binary storage in the AI layer.
