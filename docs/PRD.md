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
| 2 | Interactive React Flow canvas engine (sticky notes, text, nodes, edges, shapes) | Planned |
| 3 | Yjs + `y-websocket` real-time multiplayer and live Awareness presence/cursors | Planned |
| 4 | Offline-first editing with `y-indexeddb` and MongoDB CRDT persistence | Planned |
| 5 | Canvas-aware Gemini AI assistant (summary, roadmap, diagram explanation, task extraction) | Planned |
| 6 | Comments, shareable workspace invitations, role management, and version snapshots | Planned |
| 7 | Three-user offline sync testing, performance check, and production deployment | Planned |

## 3. Core Functional Scope

- **FR-01 Authentication:** Email/password registration, login, logout, persistent HTTP-only sessions, server-side authorization. *(Implemented on Day 1)*
- **FR-02 Workspace Management:** Create/list/view/update workspaces, owner/editor membership foundations, future invitation links. *(Core foundations implemented on Day 1; invitations scheduled for Day 6)*
- **FR-03 Collaborative Canvas:** Sticky notes, text blocks, diagram nodes, edges, shapes, pan/zoom. *(Workspace shell built on Day 1; React Flow engine scheduled for Day 2)*
- **FR-04 Real-Time Collaboration:** Yjs shared `Y.Doc`, `y-websocket`, Awareness cursors & presence. *(Architecture documented on Day 1; implementation scheduled for Day 3)*
- **FR-05 Offline-First Editing:** `y-indexeddb` local storage and reconnection convergence. *(Scheduled for Day 4)*
- **FR-06 Comments:** Object-linked comments and replies. *(Scheduled for Day 6)*
- **FR-07 Version History:** Manual snapshots and non-destructive restore. *(Scheduled for Day 6)*
- **FR-08 Basic Permissions:** Owner and editor roles enforced server-side. *(Enforced on Day 1)*
- **FR-09 AI Canvas Assistant:** Structured Gemini JSON outputs with schema validation and preview-before-apply. *(Scheduled for Day 5)*
