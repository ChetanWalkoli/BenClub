# Benclub Day 6 Completion — Comments, Invitations, Member Management & Version History

**Status:** Complete & Verified (automated suites, builds, lint, typecheck, and 4-browser Chrome E2E)
**Date:** December 16, 2026

## 1. Delivered Capabilities

1. **Threaded Workspace & Object Comments (`Comment` model + `apps/api/src/modules/comments/` + `apps/web/src/features/comments/`):**
   - Supports workspace-level discussions (`objectId: null`), object-attached discussions (`objectId` validated against the authoritative Yjs document), and 1-level replies (`parentCommentId`).
   - Enforces author-only editing, author or workspace-owner moderation deletion, and soft-deletion (`deletedAt`) that preserves active reply threads (`isDeleted: true`).
   - Retains discussions attached to deleted canvas nodes as orphaned historical threads with an `Attached object removed` badge (`objectDeleted: true`).
   - Uses authenticated REST endpoints (`POST/GET /api/workspaces/:id/comments`, `PATCH/DELETE /api/comments/:commentId`) with post-mutation refresh — no competing WebSocket comment channel.

2. **Secure Shareable Invitations (`Invitation` model + `apps/api/src/modules/invitations/` + `apps/web/src/features/invitations/`):**
   - Owner-only creation (`POST /api/workspaces/:id/invitations`) using 32-byte `crypto.randomBytes` (`base64url`), storing only the SHA-256 `tokenHash` in MongoDB. Raw token returned once on creation and never stored or logged.
   - Always grants `editor` role (never `owner`); supports configurable expiry (`1..720` hours), listing without `tokenHash`, and owner revocation.
   - Public minimal lookup (`GET /api/invitations/:token`) returns only safe metadata (`valid`, `status`, `workspaceName`, `inviterName`, `role`, `expiresAt`).
   - Race-safe single-use acceptance (`POST /api/invitations/:token/accept`) using atomic `findOneAndUpdate` (+ replica-set transaction / standalone compensating rollback), rejecting expired, revoked, reused, invalid, or duplicate-member attempts cleanly.
   - Complete `/invite/:token` frontend flow (`InvitationAcceptPage`) preserving redirect state across `/login` and `/register` so unauthenticated invitees return automatically to accept and join.

3. **Member & Role Management (`GET /api/workspaces/:id/members`, `DELETE /api/workspaces/:id/members/:memberId`):**
   - Lists workspace members (owners first, then editors).
   - Owners can remove editors; editors can leave a workspace (self-removal) but cannot remove other members (`403`); the last workspace owner can never be removed (`400`); cross-workspace member IDs return `404`.
   - Removing a member immediately terminates their live WebSocket collaboration connections in that room (`CollaborationServerHandle.disconnectUserFromRoom`).

4. **Manual Version History & CRDT-Safe Collaborative Restoration (`WorkspaceSnapshot` model + `apps/api/src/modules/snapshots/` + `apps/web/src/features/snapshots/`):**
   - Manual named snapshots (`POST /api/workspaces/:id/snapshots`) capture read-only binary Yjs state from active rooms or MongoDB-persisted inactive rooms with `10 MiB` size bounds.
   - Bounded listing (`GET /api/workspaces/:id/snapshots`) and decoded node/edge summary previews (`GET /api/workspaces/:id/snapshots/:snapshotId`) never expose raw binary buffers in JSON responses.
   - Owner-only restoration (`POST /api/workspaces/:id/snapshots/:snapshotId/restore`):
     - Serialized per room via `SnapshotService.runSerializedRestore()` to prevent concurrent restore races.
     - Validates `expectedRevision` (`409 SNAPSHOT_STALE_REVISION` if concurrent edits occurred).
     - Automatically saves a `Safety backup` snapshot before restoring; historical snapshots are never deleted.
     - Computes forward CRDT diff mutations (`applySnapshotDiffToYDoc`) inside one coordinated transaction (`SNAPSHOT_RESTORE_ORIGIN`) on the live `Y.Doc`, broadcasting updates to all connected WebSocket clients and flushing durably to MongoDB before returning `200 OK`.
     - Leaves comments, members, and invitations untouched.

## 2. Verification Evidence

- **Backend Automated Tests (`npm run test:api`):** 5 files / 29 tests passed (including comprehensive Day 6 tests for comments, invitations, concurrent acceptance race, member authorization, oversized snapshot bounds, stale revision conflict, concurrent restore serialization, 2-client live Yjs restore convergence, preserved comments, automatic safety backup, and full server restart recovery).
- **Frontend Automated Tests (`npm run test:web`):** 6 files / 26 tests passed (including Day 6 UI tests for `CommentPanel`, `InviteDialog`, `InvitationAcceptPage`, and `VersionHistoryPanel` / `RestoreConfirmDialog` in light and dark themes).
- **4-Browser Real Chrome E2E (`Maya` owner, `Alex` editor, `Priya` editor, `Devon` new invitee):**
  - Unauthorized non-member Devon blocked with `403` before invitation acceptance.
  - Maya posted workspace comment -> Alex replied -> Priya posted diagram-node comment.
  - Maya generated single-use invitation link -> Devon opened `/invite/<token>` in a 4th Chrome profile, accepted, and joined the live canvas (`4 online`).
  - Maya created `"v1 Architecture Baseline"` (`2 objects`), Alex added 2 more sticky notes (`4 objects` synced across all 4 browsers), Maya previewed and confirmed restore -> all 4 browsers immediately converged back to `[2, 2, 2, 2]` objects via real Yjs updates.
  - Hard reload on Alex & Devon restored `[2, 2]` canvas objects, `2` comment threads (`1` reply), `4` members, and `2` snapshots (`v1 Architecture Baseline` + automatic `Safety backup`).
- **Bugs Caught & Fixed During Verification:**
  1. Fixed derived-promise `unhandledRejection` in `SnapshotService.runSerializedRestore` when expected `404`/`409` errors rejected inside the serialized chain.
  2. Fixed an infinite re-fetch loop in `InviteDialog` discovered during live Chrome E2E testing by stabilizing `onMembersChanged` via ref + functional state updater in `WorkspacePage`.
  3. Tightened mobile top-bar horizontal padding/gap below `640px` after inspecting mobile screenshots.

## 3. Undo/Redo & Remaining Limitations

- **Restore Undo Limitation:** Server-originated snapshot restorations use `SNAPSHOT_RESTORE_ORIGIN` rather than a client's `LOCAL_CANVAS_ORIGIN`, so `Ctrl+Z` does not revert a workspace-wide restore across other collaborators. Instead, the automatically generated `Safety backup before restoring "..."` snapshot provides deterministic one-click recovery.
- **Day 7 Readiness:** All MVP functional requirements (FR-01 through FR-09) are now implemented end-to-end. Day 7 focuses on stress/performance testing, deployment configuration (Vercel + Render + MongoDB Atlas), final security hardening review, and end-to-end demo polish.
