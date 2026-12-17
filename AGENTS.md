# Realm Weaver: notes for AI coding agents

The roadmap is in `docs/roadmap.md`, and the decisions behind it are in `docs/adr/`. Work one milestone at a time, keeping each change PR-sized.

This file is the single source of agent instructions for every tool (Codex reads it directly; `CLAUDE.md` only imports it). Edit rules here, not in tool-specific files.

## Commands
- Backend build/test: `dotnet build RealmWeaver.slnx` and `dotnet test RealmWeaver.slnx`
- Run API: `dotnet run --project src/backend/RealmWeaver.Api` (http://localhost:5080; API reference at /scalar in Development)
- Run everything locally: `dotnet run --project src/backend/RealmWeaver.AppHost` (Postgres, API, Vite and the Aspire dashboard at http://localhost:15080; its own Postgres volume). Hosts call `AddServiceDefaults()` and `MapDefaultEndpoints()` from `RealmWeaver.ServiceDefaults`; name new `ActivitySource`s and `Meter`s `RealmWeaver.<Area>` and they're exported automatically.
- Frontend (in `src/frontend`): `npm run dev`, `npm run lint`, `npm test`, `npm run build`
- E2E (in `src/frontend`): start the full stack, then `npm run e2e` (Playwright, specs in `e2e/`). Tests create their own player instead of relying on seeded data. CI runs them in `pipeline.yml`, against the exact images it publishes.
- API contract: after changing an endpoint or DTO, run `UPDATE_OPENAPI=1 dotnet test --filter OpenApiContractTests`, then `npm run api:types` in `src/frontend`, and commit both generated files. CI checks both.
- Full stack in containers: `docker compose --profile full up -d --build` (web at http://localhost:8080; the API runs in Production, so no /scalar). Images: `src/backend/RealmWeaver.Api/Dockerfile` (context: repo root) and `src/frontend/Dockerfile`.
- CI and release: one workflow, `pipeline.yml` (ADR 0014): tests → images (pushed by digest, untagged, then scanned) → e2e on those digests → publish, which tags them on main (`edge`, `sha-*`) and on `v*.*.*` tags (`1.2.3`, `1.2`, `latest`). On PRs it tests and builds without pushing. Actions are pinned by commit SHA with the version in a comment.
- Database: `docker compose up -d` (Postgres 17, user/pass/db `realmweaver`, local only). The API migrates and seeds on startup.
- New migration (per module): `dotnet tool restore`, then `dotnet ef migrations add <Name> --context <Module>DbContext --project src/backend/RealmWeaver.Modules.<Module> --startup-project src/backend/RealmWeaver.Api -o Persistence/Migrations`
- API integration tests use Testcontainers, so Docker must be running for `dotnet test`.
- Sample realms: `dotnet run --project tools/RealmWeaver.Cli -- --seed 42 --biome forest --size 40x30` (output in `samples/`, which is gitignored)
- Load test: `k6 run --no-usage-report deploy/load-test/gate.js`, against staging through an SSH tunnel or a local copy, never the live demo. Runbook: `docs/deploy/README.md` (*Running the gate*); how it works: `docs/learning/k6.md`.
- Deploy: the hosted demo and staging are described in `docs/deploy/README.md` (ADR 0014, ADR 0015), with the server files in `deploy/` and the D1 runbook in `docs/deploy/d1-first-deploy.md`. Since D3, `pipeline.yml` deploys every `main` release to staging through `deploy.yml` (Tailscale SSH, `deploy/scripts/deploy.sh`, rollback on a failed `/health/ready`); the demo gets staging's release from `promote-demo.yml` after the maintainer's approval. Images are multi-arch (amd64 and arm64). Try the demo compose locally with `docker compose -p demo-test -f deploy/compose.demo.yml --env-file <file> up -d --wait` (see `docs/learning/docker-compose.md`).

## Architecture rules
- **Modular monolith.** Modules (`RealmWeaver.Modules.*`) talk to each other only through their public contracts (interfaces and DTOs). They never touch another module's entities or tables. This keeps the Milestone 9 microservice split mechanical.
- **Each module owns its persistence** (ADR 0004): its own internal DbContext, Postgres schema and migrations, and no foreign keys into other modules. `RealmWeaver.Infrastructure` holds shared plumbing only and never references a module.
- **`RealmWeaver.Generation` is pure.** It has no EF Core, no ASP.NET, no I/O, no `System.Random` and no `DateTime.Now`. Randomness comes only from the project's seeded RNG, so the same seed and inputs always give the same realm. `ArchitectureTests` checks this.
- Each generation step draws from its own `SeededRandom.Fork("purpose")` stream (see ADR 0002). Changing the algorithm means bumping `GeneratorLimits.Version`.
- The generator outputs template ids and references (event templates, mob archetypes), not just display text, so content can move into DB tables later.
- Rituals run in a single DB transaction in Phase 1, with idempotency keys and optimistic concurrency (Postgres `xmin`). Cross-module writes that must be atomic go through `UnitOfWork` (ADR 0005); module contract methods stay transaction-agnostic.

## Conventions
- `TreatWarningsAsErrors` is on, along with the .NET recommended analyzers. Fix warnings rather than suppressing them.
- Test names use `Method_or_behavior_reads_like_a_sentence`. Underscores are allowed in `tests/` only.
- Frontend uses function components, TanStack Query for server state, and no global state library unless one is needed. Call the API through the typed `api` client (`src/api/client.ts`) and the hooks in `src/api/queries.ts`; page tests stub `fetch` with `src/test/fakeApi.ts`.
- Don't copy rules text or stat blocks from published TTRPGs (DC20 etc.). Content is original or user-authored.

## Project direction
- **GM tool first** (ADR 0010). Realm Weaver is for a GM: quick-weave maps, a component catalog, completing realms and handing out maps. The Ritual and Player pages are a *player preview*. Player-session features (logins, parties, trading, player-run completion) belong to the separate Campaign Manager client planned with Milestone 9. Ask before adding them here.
- **$0 infrastructure budget** (ADR 0014). The domain is the only spend. Never upgrade a cloud account (the Oracle account is the approved exception: Pay As You Go under quotas, ADR 0014), never change its quota policy, remove a spending limit or turn on a paid service without the maintainer's explicit permission, and remember that a budget alert is not a spending limit. Every cloud resource is defined in code and has a teardown step.
- **Local dev data is disposable** while the project is pre-release. When a change would need a backfill or legacy-shape handling, prefer a clean migration plus a DB reset (`docker compose down -v`) and say so in the summary. Still design schemas and contracts so later features don't need big rewrites.

## Working with the maintainer
The maintainer is using this project to sharpen their skills, so agents leave room for them to build:
- **The UI's look is theirs.** Don't restyle the frontend (colours, layout, visual design of components) unless asked. Functional changes are fine; keep the hooks, the API client and the tests working. Settled design decisions are in `DESIGN.md`; don't reopen them. Add no new fonts or component libraries. New colours, palette swaps or an icon set may be *proposed* when they're free (open licence, self-hosted) and make sense, always with a mockup, and are built only after the maintainer approves.
- **Mockups help the maintainer decide.** When a suggestion is visual, whether Claude's or a review finding's, Claude makes a small mockup if seeing it would help the decision and it isn't costly (usually by adding to an existing mockup page). Claude always makes one when the maintainer asks.
- **Show one, then hand them one.** When a milestone brings in a technology (for example Docker, GitHub Actions, Wolverine, a saga, YARP, OpenTelemetry, Bicep or Terraform), an agent builds one example and explains it. The maintainer then builds an equivalent piece, from a step-by-step guide with acceptance criteria. Agents don't implement the maintainer's piece. The milestone plan lists these pairs, and the PR that introduces a technology adds its page in `docs/learning/` (what it solves, how it's implemented, deployed and diagnosed, and its trade-offs). A milestone with no new technology still names one small piece for the maintainer.
- **Explain the why.** PR descriptions include a short *Concept practised* note (for example idempotency, transactional outbox, RBAC) saying what the change teaches and why it's built that way.
- **Review, don't rewrite.** When the maintainer has written code, review it like a senior engineer: point out issues and explain the reasoning, and let them make the change unless they ask otherwise.

## Agent roles
Everything else in this file applies to every agent. This section says who does what.
- **Claude Code builds.** Architecture and planning, design proposals and mockups, implementation and its tests, and the docs, including this file and `DESIGN.md`. It evaluates review findings against the project's goals and approved decisions rather than accepting them automatically, and stays responsible for its own quality whatever review follows.
- **Codex reviews.** UI/UX and accessibility critique, browser and responsive checks, code, architecture and React review, regression testing, and finding defects, risks and missed requirements. It implements only when the maintainer asks, on its own branch. It proposes changes to this file and `DESIGN.md` in its report instead of editing them. Its automatic GitHub PR reviews continue alongside reviews on request.
- **The maintainer decides.** Neither agent overrides the other. Significant changes need the maintainer's approval, and neither agent builds the maintainer's pieces.
- **The review cycle for significant UI work:**
  1. Claude proposes the change, with mockups and a short handoff in `docs/design/` naming the files.
  2. Codex reviews it.
  3. The maintainer weighs the findings.
  4. Claude reconciles them with the plan.
  5. The maintainer approves the revised plan.
  6. Claude builds and tests it.
  7. Codex verifies it, when asked.

  The default is one review round. Minor changes skip the cycle.
- **The verification handoff.** When Claude finishes step 6, it writes a short handoff for Codex in `docs/design/` (for example `<change>-verification.md`) and links it from the PR. It's deleted once the review is finished; git history keeps it. It covers: the branch and commit; what changed, with the pages, components and source files; the review findings it addresses; the tests run and their results; known limitations and any deviation from the approved plan; the areas that most need independent checking; and how to run and test it. It links to the plan and `DESIGN.md` instead of repeating them.
- **Review reports:**
  - Name the commit or branch reviewed.
  - Label each finding a *defect* (objective) or a *preference* (subjective).
  - Cite evidence: a file, a screenshot or a rule.
  - Keep reports short. Save them under `.local/reviews/` (gitignored) or post them on the PR.
  - A review never edits files. Two agents never edit the same branch at once.
- **Tools.** Check which tools you actually have before relying on one, and use only those the task needs. Installing a skill, plugin, hook or dependency needs the maintainer's approval. Keep unrelated hooks as they are.
  - Claude uses the frontend-design skill for significant UI work, and Playwright (the project's `@playwright/test`) or a browser to check what it builds.
  - Codex uses the Impeccable critique and audit skills, a browser, Playwright, and Vercel's web-design-guidelines and react-best-practices skills (`.agents/skills/`).
  - Both use the `realm-weaver-release-readiness` skill before a PR, a deploy or a verification.
  - Shared skills live in `.agents/skills/`, linked into `.claude/skills/` for Claude. Project skills hold procedures and point to the docs instead of copying them. Skills from `npx skills` are pinned in `skills-lock.json`. Impeccable comes from its own installer, so its committed files and the version in its `SKILL.md` pin it.
  - Look up library docs (Context7, or Microsoft Learn from the Azure sprint) for an API that's new to the project or changes fast (Wolverine, YARP, Aspire, .NET 10), not for code the repo already uses.
  - Codex Security is run by hand, once before the invite period. No scan runs automatically.
  - Impeccable's automatic design hook stays off for both agents (`.impeccable/config.json`).
- **Design guidance has limits.** Intentional fantasy styling stays even when a generic guideline discourages it. Keep reviews to accessibility, usability, consistency, map readability, the GM and player workflows, and reuse of tokens and components.
- **Save tokens.** Read the relevant files instead of exploring the whole repository. Don't redo the other agent's finished work. Prefer shared components over fixes on each page. Don't spawn subagents or repeat visual iterations without a reason.

## Review guidelines
These apply to every reviewer (Codex on GitHub, Claude's `/code-review`, a local audit). CI already checks the architecture tests, analyzer warnings and OpenAPI drift, so don't repeat those.
- **Treat unprotected concurrency as P1.** Flag any check-then-act on shared state (a holder check before a grant, a quantity check before a spend) that isn't guarded by a lock, a constraint or `xmin`. `UnitOfWork` runs at Read Committed, so a transaction alone doesn't make a check safe.
- **Treat drift from an ADR as P1.** Flag a change that contradicts an ADR in `docs/adr/`, or that relies on an assumption an ADR states which no longer holds. Say which ADR and suggest whether to change the code or amend the ADR.
- **Treat generator output changes without a version bump as P1.** Any change to `RealmWeaver.Generation` that changes the generated `RealmDocument` for the same seed and inputs must bump `GeneratorLimits.Version` (ADR 0002). Exporters (`Export/`: SVG, Markdown, JSON, image prompt) only draw an existing document and run fresh on every request, so a change to how they render doesn't need a bump.

## Feedback that outlives a PR
Findings that aren't fixed in the PR where they're raised go to GitHub Issues with the `review-finding` label, so every agent sees them across branches and milestones.
- **Where things go.** Feedback on a diff stays a PR comment. A finding deferred past its PR becomes an issue. An accepted decision becomes an ADR.
- **What an issue says.** What was observed (with file references), why it matters, and when to revisit it (a milestone or a condition), plus who raised it. Phrase open design questions as questions rather than as a solution.
- **Before planning a milestone**, check the open issues (`gh issue list --label review-finding`) and say which ones the plan covers.
- **Closing.** A PR that resolves an issue says `Closes #<n>`. The maintainer decides which issues are closed as won't-fix or moved into the roadmap.
