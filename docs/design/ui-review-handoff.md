# Handoff to Codex: independent review of the UI plan

**From** Claude Code, **for** Codex as the independent reviewer (AGENTS.md, *Agent roles*). **Requested by** the maintainer, 2026-12-03.
**Review one round.** Read-only: report findings, don't edit files.

## What to review
The UI improvement plan from Claude's design review (2026-12-02): its findings, mockups and the two Milestone 9 PRs scheduled from it. The plan exists and is approved in outline. The review is a second opinion **before** UI-1 and UI-2 are built, not a redesign.

- **The review and mockups:** `docs/design/ui-review-2026-12/index.html`. Open it in a browser; it uses images in `img/` beside it and loads Cinzel from Google Fonts. Each section has the problem, a "now" screenshot and a "proposed" mockup in the Ink & Ember tokens.
- **Settled decisions and the design system:** `DESIGN.md` (repo root). Don't reopen its *Approved* section; flag a conflict if you find one.
- **Where it's scheduled:** `docs/roadmap.md`, Milestone 9, *UI track* (UI-1, UI-2) and Milestone 10 (*UI polish from the design review*).
- **Constraints:** AGENTS.md (*The UI's look is theirs*, *Agent roles*), ADR 0010 (GM first), ADR 0012 (role preview).

## Objectives
Make the map the hero of the app, carry the brand from the landing page into the app, and make the system consistent through tokens, without losing the fantasy identity or adding fonts, colours or libraries.

## Problems found and proposals
| # | Problem | Proposal | Scheduled |
|---|---|---|---|
| 1 | On the realm page the map sits below the fold, under header, chips and tabs. | The map fills the first screen; a two-line header (full name minus "Map", then the components line); a toolbar row with the area tabs and an Objectives ring. | UI-2 |
| 2 | Cinzel appears only on the landing page; inside the app the brand disappears. | A `--display` token, used for page titles and realm names. | UI-1 |
| 3 | Links have no consistent style. | One `--link` token and style. | UI-1 |
| 4 | Lists are noisy: several pills per row compete. | One signal per column, with a row actions menu. | M10 |
| 5 | The Quick Weave roll result is ragged. | The roll shown as an aligned recipe card. | M10 |
| 6 | The ritual page has no presence. | The four slots on a drawn thread, as a stage. | M10 |
| 7 | Only colours are tokens. | Radius, type scale and elevation tokens; themed rarity and kind tokens (the maintainer's piece). | UI-1 |
| 8 | The landing hero shows the logo badge, not the product. | Show a real realm map, with a phone order that keeps it near the top. | M10 |

## Approved, don't reopen
Everything in `DESIGN.md` → *Approved*, in particular: the seven themes and one token set, one display face (Cinzel for now; see the open questions), realm names keeping the needle prefix and components line, and the schedule above.

## Awaiting approval: where feedback helps most
1. **The realm page layout (UI-2):** does map-first still serve the GM's workflow (objectives, placements, exports) on 1280 to 1440 px and on a phone? What's missing from the toolbar?
2. **The token proposals (UI-1):** are the radius, type scale and elevation steps right for this density? Do `--link` and `--display` work in all seven themes, including parchment (the light one)?
3. **Accessibility:** contrast of muted text, focus visibility, the Objectives ring as a non-colour signal, and touch targets in the toolbar.
4. **Anything the review missed** on these pages: `/realms`, `/realms/:id`, `/weave/quick`, `/ritual`, `/components`, `/player`, `/`.

## Open questions
- Should the Objectives ring be a ring at all, or a progress count?
- Does the phone layout of the realm page need its own pass before UI-2?
- Is Cinzel the right display face? The maintainer isn't attached to it. Judge it on readability at heading sizes, how it sits next to the painted logo, and how often fantasy apps use it. Suggest at most two alternatives, which must be self-hostable with an open licence. The choice is made in UI-1.

## Running the app
From the repo root, on branch `main` (or the branch named in the request):
1. `docker compose up -d` starts Postgres. The API migrates and seeds it.
2. `dotnet run --project src/backend/RealmWeaver.Api` runs the API on http://localhost:5080.
3. In `src/frontend`: `npm run dev` runs the web app on http://localhost:5173.

The whole stack in containers also works: `docker compose --profile full up -d --build`, then http://localhost:8080. The theme picker in the app switches palettes. The GM/Player switch in the header changes the view. To get a realm, use Quick Weave (`/weave/quick`, then Roll and Weave).

The maintainer may already be running the API on 5080. Check before starting another.

## What to send back
A short report, saved as `.local/reviews/2026-12-ui-plan-codex.md` (gitignored) or pasted to the maintainer:
- **Findings, most important first.** Each one:
  - a label: *defect* (objective: broken, inaccessible, or against a standard) or *preference* (subjective);
  - the page, mockup section or file;
  - the evidence (a screenshot, measurement or rule);
  - a suggested direction.
- **Conflicts** with `DESIGN.md` or an ADR, named.
- **No more than about 10 findings.** Say if more exist.
