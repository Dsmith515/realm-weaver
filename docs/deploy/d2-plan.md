# D2 plan: demo mode

> **Status:** approved by the maintainer (2026-12-04), with the decisions below. When D2a starts, the PR list moves into the roadmap and this file goes.

D2 makes the hosted demo safe to open: a shared world where every visitor gets their own player, the catalog and settings can't be changed, and nothing a visitor does lasts past the nightly reset. The rules are [ADR 0015](../adr/0015-public-demo-mode.md); this plan only splits them into PRs. Almost all of it is built and tested on a PC, so it doesn't wait for the VM.

**Open review findings:** none of #48, #49 or #61 is covered. #61 (who quick-wove a realm) needs GM identities, which the demo deliberately doesn't have; it stays with the Campaign Manager.

## The PRs
Each is PR-sized and leaves `main` working. `DemoMode` is off by default, so none of them changes local development or the existing tests.

### D2a. Visitor sessions and the visitor's player (Claude)
- **`DemoMode` options** in the API host: `Enabled`, `Paused`, `ResetTimeUtc`, `FeedbackUrl`, and the caps used in D2b. Bound and validated at startup.
- **The session:** the first request gets a signed, HttpOnly, `Secure`, `SameSite=Lax` cookie. Data Protection keys persist in a volume on the VM, so a restart or deploy doesn't sign everyone out.
- **The visitor's player:** created with the session, with a generated name in the app's voice ("Wanderer Amber Fox": a fixed title plus an adjective and a creature from original word lists) and the existing starter kit, through the Inventory module's public contract (the Api host never touches Inventory's tables).
- **Server-side rules,** each with an integration test:
  - routes under `/api/players/{id}` reject any id but the session's own (403);
  - `POST /api/rituals` and `/api/rituals/preview`: the server replaces the body's `playerId` with the session's;
  - `POST /api/players`: 403;
  - catalog and settings writes (`POST`, `PUT`, `DELETE` under `/api/components`, `PUT /api/settings`): 403 with a ProblemDetails saying the demo keeps the catalog fixed;
  - GM hand-outs (completing objectives, `POST /api/components/{id}/assign`) stay open, as the ADR decides.
- **`GET /api/demo`** for the frontend: `{ enabled, paused, playerId, playerName, nextResetUtc, feedbackUrl }`. With demo mode off it says `enabled: false`, so the app can always ask.
- **Frontend (functional only):** a `useDemoStatus()` hook; in demo mode the player picker is hidden and the session's player is used; catalog edit controls are disabled with a one-line reason rather than failing with a 403.
- **Concept practised:** *never trust the client.* The UI hides what a visitor can't do, but the API enforces it, so a hand-written request gets the same answer.

### D2b. Limits and the pause switch (Claude)
- **Rate limiting** with ASP.NET Core's built-in limiter: per-session writes (falling back to the client IP), global writes, and a **concurrency limiter on generation** (Quick Weave, rituals, previews: 2 at once, a short queue). Beyond them: 429 with `Retry-After`.
- **Size caps** in request validation (realm size, event counts, note length) and Kestrel's `MaxRequestBodySize`. Never by changing `GeneratorLimits` (that would need a generator version bump, ADR 0002).
- **Visitor caps:** new visitors per IP per hour, and a total cap after which new visitors share a pool of existing players.
- **The real client IP** from `CF-Connecting-IP`, trusted only from the web container. The path is Cloudflare → cloudflared on the host → nginx (web) → API, and the web port is bound to loopback, so only cloudflared can reach it. Without this, every visitor shares nginx's IP and one rate limit.
- **The pause switch:** `DemoMode:Paused=true` (an env var and a restart) makes every write return 503 with a maintenance message; reads keep working; `GET /api/demo` reports it.
- **Concept practised:** *backpressure.* A free VM has fixed capacity; limits turn overload into a clear "try again in N seconds" instead of a slow, failing site for everyone.

### D2c. The nightly reset and the demo's settings on the VM (Claude)
- `deploy/compose.demo.yml` turns `DemoMode` on and adds the Data Protection keys volume. Staging gets the same settings commented out, for a rehearsal.
- **The reset job** (`deploy/demo-reset/`, a script and a systemd timer at **09:00 UTC**, like the backups): pause, wait for in-flight work, `down -v` (dropping the demo's database), `up -d --wait` (migrate and seed, unpaused). A full wipe is always consistent (ADR 0015).
- **A "Demo feedback" GitHub issue form** (`.github/ISSUE_TEMPLATE/demo-feedback.yml`), the banner's feedback link.
- The deploy guide's D2 runbook and the launch checklist ticks.

### D2d. The demo banner (the maintainer)
Your React piece, from the step-by-step guide in [`docs/learning/react-demo-banner.md`](../learning/react-demo-banner.md). It needs D2a's `useDemoStatus()` hook, so it starts once D2a merges, and can be built alongside D2b and D2c.

## Order
D2a → (D2b, D2c and D2d in any order) → rehearse on staging → deploy to the demo (still behind the Access invite list).

## Decisions (the maintainer, 2026-12-04)
1. **The reset time is 09:00 UTC:** 3 am Central in winter (CST, UTC−6) and 4 am in summer (CDT, UTC−5), the quietest time for US visitors. The banner shows it in each visitor's own time zone.
2. **Catalog edit controls are shown but disabled** in demo mode, each with a one-line reason, so a visitor can see what a GM could do.
3. **Visitor names are in the app's voice:** "Wanderer Amber Fox". ADR 0015's "Visitor Amber Fox" was an example, so it needs no amendment.
4. **The banner's look and copy belong to the maintainer.** The guide gives a recommended starting point and some alternatives. The maintainer is free to try their own ideas, and Claude and Codex may critique or suggest changes, but the maintainer decides.
