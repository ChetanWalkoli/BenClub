# Benclub MVP — Final Live Demonstration Script

This 26-step demonstration script covers the complete end-to-end user journey across four authenticated collaborators (**Maya Lin — Owner**, **Alex Rivera — Editor**, **Priya Nair — Editor**, **Devon Brooks — Invited Editor**).

## Pre-Flight Check
1. Confirm MongoDB Atlas connectivity and Gemini API configuration (`GET /api/ready` → `200 ready`).
2. Prepare four isolated browser sessions (`Maya`, `Alex`, `Priya`, `Devon`).

## Script Sequence (Steps 1–26)

1. **Auth & Dashboard (Maya):** Register Maya Lin and inspect the workspace dashboard. Create workspace **Benclub MVP Launch** (`ws_<uuid>`).
2. **Collaborator Setup (Alex & Priya):** Register Alex Rivera and Priya Nair, add them as editors, and open the same workspace in Maya, Alex, and Priya browsers simultaneously.
3. **Live Multiplayer Creation:** Maya adds a sticky note, Alex adds a diagram node, and Priya adds a sticky note. All three browsers converge immediately.
4. **Live Awareness & Cursors:** Move Alex's cursor on the canvas and confirm Maya sees live collaborator avatars (`3 online`) and projected collaborator pointer/selection tags.
5. **Simulated Network Loss (Alex):** Disconnect Alex's `/collaboration/*` transport (`navigator.onLine = false`). Confirm header pill switches to `Offline · Local`.
6. **Concurrent Edits While Offline:** Maya creates a diagram node (immediately visible on Priya's canvas — 4 objects), while Alex creates a sticky note offline in IndexedDB (4 local objects).
7. **Offline Reload Recovery (Alex):** Reload Alex's browser while collaboration WebSocket connections remain blocked (`benclub:doc:<roomId>`). Verify Alex's 4 local objects restore from IndexedDB without losing edits.
8. **Reconnection & Convergence:** Restore Alex's connectivity (`navigator.onLine = true`). All three browsers automatically merge concurrent CRDT updates and converge to **5 nodes** with `Saved to server`.
9. **Live Gemini AI Summary:** Open **Canvas Assistant** (`Maya`), run **Summary** against live Gemini (`gemini-3.5-flash-lite`), and inspect grounded themes, open questions, model metadata tag, and source node references.
10. **Live Gemini AI Roadmap:** Switch to **Roadmap**, submit, and inspect the generated phases/tasks and canvas proposal preview notice.
11. **Preview-Before-Apply Invariant:** Verify canvas count remains unchanged (`5` nodes) until explicit approval.
12. **Approve & Broadcast AI Insertion:** Click **Approve & apply**. Verify proposed objects & connectors appear on Maya's canvas in a single atomic transaction and immediately sync to Alex and Priya (`9` nodes across all clients).
13. **Comments & 1-Level Replies:** Post a workspace comment as Maya (`"Live Gemini roadmap approved and synced across team."`), open comments on Alex, and post an inline reply.
14. **Shareable Invitation Creation:** Open **Members & sharing** as Maya, generate an editor invitation link (`/invite/<token>`), and verify owner-only controls.
15. **4th Collaborator Live Join (Devon):** Navigate Devon to `/invite/<token>` and accept the single-use invitation. Devon lands directly in the live canvas with all `9` objects and appears in `4 online`.
16. **Named Snapshot Creation:** Open **History**, save a snapshot named **`Milestone Roadmap v1`** (`9 objects · 2 edges`).
17. **Post-Snapshot Canvas Edit:** Alex adds an extra sticky note (board moves to `10` objects across all 4 browsers).
18. **Snapshot Preview & Non-Destructive Restore:** Maya previews `Milestone Roadmap v1` and confirms **Restore this version**.
19. **Safety Backup & 4-Browser Convergence:** Server persists an automatic `Safety backup before restoring "Milestone Roadmap v1"`, broadcasts forward Yjs diff mutations, and converges all 4 browsers back to `9` objects.
20. **Server Restart Durability:** Gracefully shut down and restart the API/collaboration server, reload Devon's browser, and verify MongoDB restores all `9` objects intact.
21. **Role & Session Enforcement Check:** Verify editor Alex receives `403 Forbidden` on `PATCH /api/workspaces/:id` and logged-out Priya receives `401 Unauthorized` on `GET /api/workspaces`.
22. **Responsive Light & Dark Visual Check:** Verify Desktop (`1440×900`) and Mobile (`390×844`) views in both Light (`Archival Paper Neutral`) and Dark (`Quiet Graphite`) themes.
