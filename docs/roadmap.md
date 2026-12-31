# Realm Weaver roadmap

## Context
Realm Weaver is a portfolio project for practising modern backend and DevOps skills: a modular monolith that later splits into microservices (saga, outbox), CI/CD with GitHub Actions, and testing with xUnit, Vitest and Playwright. The theme draws on grid tactics and TTRPGs, with .Hack-style "keyword" portals. Needle, Thread, Coating and Map components are combined in a ritual that opens a portal. That generates a seeded, grid-based field or dungeon with placed encounters, which can be exported as SVG or as an image-generation prompt.

Decisions made:
- **Monolith first, then split.** Phase 1 is a modular monolith. Phase 2 extracts services with a broker, saga and outbox.
- **Rituals fail only on invalid input** (missing or unowned components, concurrent spends). No random failure roll.
- **Mismatched map** keeps the same seed and layout, raises the danger tier and rerolls the encounters.
- **Free deployment.** GitHub Actions runs CI and pushes images to GHCR. The app runs locally with docker compose.
- **v1 defaults** (easy to change later): no authentication. A *Viewing as GM / Player* switch and a player picker sit in the header (ADR 0012). The GM pages have no access control (it's marked as a TODO for when auth arrives). Thimbles are modelled as a fifth, optional component type in Phase 3.

---

## Repo layout
```
/RealmWeaver.sln
/src/backend/
  RealmWeaver.Api/            ASP.NET Core minimal APIs, OpenAPI, composition root
  RealmWeaver.Modules.Catalog/    component definitions, assignable toggle
  RealmWeaver.Modules.Inventory/  players, inventory items, starter kit
  RealmWeaver.Modules.Rituals/    ritual orchestration + transaction
  RealmWeaver.Modules.Realms/     realm persistence, export endpoints
  RealmWeaver.Generation/         PURE library: seeded RNG, field/dungeon/event generation, SVG + prompt export (no EF, no ASP.NET)
  RealmWeaver.Infrastructure/     shared plumbing: module DbContext registration, migrate+seed on startup, error mapping (ADR 0004)
/tests/
  RealmWeaver.Generation.Tests/   xUnit invariant tests (no DB)
  RealmWeaver.Api.IntegrationTests/  xUnit + Testcontainers Postgres + WebApplicationFactory
/src/frontend/                  Vite + React + TS
  e2e/                          Playwright
/docker-compose.yml             postgres (+ api + web in a "full" profile)
/.github/workflows/             pipeline.yml (tests → images → e2e → publish), codeql.yml
/docs/adr/                      short architecture decision records (good portfolio signal)
AGENTS.md                       project conventions for any AI agent (CLAUDE.md just imports it)
```
Each module exposes only a public `I…Module` interface plus DTOs. The project-reference rules keep them separate, which makes the Phase 2 split mechanical.

## Domain model (EF Core + PostgreSQL)
- `ComponentDefinition`: Id, Type (Needle | Thread | Coating | Map | Thimble), Name, Rarity, Rank, Description, `IsPlayerAssignable`, `IsConsumable` (Thread and Coating are true), CreatedAt. Type-specific data is stored in jsonb columns. Each type also has a typed owned record:
  - Needle: DifficultyTier (1–10), Category, Abilities[]
  - Thread: Biome (forest, desert, tundra, swamp, volcanic, plains…), Element
  - Coating: MobTypes[] (beast, undead, bandit, elemental…), RealmKind (Field | Dungeon | FieldWithDungeon), FloorCount (1–MaxFloors)
  - Map: Seed (ulong), NeedleId, ThreadId, CoatingId, Width, Height, EventCount, GeneratorVersion, CreatedByPlayerId (null for GM maps), plus a **Recipe** snapshot (Kind, FloorCount, Biome, Element, MobTags, Difficulty) and Threat (milestone 6a, ADR 0006)
- `Player`: Id, Name. `InventoryItem`: PlayerId, ComponentDefinitionId, Quantity. Postgres `xmin` acts as the concurrency token.
- `Ritual`: Id, PlayerId, component ids, IdempotencyKey (unique), Status, ResultRealmId, CreatedAt.
- `Realm`: Id, MapComponentId, DangerModifier, the generated `RealmDocument` stored as jsonb, plus GeneratorVersion.
- `AppSettings`: a global `PlayersCanSelfAssign` toggle. It works together with the per-component `IsPlayerAssignable` flag.
- Seed data: the beginner needle (always the same one), 3–4 threads, 3–4 coatings and a catalog of higher-rarity items. A new player gets the beginner needle, 2 different threads ×3 and 2 coatings ×3.

## Ritual rules (Rituals module)
1. **Choosing a map** fills in its Needle, Thread and Coating. Any the player doesn't own are flagged. If the player picks different non-map components, the map is marked as a **mismatch**: same seed, `DangerModifier += 1–2`, encounters rerolled with the new thread and coating.
2. **Choosing a Needle, Thread and Coating** looks for a Map made with exactly those three (the needle by base type): one the player owns, otherwise the oldest in the catalog. The Map slot fills in, so the same ingredients reopen the same realm without the map. A map the GM marks *Map required* is sealed and only opens for its holders. Advanced size options skip this and weave a custom realm (ADR 0010).
3. **Random** fills the non-map slots from the player's own items (consumables need a quantity of at least 1), then runs rule 2.
4. **Perform ritual** runs `POST /api/rituals` with an `Idempotency-Key`. It runs in **one DB transaction**:
   - Check ownership.
   - Decrement Thread and Coating. An `xmin` conflict returns 409 and the call is retried.
   - Reuse the map seed, or create a new `Map` ComponentDefinition with a fresh seed. A new map appears in the admin catalog automatically.
   - The map is **not** granted. The GM hands it out when completing the run (ADR 0010).
   - Generate the realm (a pure call) and save the `Realm` and `Ritual`.
   - Commit.

   Any failure rolls back the whole thing. This is the "local ACID" baseline that Phase 2 replaces with a saga.

## Generation library (the core, written test-first)
- **Deterministic RNG**: a custom SplitMix64/xoshiro256** (not `System.Random`, whose sequence can change between .NET versions). Sub-streams are derived from the seed per purpose (terrain, rooms, events, per floor), so changing the event count doesn't move the terrain.
- **Size**: random from 15×15 to 100×100 unless set manually. Width and height can differ.
- **Field**: value or simplex noise plus biome thresholds give the terrain tiles (grass, water, rock, trees…). Impassable tiles are kept walkable-connected with a flood fill, carving paths where needed.
- **Dungeon**: each floor puts irregular rooms (rect unions, circles, cellular-automata caves) on a grid. A minimum spanning tree plus about 15% extra edges builds the corridors, so layouts aren't linear. Stairs go down/up, at most `MaxFloors` floors (config, default 3).
  - Every room is reachable (verified by BFS). A secret door counts as an entrance and is listed.
  - Features: traps, chests and secret rooms, scaled by the needle difficulty.
- **Field with dungeon**: the dungeon entrance is tied to a **host structure** on the field (castle, ruins, cave mouth, mine, tower, temple). That structure is a field event with a footprint, and floor 1 links to it.
- **Coherent dungeon materials and themes**: a `DungeonTheme` is built from the host structure, or from the coating and thread when the realm is dungeon-only. It has a **primary material** (castle → dressed stone, mine → timber-braced rock, cave mouth → natural cave, ruins → crumbling brick) and a short list of **branch materials** that fit the biome (natural cave, flooded grotto, crystal vein, root-choked earth, lava tube).
  - Rooms are tagged by graph distance from the entrance. The **core** next to the host uses the primary material, and floor 1's core sits under the host footprint. **Branches** can extend past the host's outline because they're underground, and they can switch to a branch material. A **transition** room or corridor is placed between material zones, for example "masonry gives way to rough cave".
  - Room shape follows material: masonry gives rectilinear and composite rooms with doors, cave gives cellular-automata blobs and irregular passages, mine gives long shafts and side galleries.
  - Deeper floors get more variance: floor 1 is about 75% primary material, and later floors drift further from it.
  - Invariants (tested): the primary material is the majority on floor 1. Two different materials only meet through a transition. Every room stays reachable.
- **Dungeon events**: the same event system runs inside dungeons, using dungeon-allowed event types:
  - lair or den (room), patrol (along a corridor loop), wandering mob, an underground settlement or outpost (for example a kobold warren or a smuggler den, spread over several rooms), shrine, prison, treasure vault, and a **boss or guardian room** on the deepest floor.
  - Events use whole rooms or room groups as footprints. Nothing overlaps with each other or with traps or chests.
  - Event types are filtered by material and zone. A cave branch favors beasts and lairs; the masonry core favors guards and patrols.
  - Each floor has its own event budget, scaled by walkable area and kept within the same 5–60 rule. A field-with-dungeon realm budgets the field and each floor separately.
- **Content catalog seam (v1)**: event types, mob archetypes, trap types and chest tiers come from an `IContentCatalog` interface. In v1 a static in-code catalog backs it. The generator outputs `templateId` and mob references, not just text, so moving the catalog to DB tables later doesn't change the generator.
- **Events and encounters** (wandering monster, patrol, village, settlement, camp, lair, shrine, ruins…) are chosen by weight from biome, mob types, difficulty and later the thimble archetype. Each has a footprint covering several tiles.
  - An occupancy grid guarantees no overlaps.
  - A village or settlement covers at most half of the map area.
  - Not every event type has to appear.
- **Event count**: area-scaled bounds in one `EventBudget` class: `min = clamp(5 + area/1500, 5, 15)` and `max = clamp(5 + area/180, 5, 50)`. The user can override up to **60**, always at least 5. If footprints can't all fit, smaller footprints are tried, then the generator returns a clear error.
- **Spawn point (field)**: at least **5 tiles** (Chebyshev distance) from every event footprint.
- **Labels**: columns A…Z, AA…CV; rows 1…100. A tile reads like `C12`. Each placed item is listed as `{type, name, anchor tile, footprint tiles, notes}`. That covers events, traps, chests and secret entrances, per floor.
- **Exports**:
  - **SVG**: the grid, legend and labels, made server-side for consistency. The frontend can display it or download it.
  - **Image prompt**: a structured text block for a top-down battle map (biome, size, landmark positions by label, mood).
  - **JSON** of the full `RealmDocument`.
  - A **Markdown list** of the placements.

## API (minimal APIs, OpenAPI in .NET 10)
`/api/components` (CRUD + filter by type, rarity, biome, text) · `/api/components/{id}/assign` · `/api/settings` · `/api/players` · `/api/players/{id}/inventory` (GET, POST to self-add when allowed) · `/api/rituals/preview` (resolve slots, map auto-fill, mismatch flag) · `POST /api/rituals` · `/api/realms/{id}` · `/api/realms/{id}/export?format=svg|prompt|json|md`.
Validation uses ProblemDetails. The TS types are generated from OpenAPI with `openapi-typescript`, so the frontend and backend contract stays checked.

## Frontend (React + TS + Vite)
React Router, TanStack Query and **dnd-kit** for drag and drop.
- **Ritual page**: 4 slots plus an inventory panel. Items can be dragged or clicked to select. Buttons: Random and Perform. Map auto-fill and the mismatch warning come from `/rituals/preview`. Manual size and event-count controls sit under an Advanced section.
- **Components (admin) page**: a filterable table, a create/edit form, assign-to-player, and the self-assign toggle.
- **Player page**: the inventory grid, grouped by type with quantities, plus self-add from assignable components.
- **Realm page**: the SVG map with zoom and pan, a floor tabs, a placements list (click to highlight tiles) and export buttons.

## Testing
- **xUnit (Generation)**: invariant tests run over about 200 seeds × sizes × realm kinds. They check that results are deterministic, that rooms are reachable, that nothing overlaps, that the event count stays in range (5–60), that spawn distance is at least 5, that a village is at most half the area, and that there are at most MaxFloors floors. For dungeons they also check: event count per floor stays in budget, dungeon events don't overlap traps or chests, the primary material is the majority on floor 1, material zones meet only through transitions, and the boss room is on the deepest floor. Also golden snapshot tests on 2–3 seeds.
- **xUnit integration**: Testcontainers Postgres covers the ritual transaction (consumables decremented, map added, rollback on a failure injected mid-transaction), two concurrent rituals racing for the last thread (expect one success and one 409), and idempotency-key replay.
- **Vitest + React Testing Library**: slot auto-fill logic, random selection and inventory filtering.
- **Playwright**: on docker compose: pick a player, run Random, Perform, check the map is in inventory, the realm page renders the SVG, and an export downloads.

## CI/CD (GitHub Actions, free)
- `ci.yml` (PRs and main): `dotnet build/test` (Testcontainers works on ubuntu runners), plus `npm ci && lint && vitest && build`, with NuGet and npm caching.
- `e2e.yml`: `docker compose --profile full up` then Playwright. Reports are uploaded as artifacts.
- `release.yml` (on main/tags): build multi-stage Docker images and push them to **GHCR**.
- Dependabot, branch protection on main, and a README badge.

## Milestones (each one is a PR-sized portfolio slice)
1. **Scaffold**: git init, solution and projects, the Vite app, docker-compose Postgres, `ci.yml`, CLAUDE.md, README, first ADR.
2. **Generation library**: RNG, field generation, event placement, labels, SVG and prompt export, invariant tests. A tiny CLI or test dumps sample SVGs.
3. **Dungeons**: irregular rooms, connectivity, floors, the host structure and `DungeonTheme` material zones with transitions, dungeon events (including a boss room on the deepest floor), traps, chests, secrets, field-with-dungeon linking.
4. **Persistence and APIs**: EF models, migrations, seeding, Catalog and Inventory endpoints, integration tests.
5. **Ritual transaction**: preview, perform, idempotency, concurrency, map creation, mismatch danger.
6. **Frontend pages**: Ritual (dnd-kit), Components, Player, Realm, with Vitest.
   - **6a. M6 follow-ups** (feedback after trying M6, done as four small PRs):
     - **Map recipe snapshot.** A map stores a copy of its recipe: realm kind, floors, biome, element, mob tags and difficulty, plus the threat. A component's recipe fields lock once any map uses it, so admins clone the component to make a variant. Before this, editing a component silently re-shaped every map that used it.
     - **Naming.** A component's name ends with a word allowed for its type (Coating: Wax, Pitch, Lacquer…). New maps are named `{needle} {thread} {coating} {Biome} {Kind} Map`, with the literal type word stripped.
     - **Realms list.** Shows the map name, the components used and a **Mirror** badge.
     - **UI polish.** Placements list entry points first. Component forms open as modals, with Clone and Randomize.
     - **Player maps.** Per-item notes, and a map details view (seed, kind, threat, mobs, potential loot, resource nodes) composed from module contracts (ADR 0006).
     - **GM Quick Weave.** Generate a realm from the whole catalog, with no inventory checks and nothing consumed. Components are picked by hand or randomly within limits (rarity set, tier range, biome, kind). It records an unowned, reusable map that can then be assigned to players.
   - **6b. Feedback round 2** (two PRs):
     - **UI.** The Image prompt opens a window showing the text, with Copy to clipboard and Download prompt. An About page explains the project's goal. Long component names no longer misalign the table's row borders.
     - **Settlement population and structures.** Settlement events (villages, outposts, underground settlements) get a population level: Abandoned, Sparse, Modest, Bustling or Overcrowded. Mob counts scale with the settlement's footprint and population instead of fixed slot counts, so a large village is no longer guarded by 3 mobs. Field settlements can contain structures matched to their inhabitants (huts, training pits, farms, wells…), with a toggle to leave them out. Bumps `GeneratorLimits.Version`.
7. **E2E and release**: Playwright flow, Dockerfiles, GHCR pipeline.
8. **Objectives and map rules** (Notion: "Solo/GM tool" ideas). Domain changes are cheaper in the monolith, so this comes before the split.
   - **Done in four PRs:** 8a objectives (ADR 0007), 8b needle base types, attunement and Cartographer status, 8c completion records the map (ADR 0008), and 8d per-map flags (ADR 0009). Mobs are still resolved while events are placed, on their own streams. ADR 0007 explains why that waits.
   - **Objectives.** Each seed has 1–3 objectives, and completing any one completes the run.
     - The pool is the objective hooks of the *placed events* (for example `prison` → Free the captive, `treasure-vault` → Recover the relic, `boss-chamber` → Defeat the guardian), plus realm-wide objectives (Clear the realm, Chart every floor).
     - They're picked on their own `Fork("objectives")` stream.
     - Each objective references its event, so the realm page can highlight it.
     - A GM can pin an objective manually. The pin is stored on the realm, not in the map recipe.
     - Objectives are recorded per map, so later edits leave maps that players already hold unchanged.
     - Bumps `GeneratorLimits.Version`.
   - **Generation order:** layout → events (with the thimble bias, Phase 3) → objectives from the placed events → mobs and encounters.
   - **Map recording.** Manual completion replaces the automatic map grant. Recording a map requires **Cartographer** status, from either a trained player skill or a needle boon.
   - **Base needle type and attunement.** Recipes match a needle by its base type (for example any Beginner's Needle), not by instance id. A player has one *attuned* needle, which supplies abilities during an adventure. It's separate from the needle used for weaving.
   - **Per-map flags.** *Map Required* (no access without the map), *Components Must Match* (no mirrors) and *Unique* (can't be shared). A mirror (off-recipe weave) keeps the layout and rerolls events and objectives, and the realm sheet notes that its objectives differ.
   - **8e. GM first** (feedback after trying M8, ADR 0010). Realm Weaver is a GM tool first:
     - The same ingredients reopen the same realm, and maps are open unless the GM seals them (*Map required*).
     - The GM completes a run (optional objective) and hands its map to chosen players in one transaction.
     - Cartographer status is parked until player sessions exist. Attunement stays.
     - The navigation leads with GM pages; Ritual and Player are a *Player preview*.
     - The catalog no longer crashes on maps whose stored JSON lacks objectives.
   - **8f. GM feedback round** (ADR 0011):
     - Completions repeat: any party can complete a realm again, and only newcomers receive the map. A collapsible *Player completion* list shows everyone who has completed an objective, with the first party marked.
     - Player and GM map views: players see kinds of creatures and loot plus rule tags with hover help; the GM sees counts, locations and objective locations, from the realm page and the catalog (click a component's name).
     - Sortable catalog columns; tables and lists fill the window with the pager below; player search wherever players are picked.
     - Clones must differ from their template. Quick Weave leaves structures out by default and can suggest structure ideas instead.
   - **8g. Map details polish** (ADR 0011):
     - Settlements roll a wealth (Destitute to Opulent; generator 0.6.0). The GM's map details list each settlement with its population and wealth, instead of how settlements were set up. Wealth also shows on the realm page, the placement sheet and the image prompt.
     - Every modal has a × in the corner, and the catalog's Map details tab has a Close button.
     - Map details opened from a realm page link on only for a mirror, to the realm it mirrors.
   - **8h. The realm's Objectives region** (ADR 0011):
     - One collapsible *Objectives* card holds three folds: the objective list and pin, *Complete an objective (GM)* and *Player completion*.
     - The GM picks players from a paged table (10 a page, `GET /api/realms/{id}/roster`) showing each player's completions here and whether they hold the map. Players who completed it and hold the map are hidden unless asked for, and the weaver starts selected.
     - From the table the GM can complete an objective, or *Assign map* without recording a completion.
     - The objective list names each objective's event (E4, plus the floor when there are several). Placements can be hidden so the map uses the full width, and quiet buttons look like buttons.
   - **8i. Navigation, roles, brand and the player preview** (ADR 0012; PRs #57–#60, #63 and round 3):
     - A left rail on desktop (icons, or pinned open with labels) and, on phones, a bottom tab bar with sheets, a menu drawer and bars that hide on scroll. On/off settings are switches.
     - The Player page's Supplies modal. The Realms list has role tabs (GM: All, Quick Weave, Player-made; player: Woven, Assigned, Completed), search and filters (kind, biome, mirrors, map rules), card tags, "Woven by …" and each map's mirrors folded under their original (#159).
     - The realm page: completion icons, a sticky Placements panel (a bottom sheet on phones), paged completion history, each player's attuned needle recorded on their completion (ADR 0008 amended), and a map that stops panning at its edges.
     - Round 3: a read-only Components page for players, as much as the GM shares (nothing, what they've held, or everything), with map rule tags for both roles; rituals suggest settlement structures instead of placing them; Placements tags events that carry an objective (GM only; the maintainer's piece for 8i).
     - A back-to-top button, a footer, short-screen layouts and folding filters.
   - **8j. GM polish and settlements** (ADR 0011 amended; four PRs, before Milestone 9):
     - The side rail no longer bounces or stutters as the footer scrolls into view: it runs down beside the footer, so nothing on it changes while scrolling. The Objectives folds explain themselves with a reusable help toggle (the maintainer's piece for 8j).
     - **Settlements and structures** (generator 0.7.0): field settlements always get their buildings placed, and whether a map shows them is a view. The realm page's *Show structures* switch drives the map and every export (SVG, image prompt, Markdown, JSON), and Placements list the buildings by kind with a count. Quick Weave chooses whether a realm has settlements: rolled, none, or at least one anywhere or on the field.
     - **A marker-free player SVG:** a player holding a map sees terrain and grid without markers, objective locations, seed or the placement legend.
     - **The Quick Weave form:** Roll and Weave come first, with everything that steers the roll folded into *Advanced options* (General, then a fold per component, each title summing up what's set). Each limit sits under its slot (tier under Needle; biome and element under Thread; realm kind and monster type under Coating; size in tiles and settlements under Map), with "any" when nothing is chosen. Each slot is one box to search and pick (a Downshift combobox) with a short summary per option, and size limits come from the API. Monster types show capitalized.
     - *Later:* a component details card (hover or tap) for Quick Weave, the catalog and the rolled list, alongside Milestone 10's Codex pages.
     - **Players discard consumables** from the Player page. Giving items to someone else belongs to the Campaign Manager.
9. **Phase 2, microservices**: split the system into `catalog`, `inventory`, `ritual` and `realm` services. Each service has its own Postgres database (a database per service in a single container, to keep it light).
   - A **YARP** gateway sits in front, with **RabbitMQ** in compose.
   - **Wolverine** (MIT-licensed; MassTransit v9 is now commercial) provides the **transactional outbox and inbox**.
   - An orchestrated **saga** in the ritual service runs: Reserve consumables, then Generate realm, then Create map (when the ritual makes a new one), then Store realm, then Commit reservation. Compensation steps release the reservation and delete the orphan map.
     - The ritual doesn't grant the map. That happens when the GM completes a run or assigns the map (ADR 0005, ADR 0008), so completion is a separate workflow: Record completion, then Grant map to each recipient.
     - Start with the ritual saga alone, plus a failure-injection test, before splitting the completion flow.
   - **OpenTelemetry** sends traces to the free Aspire Dashboard container.
   - Tests for failure injection in the saga, with ADRs comparing it to the Phase 1 ACID version.
   - **How it's built.** Change one thing per PR: observability first, then the saga *in-process*, then move code into services. Extraction then changes *where* code runs, not *how* it behaves. Before the first PR, main is tagged `phase-1`, and the services replace the monolith host (one codebase; the comparison ADR points at the tag). Local dev runs through a .NET Aspire AppHost; docker compose stays for CI, e2e and the release images.
   - **PRs** (planned 2026-12-02):
     - **9a. Observability baseline.** `RealmWeaver.ServiceDefaults` (OpenTelemetry traces, metrics and logs, structured logging, health checks, resilience) and `RealmWeaver.AppHost` (Postgres, the API, the Vite app and the dashboard); an `aspire-dashboard` service in compose.
     - **9b. Contracts and boundary tests.** A `RealmWeaver.<Module>.Contracts` project per module (DTOs, read interfaces and message records), interfaces split into reads and commands, and `ArchitectureTests` rules that a module references only other modules' `.Contracts` and Infrastructure references no module.
     - **9c. Wolverine, RabbitMQ and the outbox, in-process.** Opens with a spike on several DbContexts sharing one database. The first real message, `MapFlagsChanged`, fills a unique-guard table in Inventory, which closes the window ADR 0009 accepts today (amend it).
     - **9d. Async ritual API.** `POST /api/rituals` validates synchronously, stores a `Pending` ritual that claims the idempotency key and returns 202; `GET /api/rituals/{id}` reports `status` and `failureCode`. The Ritual page polls with backoff (1 s to 5 s, giving up after 60 s with a "still working" state). Amends ADR 0005.
     - **9e. The ritual saga, in-process.** A Wolverine saga with a `reservations` table in Inventory and a test-only failure injector. The ritual's `UnitOfWork` path goes.
     - **9f. YARP gateway** in front of the monolith; Vite, nginx and the AppHost point at it. OpenAPI becomes a document per host plus a merge test, so `npm run api:types` doesn't change.
     - **9g. Extract the catalog service** (its own database and typed client; map details move with it). Quick Weave becomes idempotent PUT map, then PUT realm, with an outbox `DeleteMap` on failure, so it needs no saga. `release.yml` builds every image from one parameterised Dockerfile.
     - **9h. Extract the ritual service** (saga, Quick Weave, preview). `RunCompletionService` moves into Realms.
     - **9i. The completion workflow.** Realms records the completion and publishes `GrantMap` per recipient through the outbox; a failed grant becomes a reason on that player's entry (forward recovery, ADR 0011). Amends ADR 0008.
     - **9j. Split Inventory and Realms.** `UnitOfWork` and the monolith host go. ADR 0013 compares `phase-1` with Phase 2: code size, failure modes, latency from traces, and test complexity.
   - **Acceptance criteria for the distributed parts** (each tested in the PR named):

     | Criterion | PR | Test |
     |---|---|---|
     | Duplicate delivery and idempotent handlers | 9c, 9e | Redeliver every message; state is unchanged. |
     | Outbox recovery | 9c | Kill the process after commit and before send; the message is delivered on restart. |
     | Broker outage | 9c, 9g | Stop RabbitMQ; the outbox holds messages and drains when it returns; the API stays up. |
     | Compensation per step | 9e | Fail at each step; inventory is restored, the map deleted, no realm exists. |
     | Saga timeout | 9e | A scheduled timeout compensates; the ritual ends `Failed(timeout)`. |
     | Out-of-order and late replies | 9e | A reply after a timeout or compensation is ignored, based on saga state. |
     | Bounded retries and dead letters | 9c | Retry with cooldown three times, then dead-letter; a poison-message test. |
     | Service failure through the gateway | 9g–9j | A downstream outage returns a 503 problem response within the resilience timeout. |
     | Eventual consistency in the UI | 9d, 9i | Pending and failed ritual states, bounded polling, roster refresh, "grant pending" reasons. |
     | Data boundaries on a shared Postgres server | 9g–9j | A database and a database login per service, each granted only its own database. |

     The ritual idempotency key and the `xmin` checks already exist; the saga reuses them as its correlation and deduplication keys.
   - **Hands-on pairs.** For each technology, an agent builds one example and explains it, then the maintainer builds an equivalent piece with a guide. Each technology gets a page in [`docs/learning/`](learning/README.md) in the PR that introduces it.

     | Technology | Agent demonstrates | Maintainer builds | When |
     |---|---|---|---|
     | Docker and Compose | the demo compose file | the staging compose (limits, logging, health checks) | D1 |
     | Linux, SSH, networking | the step-by-step guide | the VM setup by hand | D1 |
     | React | — | the demo banner, then the rarity and kind tokens | D2, UI-1 |
     | GitHub Actions | the `deploy-staging` job | the `promote-demo` job | D3 |
     | k6 | the browsing scenario, the limits and the memory check | the Quick Weave and burst scenarios | the load-test gate |
     | OpenTelemetry | ServiceDefaults | a custom span on realm generation, then a "slow ritual" troubleshooting exercise | 9a and after |
     | Wolverine | the `MapFlagsChanged` handler and its idempotency test | the idempotent `ReleaseReservation` handler | 9c, 9e |
     | Saga and failure injection | the saga and the Reserve-step failure test | the StoreRealm failure test and the timeout test | 9e |
     | Azure Bicep | the Container Apps environment and the API | the web and Postgres modules, and fixing a deliberately broken deploy | Azure sprint |
     | Terraform | an example on a micro instance | the network and VM, and importing the A1 | D4 |
     | YARP | the gateway and the catalog route | the ritual route (9h) and the core routes (9j) | 9f–9j |
   - **Deployment track** ([ADR 0014](adr/0014-hosting-and-environments.md), [ADR 0015](adr/0015-public-demo-mode.md), [deploy guide](deploy/README.md)). A public demo runs while the split happens, on a strict $0 infrastructure budget (the domain `realmweavernexus.com` is the only spend). Users keep a stable release while `main` moves on staging.
     - **D1. First manual deploy** (after 9a): Cloudflare DNS for the domain, an Oracle Always Free VM, Tailscale for admin access, staging and demo compose projects with resource and log limits, and a tested backup restore. Done by hand first, so the automation later is understood.
     - **D2. Demo mode**: a shared world with a generated player per visitor (every request acting as a player uses the session's player, and players come only from sessions), server-side blocks on catalog edits and settings, rate and concurrency limits, a pause switch, a nightly reset and a banner. `DemoMode` is off by default, so no PR changes local development or the existing tests. Order: D2a, then D2b, D2c and D2d in any order, a rehearsal on staging, then the demo (still behind the Access invite list). Rehearsed on staging 2026-12-08 and on the demo since 2026-12-09 ([results](deploy/README.md#d2-results)).
       - **D2a. Visitor sessions** (Claude, done): the `DemoMode` options (`Enabled`, `Paused`, `ResetTimeUtc`, `FeedbackUrl`, `DataProtectionKeysPath`); `GET /api/demo`, whose first call sets a signed `__Host-` cookie (HttpOnly, Secure, SameSite=Lax, ending at the reset) and creates a player named like "Wanderer Amber Fox" with the starter kit; the demo rules for every endpoint, by name, in `Api/Demo/DemoRules.cs` (a test fails when an endpoint has none, and an unlisted write is refused); and, in the frontend, `useDemoStatus()`, the session's player in place of the picker, and the catalog edit controls disabled with a one-line reason.
       - **D2b. Limits and the pause switch** (Claude, done): ASP.NET Core rate limiting (per-session writes falling back to the client IP, global writes, a concurrency limiter of 2 with a short queue on Quick Weave, rituals and previews; 429 with `Retry-After`); size caps in request validation and Kestrel's `MaxRequestBodySize`, never by changing `GeneratorLimits` (ADR 0002); new visitors per IP per hour and a total cap, after which a new visitor gets no player (sharing an existing one was dropped on 2026-12-09, ADR 0015); the real client IP from `CF-Connecting-IP`, trusted only from the web container; and `DemoMode:Paused` making every write a 503 while reads work.
       - **D2c. The nightly reset and the VM's settings** (Claude, done): `DemoMode` on in `deploy/compose.demo.yml` with a Data Protection keys volume, a pinned network subnet listed in `DemoMode:TrustedProxyNetworks` (so the API trusts `CF-Connecting-IP` only from the web container) (commented out on staging, for a rehearsal); `deploy/demo-reset/`, a script and systemd timer at **09:00 UTC** (3 am CST, 4 am CDT) that pauses, waits for in-flight work, runs `down -v` and `up -d --wait`; a "Demo feedback" issue form; the deploy guide's D2 runbook and launch checklist ticks.
       - **D2d. The demo banner** (the maintainer, done): from [`docs/learning/react-demo-banner.md`](learning/react-demo-banner.md), using `useDemoStatus()`. Its look and copy are the maintainer's; Claude and Codex may critique.
     - **Invite period**, then **public launch** once every mandatory safeguard in the deploy guide's launch checklist is done and the load-test gate passes.
     - **D3. Continuous delivery**: one push-to-`main` pipeline (test, then publish images, then deploy staging, linked by `needs:`), and promotion of the staging image digest to the demo after the maintainer's approval. Part 1, the pipeline (Claude, #124, done); part 2, `deploy-staging` with rollback (Claude, #127, done; both drills passed 2026-12-15); then `promote-demo` (the maintainer, from [`github-actions.md`](learning/github-actions.md#6-your-piece-promote-demo); #130, done, first promotion 2026-12-15). **D3 is complete.**
     - **D4. Terraform and recovery** (after the Azure sprint): practised on throwaway micro instances, then the hand-built VM imported with `prevent_destroy`, then a timed rebuild drill.
     - **Cloud sprints**, each prepared before its trial starts and torn down after: **Azure** on the monolith, between 9e and D4 (30-day free credit); **AWS** on the services stack, after Milestone 9 (free plan).
   - **UI track** (from the [design review](design/ui-review-2026-12/index.html); settled decisions in [DESIGN.md](../DESIGN.md)): **UI-1 foundations** after D2 (radius, type, elevation, `--display` and `--link` tokens, a realm-heading size, contrast rules with a test, and the empty Map slot copy fix; the maintainer adds themed rarity and kind tokens) and **UI-2 the realm page layout**, moved forward from before 9f to now (agreed 2026-12-24, from feedback on the demo; the [plan](design/realm-map-viewer-plan.md) is built as PRs 0–6 and includes Milestone 10's ritual, landing and Quick Weave polish) (the map fills the first screen; a two-line header that keeps the full name minus "Map" and the components line; a toolbar row with the area tabs and, on the right, **Objectives (n)** and **Placements** toggles for the side panel (a drawer on phones); objectives complete in place, with no ring; zoom keeps Reset view and the scale; Export is grouped by scope; phone acceptance criteria from the [independent review](design/ui-review-2026-12/index.html#revised)).
   - **Realms list** (agreed 2026-12-10; [plan](design/realms-list-plan.md)): after UI-1's tokens and before the public launch, generated names for new maps, then the new cards and page scrolling. D3 doesn't wait for it. Map thumbnails come later.
   - **Order:** 9a → D1 → D2 → invite period → UI-1 → Realms list and D3 → public launch → UI-2 → 9b–9e → Azure sprint → D4 → 9f–9j → AWS sprint.
   - **Out of scope for M9:** Redis, Prometheus and Grafana, Ansible, Kubernetes, full authentication, and paid services.
   - **Player sessions are a separate client.** Logins, parties, a shared ritual view, player-run completion and trading belong to a future session/VTT project that consumes these services. It is the split's first external consumer, and it shouldn't shape the generator's core (ADR 0010).
   - **That client is the Campaign Manager**, its own repo, built after the split. It practises authentication and role-based access (GM and player roles), its own Postgres database and migrations, and calling an external API: campaign maps and realms come from Realm Weaver. Features: campaigns, characters and inventories, NPCs, quest tracking, session notes and encounter history. Optional AI (NPC personalities, session-note summaries, quest hooks) sits behind a feature flag with the user's own key, so the app stays free to run.
10. **Content tables** (a later phase, which could become its own `content` service): this moves `IContentCatalog` to Postgres, with admin UI pages that work like the Components page.
   - **Codex grows Monsters and Abilities pages** next to Components (the Codex navigation group already exists, with no empty placeholders until these land).
   - **UI polish from the design review**, alongside 8j's component details card, built on M9's UI-1 tokens. The ritual thread, the landing page's map and the Quick Weave recipe card moved forward with UI-2 (Milestone 9). Left here: list columns instead of pills with a row actions menu (Components only: Realms gets cards in Milestone 9's Realms list).
   - **Name word lists** move to content tables with the rest, editable by the GM. Names are saved when a map is made, so editing a list renames nothing.
   - `AbilityTemplate`: name, **category**, **reach** (self, ally, foe, area, realm), effect text (your own) and minimum tier.
     - Needle abilities become a multi-select of ability ids, grouped by category.
     - Fourteen starting categories: Restoration, Support, Assault, Protection, Survival, Provocation, Control, Traversal, Surveying, Foresight, Hazards, Influence, Lore, Stealth.
   - `RoleTemplate`: a primary category (names the role and grants a signature ability), secondary categories, one built-in **boon**, and tier → ability count.
     - Tier → ability count: tiers 1–3 = 2, 4–6 = 3, 7–9 = 4, 10 = 5.
     - Rarity sets the total ability slots. A role locks some of them and the rest are modular.
     - **Boons** are passive (Cartographer status, friendly NPCs, trap sense…). A role's boon takes no slot. A needle without a role may take one boon at the cost of a slot. There's a maximum of one boon per needle, and it never stacks with a trained skill.
   - `LevelProfile`: name, level range and tier bands → level ranges. The internal 1–10 difficulty tier stays the generator input, and profiles translate it for display and for "levels x–y" filters. One default profile is seeded (10 levels, bands 1–3 / 4–6 / 7–9 / 10). Other systems are user-entered, and no third-party system data is shipped.
   - **Numbers tuning.** A `--report` mode on `tools/RealmWeaver.Cli` generates N realms per tier and prints distributions (events, mobs per event, threat, chests) for review before any balancing change.
   - `EventTemplate` also carries **objective hooks** and, from Phase 3, **archetype tags**.
   - **Lootable flags** on components. Drop chance comes from mob, biome or element, creature strength and component rarity. Across components, rarity mainly drives drop rates and loot or resource quality, not structure.
   - **Puzzles**, a nice-to-have: a `Puzzle` event category.
     - The generator places the structure: a gated room or door, plus key-item rooms reachable before the gate.
     - It suggests a type: pedestal/collect, rotate pillars, riddle door, pressure plates or sequence.
     - The GM supplies the riddle and solution. Each puzzle has a "Solve the …" objective hook and is tagged Scholar.
   - `MobTemplate`: name, tags (biome, element, mob type, environment field/dungeon/material), tier/CR, role (minion, brute, skirmisher, caster, boss) and a **stat block reference**. Stat blocks are your own JSON documents, entered by you. No copied DC20 or other licensed text.
   - `EventTemplate`: type, allowed environments and materials, footprint rules (min/max size, room count), mob slots (role × count range), and loot/trap hooks.
   - `DifficultyTemplate`: modifiers such as Elite, Champion, Swarm or Enraged (HP/damage/count multipliers, extra abilities). They're applied from the needle tier and the mismatch `DangerModifier`.
   - `TrapTemplate`, `LootTable` / `ChestTier`.
   - The realm stores resolved references (`eventTemplateId`, `mobTemplateIds`, applied difficulty templates). The Realm page can then show which stat blocks to pull and which templates to apply.
   - The generator version goes up. Older realms keep their stored snapshot.
11. **Phase 3 (optional)**: Thimbles. Also a configurable max floors and auth (ASP.NET Identity or Keycloak in Docker), which the hosted demo then adopts (Milestone 9 runs it without logins, ADR 0015).
   - **Thimble** is a fifth, optional, *consumed* component.
     - Launch archetypes: Explorer, Hunter, Vanguard, Diplomat and Scholar. Then Delver, Merchant and Guardian. Infiltrator waits for stealth and trap content.
     - Event templates carry archetype tags (many-to-many). A Thimble guarantees one tagged event and boosts tagged templates by about 3×, on its own `Fork("thimble")` stream.
     - It shapes objectives only *through* those events.
     - Rarity raises loot and resource quality inside the tagged events. It never affects the boss.
     - The Thimble is part of the map recipe, so weaving without it makes a mirror.
   - **Settlement wealth and settlement realms** (Notion: "Settlement Wealth and Population — Refined").
     - Each settlement records Population, Wealth, Specialty and an optional Condition.
     - Wealth levels 0–5 (Destitute, Impoverished, Struggling, Stable, Prosperous, Affluent), each capping the rarity of stock for sale. Population and wealth are independent axes.
     - The highest component rarity caps wealth. A rare **hidden hoard** roll covers the abandoned-but-legendary case, and only high-rarity components or a Merchant's Thimble raise its chance.
     - The **Merchant's Thimble** strongly boosts settlement and trade events and nudges wealth up, but is never required: settlements still appear naturally in fields and dungeons.
     - **Settlement focus.** A settlement realm is a focus (Wilderness or Settlement) layered on the existing kinds, not a fourth kind: a field town, an underground city, or a town above catacombs. This reuses the terrain and dungeon generators.
     - Guild realms, possibly from a non-consumable guild Thimble that always produces a settlement. Structures inside dungeon settlements, as a purpose for each settlement room (forge, barracks, shrine) rather than buildings drawn inside rooms.
   - **Later (Phase 3+):**
     - Needle durability and the economy (stack, craft, trade, sell, Needle drops from strong creatures and mirror realms).
     - Shared Thread (party telepathy, status, direction, then guilds), party completion and map sharing, and guild realm maps (no mobs; special components that aren't consumed).
     - VTT exports: a PNG render, wall and door geometry from rooms and impassable tiles, and a common VTT interchange format and/or Foundry scene JSON with events as notes. To keep this possible, `RealmDocument` geometry stays complete.
     - A **hex grid** option for fields, alongside squares.
     - A **dice roller** for the GM (and later the Campaign Manager), seeded and logged per session.
     - **User-supplied imports**: the GM's own monster lists, abilities and stat blocks (JSON or CSV) into the content tables, validated and kept private. No third-party system data is shipped.
   - **Tools, editing and distribution** (no paid services):
     - **Generated map names.** A short seeded name from word and syllable tables ("Hollowmere", "The Gnawed Steppe"), with today's component-based name kept as a subtitle. No AI, so it's free and deterministic. *(Moved up to Milestone 9's Realms list.)*
     - **AI agents as callers.** A local MCP server (`tools/RealmWeaver.Mcp`, the official C# MCP SDK over stdio) wraps the pure generator with tools such as `generate_realm`, `export_prompt` and `export_svg`. It runs on the user's machine, so there's no per-call cost. Ships as a `dotnet tool`.
     - **Map edits.** Edit the realm document, not pixels: move or reroll one event, repaint terrain, or lock parts and reroll the rest, then re-render. It stays deterministic (edits stored as a list on the realm). AI image edits (inpainting by tile mask) could come later with a local model or the user's own key.
     - **Distribution, in tiers.** A browser-only generator (WASM or a static site, nothing to expose). GHCR images plus docker compose for self-hosting (milestone 7). The CLI and MCP server as `dotnet tool`s. A hosted demo (from Milestone 9, ADR 0015), later with auth.

Design notes for these ideas live in the Notion pages "Thimbles, Needle Roles and Objectives — Refined" and "Random unfiltered thoughts — Solo/GM Tool and Multiplayer Ideas".

## Related portfolio ideas that reuse this core (brief)
- **Tower-defense prototype**: reuse the field generator for lanes and paths. A wave-simulation service teaches background workers and deterministic simulation tests.
- **Deckbuilder rules service**: cards and runs stored with **event sourcing** (Marten on Postgres, free). Turns can be replayed from the event log.
- **Grid-tactics encounter builder**: places your own creature statblocks onto a realm map. It keeps rules generic and doesn't copy DC20 or other licensed text.

## Learning-plan coverage
How the milestones line up with the maintainer's skills plan (a 5-project, 5-phase portfolio plan), so the gaps stay visible:
- **Done:** procedural map and dungeon generator (plan project 1), deterministic generation, a modular monolith with module-owned data, ACID transactions, `xmin` optimistic concurrency, idempotency keys, xUnit, Testcontainers, Vitest, Playwright, Docker images and CI/CD to GHCR, and liveness and readiness health checks (`/health/live`, `/health/ready`, with `/health` kept as an alias for ready).
- **Milestone 9:** service extraction, RabbitMQ, transactional outbox and inbox, saga with compensation, OpenTelemetry tracing and structured logging, an API gateway, and local orchestration with Aspire.
- **Milestone 9 deployment track:** Linux, SSH and networking on a free VM, continuous delivery with environments and approvals, immutable image promotion, Terraform, backups and recovery, and time-boxed Azure and AWS sprints.
- **Campaign Manager (plan project 4):** auth and RBAC, API security, an external API integration, optional AI.
- **Not scheduled yet:** Redis caching. The plan's tactical combat and tower-defense projects (2 and 3) are covered by the related portfolio ideas above.

## Verification
- `dotnet test` passes, including the generation invariants and the Testcontainers ritual tests.
- `npm run test` and `npm run build` pass in `src/frontend`.
- `docker compose --profile full up`, then open the web app. Follow the flow: starter inventory shown → Random → Perform → new map in the Components catalog → realm SVG renders with labels and placements → SVG and prompt exports download → the GM completes an objective and the map appears in the player's inventory. Reselect the same N/T/C and the map auto-fills. Swap a thread and the mismatch warning appears with a higher danger level.
- `npx playwright test` runs green locally. All three GitHub workflows pass on the first PR once the repo is pushed.
