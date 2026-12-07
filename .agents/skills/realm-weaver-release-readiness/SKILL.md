---
name: realm-weaver-release-readiness
description: Realm Weaver's pre-flight checklist. Use before opening or updating a PR, before a deploy to staging or a promotion to the demo, and when verifying someone else's PR. Says which checks each kind of change needs, which safety gates apply (the $0 budget, demo mode, the launch checklist) and what the PR description must carry.
---

# Realm Weaver release readiness

A checklist, not a source of rules. The rules live in `AGENTS.md`, `docs/adr/` and `docs/deploy/`; this skill says which of them a change touches and how to show it's ready. Read only the linked sections the change needs.

**Who does what.** Claude runs this before asking for review and fixes what fails. Codex runs it to verify a PR and reports what fails (defect or preference, with evidence) without editing.

## 1. Find the change type

`git diff --stat main...HEAD`, then run every row that matches. The baseline (row 1) always applies.

| The change touches | Run | Also check |
|---|---|---|
| Anything | `dotnet build RealmWeaver.slnx`, `dotnet test RealmWeaver.slnx` (Docker running, for Testcontainers); in `src/frontend`: `npm run lint`, `npm test`, `npm run build` | Zero warnings (`TreatWarningsAsErrors`); no skipped tests left behind |
| `RealmWeaver.Generation` | `dotnet test tests/RealmWeaver.Generation.Tests` | Same seed and inputs give a different `RealmDocument`? Then `GeneratorLimits.Version` is bumped (ADR 0002). Exporters under `Export/` don't need a bump. New randomness uses its own `SeededRandom.Fork("purpose")`. |
| A module, a module contract or `UnitOfWork` | The integration tests for the touched endpoints | No reference to another module's entities or tables (ADR 0001, 0004, 0006); every check-then-act on shared state is guarded by `xmin`, a lock or a constraint (P1 in the review guidelines) |
| An endpoint or a DTO | `UPDATE_OPENAPI=1 dotnet test --filter OpenApiContractTests`, then `npm run api:types` in `src/frontend` | Both generated files (`src/frontend/openapi/realm-weaver.json`, `src/frontend/src/api/schema.d.ts`) are committed |
| A DbContext or entity | `dotnet ef migrations add` per the AGENTS.md command | Pre-release: a clean migration plus `docker compose down -v` beats a backfill. Say so in the PR. |
| The frontend | Page tests stub `fetch` with `src/test/fakeApi.ts` | Calls go through `src/api/client.ts` and `src/api/queries.ts`; no restyling unless asked (`DESIGN.md`) |
| A user flow | `docker compose --profile full up -d --build --wait`, then `npm run e2e` in `src/frontend` | Specs create their own player, never seeded data |
| A Dockerfile, compose file or workflow | `docker compose --profile full build`; for `deploy/compose.demo.yml` the local try-out in AGENTS.md | Images stay multi-arch (amd64 and arm64); no secret in a file, an `ARG` or a log line |
| `deploy/` or `docs/deploy/` | Read the matching runbook in `docs/deploy/README.md` | Every cloud resource is in code with a teardown step |

## 2. Safety gates

Stop and ask the maintainer instead of passing a gate by assumption.

- **$0 budget** (ADR 0014, `docs/deploy/README.md#cost-guardrails`). No account upgrade, no removed spending limit, no paid service, no new API cost, no automatic AI review.
- **Demo mode** (ADR 0015, the roadmap's D2 section, `src/backend/RealmWeaver.Api/Demo/`). Never trust the client: every rule the UI hides is enforced by the API and has an integration test. `DemoMode` stays off by default, so local development and existing tests don't change.
- **The launch checklist** (`docs/deploy/README.md#launch-checklist`). If the change completes an item, tick it in the same PR. If it weakens one already ticked, say so at the top of the PR.
- **Secrets.** Nothing from `.env`, a filled-in `deploy/*.env` (only the `.env.example` files are committed) or a key file is committed or printed. Check `git diff --cached` before committing.
- **The maintainer's pieces.** Don't build a piece the roadmap or a learning page assigns to the maintainer (`docs/roadmap.md`, the *Hands-on pairs* table).

## 3. The PR description

- What changed, and why, in a few lines.
- **Concept practised:** what the change teaches and why it's built that way.
- `Closes #<n>` for each `review-finding` issue it resolves; a deferred finding becomes a new issue.
- A DB reset note, when a migration needs one.
- A new technology? Its page in `docs/learning/`, and the maintainer's follow-up piece named.
- Significant UI work: the verification handoff in `docs/design/` (AGENTS.md, *The verification handoff*), linked from the PR.
- The checks run and their results. Anything skipped is said plainly, with the reason.

## 4. Before a deploy or promotion

- CI is green on the exact commit, and the image is the `sha-*` tag built from it.
- Staging first; the demo gets the digest staging ran (D3 automates this; until then, by hand per the runbook).
- A backup restore was tested since the last schema change (`deploy/backup/`, the launch checklist). If the deploy goes wrong, follow `docs/deploy/README.md#recovery-checklist`.
- The pause switch and the nightly reset still work if D2 code changed.
