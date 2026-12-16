# Benclub Agent Instructions

## FRONTEND DESIGN RULE — MANDATORY

Before every frontend implementation, redesign, UI modification, component addition, page creation or significant frontend styling change, invoke the installed Unslop skill.

Read its actual instructions and follow its audit, design direction and implementation methodology.

After frontend implementation, run the Unslop quality checklist, render the application and inspect the actual visual output.

Do not skip this process simply because the task appears small.

Maintain the established Benclub typography, design tokens, light/dark themes, spacing system, components, interaction patterns and responsive behavior.

Do not introduce generic AI-generated design patterns or unrelated design systems.

When the existing design is already good, preserve it and make only necessary refinements.

### Installed Unslop Skill Locations

- Project-local copy: `.agents/skills/unslop/SKILL.md`
- Global Google Antigravity installation: `~/.gemini/config/skills/unslop-heydamir/SKILL.md`
- Official source: https://github.com/heydamir/unslop (CC BY 4.0 by Damir Sokolovsky)

### Invocation by Agent

- Claude Code: `/unslop`
- Codex: `$unslop`
- Google Antigravity / other agents: Read `.agents/skills/unslop/SKILL.md` (and `references/tokens.md`, `references/signs.md`, `references/visuals.md`) before modifying frontend code, apply the 9 design passes in order, and visually inspect the rendered app against the checklist.

## Engineering Conventions

- **Frontend:** React + TypeScript + Vite + SCSS Modules (`apps/web`). Do not introduce Tailwind CSS or competing CSS frameworks.
- **Backend:** Node.js + Express + TypeScript + Mongoose + Zod (`apps/api`). Maintain controller / service / validation / model separation.
- **Security:** Never store auth tokens in `localStorage`. Keep HTTP-only session cookies, CSRF validation, and server-side workspace membership/role authorization on every workspace endpoint.
- **Honest UI:** Never present unfinished Day 2–6 canvas, collaboration, or AI controls as functional features.
- **Reference Docs:** Keep `docs/FRONTEND_DESIGN_SYSTEM.md`, `docs/COLLABORATION_ARCHITECTURE.md`, `docs/API.md`, and `docs/SECURITY.md` aligned with actual implementation.
- **Git Push Confirmation — Mandatory:** Never push to `main` automatically after making changes. Always ask the user for explicit confirmation before pushing changes to `main`, and verify that no `.env` or secret files are staged.
