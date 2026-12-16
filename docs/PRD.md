# Benclub — Product Requirements Document (PRD)

**Product:** Benclub — AI Collaborative Creation Platform  
**Tagline:** Create together. Stay in sync. Turn ideas into action.  
**Version:** 1.0 — MVP  
**Timeline:** 7 Days

## 1. Product Summary

Benclub is a web-based collaborative creation platform where teams work together on a shared visual canvas containing sticky notes, text blocks, diagrams, shapes, and planning artifacts. Its engineering core combines CRDT-based real-time collaboration (Yjs), offline-first local persistence (`y-indexeddb`), server-side durability (MongoDB), and a canvas-aware AI assistant (Gemini API) that transforms brainstorming sessions into structured roadmaps and implementation tasks after explicit user approval.

## 2. Seven-Day Milestone Plan

| Day | Milestone | Status |
|---|---|---|
| 1 | Project foundation, authentication, workspace management, Unslop design system | Completed |
| 2 | Interactive React Flow canvas engine (sticky notes, text, nodes, edges, shapes) | Completed |
| 3 | Yjs + `y-websocket` real-time multiplayer and live Awareness presence/cursors | Completed |
| 4 | Offline-first editing with `y-indexeddb` and MongoDB CRDT persistence | Completed |
| 5 | Canvas-aware Gemini AI assistant (summary, roadmap, diagram explanation, task extraction) | Completed |
| 6 | Comments, shareable workspace invitations, role management, and version snapshots | Completed |
| 7 | End-to-end validation, 1,000-node stress test, live Gemini E2E, security audit, and production config | Completed |

## 3. Core Functional Scope

- **FR-01 Authentication:** Email/password registration, login, logout, persistent HTTP-only sessions, server-side authorization. *(Completed Day 1; hardened & E2E verified Day 7)*
- **FR-02 Workspace Management:** Create/list/view/update workspaces, owner/editor membership, secure single-use invitation links & member management. *(Foundations Day 1; invitations & member management completed Day 6)*
- **FR-03 Collaborative Canvas:** Sticky notes, text blocks, diagram nodes, edges, shapes, pan/zoom, keyboard shortcuts, undo/redo. *(Engine completed Day 2; benchmarked to 1,000 nodes Day 7)*
- **FR-04 Real-Time Collaboration:** Yjs shared `Y.Doc`, authenticated `/collaboration/:roomId` WebSocket server, anti-spoofing Awareness cursors & presence. *(Completed Day 3; 4-browser verified Day 7)*
- **FR-05 Offline-First Editing:** `y-indexeddb` (`benclub:doc:<roomId>`) local storage, offline reload recovery (with cached shell), MongoDB binary update persistence & safe compaction. *(Completed Day 4; server restart verified Day 7)*
- **FR-06 Comments:** Workspace and node-attached threaded comments (1-level replies), inline editing, owner moderation, and orphaned-node thread preservation. *(Completed Day 6)*
- **FR-07 Version History:** Manual binary snapshots, human-readable preview, automatic pre-restore safety backup, serialized CRDT-diff collaborative restoration. *(Completed Day 6)*
- **FR-08 Basic Permissions:** Owner and editor roles enforced server-side across REST and WebSocket layers. *(Completed Day 1; enforced across AI, invitations, comments, and restore through Day 7)*
- **FR-09 AI Canvas Assistant:** Structured Gemini API (`@google/genai`, `gemini-3.5-flash-lite`) operations with Zod + semantic validation, revision check, and preview-before-apply. *(Completed Day 5; live Gemini E2E verified Day 7)*
