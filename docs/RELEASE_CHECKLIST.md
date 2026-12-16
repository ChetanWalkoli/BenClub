# Benclub MVP v1.0 Release Checklist

Use this checklist before cutting a production release or deploying `main`.

## 1. Secrets & Environment Hygiene
- [ ] `.env` is untracked (`git check-ignore .env`) and contains zero changes in `git status`.
- [ ] `NODE_ENV=production` is set on the deployed backend; `WEB_ORIGIN` uses `https://` with no `localhost`.
- [ ] `SESSION_SECRET` is a newly generated random secret (`>= 32` chars).
- [ ] `COOKIE_SECURE=true` and `TRUST_PROXY=1` are set on Render; `COOKIE_SAMESITE` matches domain topology (`lax` same-site, `none` cross-site).
- [ ] `GEMINI_API_KEY` is configured solely on the backend and absent from `apps/web` / Vercel env vars.
- [ ] Render `numInstances` / `WEB_CONCURRENCY` is pinned to `1`.

## 2. Database & Readiness
- [ ] MongoDB Atlas `readWrite` user is scoped solely to the `benclub` database.
- [ ] Atlas IP Access List allows backend egress.
- [ ] `GET /api/health` returns `200 OK` (`status: "ok"`).
- [ ] `GET /api/ready` returns `200 OK` (`status: "ready"`, `database: "connected"`, `persistence.errorRooms: 0`).

## 3. Automated Quality Gates
- [ ] `npm run typecheck` exits `0`.
- [ ] `npm run lint` exits `0`.
- [ ] `npm run build` produces clean API (`dist/`) and Web (`dist/`) bundles.
- [ ] `npm run test:api` passes all test suites against MongoDB without skipped assertions.
- [ ] `npm run test:web` passes all unit & component tests without skipped assertions.

## 4. Security & Privacy Spot-Checks
- [ ] HTTP responses carry `Referrer-Policy: no-referrer`, CSP, and `X-Request-Id`.
- [ ] HTML includes `<meta name="referrer" content="no-referrer" />`.
- [ ] `/api/invitations/<token>` paths log as `/api/invitations/[REDACTED]`.
- [ ] Non-members and removed members receive `403` on REST workspace routes and fail pre-upgrade WebSocket authentication.
- [ ] Editors receive `403` when attempting owner-only workspace settings, invitations, member removal, or snapshot restore.

## 5. End-to-End Live Smoke Verification
- [ ] WebSocket real-time sync + live cursors verified across multiple authenticated sessions.
- [ ] Offline edit + cached-shell page reload (`y-indexeddb`) + reconnect convergence verified.
- [ ] Live Gemini AI (`gemini-3.5-flash-lite`) `Summary` / `Roadmap` preview-before-apply verified.
- [ ] Comments & 1-level replies verified; object deletion preserves orphaned comment threads.
- [ ] Single-use invitation link accepted by new user; replay attempt rejected.
- [ ] Named snapshot + safety backup + collaborative CRDT restore verified across connected clients and server restart.
