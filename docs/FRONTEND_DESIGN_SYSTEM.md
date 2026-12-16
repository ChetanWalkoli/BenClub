# Benclub Frontend Design System

This design system was established using the official **Unslop** methodology by Damir Sokolovsky ([github.com/heydamir/unslop](https://github.com/heydamir/unslop), CC BY 4.0).

## 1. Visual Direction

- **Product:** Benclub is an offline-capable visual canvas workspace where teams brainstorm, diagram, and turn shared ideas into structured plans together.
- **Character:** Focused, tactile, exact, quietly inventive.
- **World:** Drafting table, archival paper and ink, graph paper dot-grids, physical sticky notes, and clean architecture diagrams.
- **Moments:**
  1. On authentication pages, a live coded Benclub canvas study sits beside the form — displaying warm archival sticky notes, connected architecture nodes, a collaborator cursor tag, and a quiet sync status indicator.
  2. Inside the application, neutral chrome recedes so the workspace list, dot-grid drafting canvas, and collaborative artifacts carry the visual weight.
- **Signature detail:** A restrained collaborator presence & sync marker (solid archival teal status dot, crisp cursor tag, monospace room IDs, and hairline role indicators) used consistently without decorating unrelated components.

## 2. Color System (Light & Dark Themes)

Both themes are first-class and controlled via `data-theme="light" | "dark"` on `<html>`. An inline script in `apps/web/index.html` detects persisted `benclub-theme` or `prefers-color-scheme` prior to first paint to prevent theme flash.

### Light Theme (Archival Paper Neutral)

| Token | Value | Purpose |
|---|---|---|
| `--color-bg-deep` | `#f3f2ee` | Sidebar and table headers |
| `--color-background` | `#f9f8f5` | Page canvas |
| `--color-surface` | `#ffffff` | Cards, panels, inputs, dialogs |
| `--color-surface-raised` | `#f1f0ec` | Active rows, hover states, chips |
| `--color-text-primary` | `#181817` | Headings, primary body |
| `--color-text-secondary` | `#54534f` | Descriptions, secondary labels |
| `--color-text-muted` | `#6e6d68` | Timestamps, icons, metadata |
| `--color-border` | `rgba(24, 24, 23, 0.09)` | Quiet hairline borders |
| `--color-accent` | `#0f6b61` | Archival drafting teal (focus, links, owner accent, active indicators) |
| `--color-primary-bg` | `#181817` | Primary button fill (`#faf9f6` text) |

### Dark Theme (Quiet Graphite)

| Token | Value | Purpose |
|---|---|---|
| `--color-bg-deep` | `#0f0f10` | Sidebar and table headers |
| `--color-background` | `#141415` | Page canvas |
| `--color-surface` | `#19191b` | Cards, panels, inputs, dialogs |
| `--color-surface-raised` | `#232325` | Active rows, hover states |
| `--color-text-primary` | `#ededeb` | Headings, primary body |
| `--color-text-secondary` | `#a1a1a6` | Descriptions, secondary labels |
| `--color-text-muted` | `#85858b` | Metadata and icons |
| `--color-border` | `rgba(237, 237, 235, 0.08)` | Quiet hairline borders |
| `--color-accent` | `#4bb3a6` | Archival drafting teal (high contrast on dark) |
| `--color-primary-bg` | `#ededeb` | Off-white primary button (`#141415` text) |

### Forbidden Patterns

- No purple/blue/multicolor surface gradients or gradient text.
- No glowing shadows, neon borders, glassmorphism, or decorative blobs.
- No emoji icons in UI labels or navigation.

## 3. Typography

- **Interface font:** `Geist` (`@fontsource/geist`, bundled locally for offline-first rendering) in weights `400`, `500`, and `600` (wordmark only). No weights 700–900.
- **Metadata / technical font:** `IBM Plex Mono` (`@fontsource/ibm-plex-mono`, weights `400`, `500`) for room IDs, counts, sync indicators, and technical milestones.
- **Rules:** Sentence case everywhere (no uppercase wide-tracked labels), `tabular-nums` for counts and dates, zero negative letter spacing below 16px, no italic emphasis.

## 4. Spacing, Radii, Icons & Motion

- **Spacing:** Strict 4px grid (`4, 8, 12, 16, 20, 24, 32, 40, 48, 64`). Desktop sidebar is `256px`, top bar `56px`, content max-width `1360px`.
- **Nested Radii:** `6px` small tags, `8px` controls/inputs/buttons, `12px` cards/list containers, `16px` modals/canvas frame.
- **Icons:** `lucide-react` exclusively at `15–18px` with `strokeWidth={1.5}` inheriting text role colors.
- **Motion:** Single easing curve `cubic-bezier(0.22, 1, 0.36, 1)`, durations `150ms`–`320ms`, named property transitions only (`background-color`, `border-color`, `color`, `opacity`, `transform`). Respects `prefers-reduced-motion: reduce`.

## 5. Canvas Visual Language (Day 2)

- **Canvas backdrop:** Subtle 20px dot grid (`--color-canvas-bg` + `--color-canvas-dot`) via `@xyflow/react` `<Background />` so the workspace canvas remains the primary visual focus.
- **Archival sticky note palette:** Four restrained tones calibrated across light and dark themes (`butter`, `sage`, `clay`, `stone`) defined in `apps/web/src/styles/_themes.scss`.
- **Node styling:** Quiet neutral surface cards with 1px hairlines (`--color-border-strong`), shifting to `--color-accent` with a subtle 3px `--color-accent-subtle` ring when selected. Connection handles appear on hover/selection (and remain subtly visible on diagram nodes).
- **Canvas chrome:** Docked left creation/tool rail (`CanvasToolbar`), top-center contextual selection bar (`SelectionToolbar`), and bottom-right viewport readout (`CanvasControls`), adapting to horizontal bottom bar and icon-only selection actions below `640px`.
- **Live presence & awareness (Day 3):**
  - `ConnectionStatus`: Compact hairline header pill with static 6px semantic dot (`Synced` teal, `Connecting`/`Syncing`/`Reconnecting` muted amber, `Offline`/`Sync error` muted red) and `IBM Plex Mono` label — no pulsing animations.
  - `CollaboratorAvatars`: Online collaborator initials with assigned archival palette hairline rings (`-4px` overlap so initials stay legible) plus `N online` mono readout.
  - `RemoteCursors` & `RemoteSelectionIndicator`: Benclub's signature detail — viewport-projected arrow pointers with compact mono collaborator labels and thin dashed selection frames using server-verified collaborator colors.
- **Native AI Canvas Assistant (Day 5):**
  - Docked `392px` right drafting rail (`AIAssistantPanel`) separated by a single hairline border on desktop and responsive full-height overlay below `768px`.
  - Uses Lucide line icons (`Cpu`, `FileText`, `GitBranch`, `Network`, `LayoutGrid`, `ListChecks`) — zero sparkle icons, zero emojis, zero purple gradients or glows.
  - Operation tabs (`Summary`, `Roadmap`, `Diagram`, `Draft`, `Tasks`), plain-language privacy notice, honest loading spinner (no artificial typing/streaming effect), mono metadata tags (`IBM Plex Mono`) for model, object count, priority, task order, and revision fingerprint, plus explicit `Approve & apply` / `Discard` and stale-context `Regenerate` controls.
- **Team Collaboration Panels & Sharing Dialogs (Day 6):**
  - Single mutually-exclusive `392px` right rail (`Comments` | `History` | `Assistant`) keeps the canvas as the visual priority on desktop and slides over cleanly below `768px`. Header action labels compact to `32px` icon buttons below `1280px`.
  - `CommentPanel`: Workspace / Selected-object filter tabs, 1-level indented reply rails, author avatars, mono timestamps, quiet `Attached object removed` warning badges for orphaned object discussions, and clean inline edit/reply forms.
  - `InviteDialog` (Members & Sharing) and `/invite/:token` (`InvitationAcceptPage`): Restrained hairline member rows, role tags, single-use archival-teal link box with copy button, and revoke confirmation.
  - `VersionHistoryPanel` & `RestoreConfirmDialog`: Structured chronological snapshot cards with `Current` and `Safety backup` quiet mono tags, inline node summary preview, and explicit multi-point restore confirmation dialog.

## 6. Mandatory Unslop Workflow

Every future frontend modification in Benclub MUST follow `AGENTS.md`: invoke the installed Unslop skill (`.agents/skills/unslop/SKILL.md`), preserve these tokens and direction, apply the 9 design passes, and inspect the rendered output in light mode, dark mode, and mobile viewports.

## 7. Day 7 Visual, Accessibility & Responsive Verification

- Rendered and visually audited in headless Chromium across desktop (`1440×900`) and mobile (`390×844`) viewports in both Archival Paper Neutral (`data-theme="light"`) and Quiet Graphite (`data-theme="dark"`).
- Verified semantic `<header>` and `<main>` landmarks, `0` unlabeled interactive buttons, `<meta name="referrer" content="no-referrer" />`, `0` console/runtime errors, and `0 px` horizontal overflow on mobile.
