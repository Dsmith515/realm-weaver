# UI-1 verification handoff

**From** Claude Code, **for** Codex. **Branch** `ui-1-foundations`, built on `f22c8b9`; verify the PR's head commit.
Plan: the *Revised* table in [the design review](ui-review-2026-12/index.html#revised). Settled decisions: [`DESIGN.md`](../../DESIGN.md).

## What changed
| Area | Change | Files (`src/frontend/src/`) |
|---|---|---|
| Tokens | Four radii, six type steps, two shadows, `--display`, `--link`, `--field-border`; existing values mapped to the nearest step | `index.css`, `pages.css`, `nav.css` |
| Headings | Page titles in Cinzel at 28–32 px (the maintainer trimmed the planned 40); a realm's name at 20–28 px | `pages.css`, `RealmPages.tsx`, `RealmBriefing.tsx` |
| Links | The second accent's text colour, with an underline on hover and focus (the maintainer's choice over the planned resting underline); component names match, and a link inside a sentence stays underlined | `index.css`, `pages.css` |
| Fields (maintainer's request, 2026-12-10) | 1.5 px brighter border; selects draw their own arrow, which turns accent on hover; disabled fields at half opacity; focus colours and thickens a field's own border instead of adding a ring | `pages.css` |
| Quick Weave options (maintainer's request) | General and Components start open; each slot stays folded, with a line saying what it sets | `gm/QuickWeavePage.tsx`, `e2e/quick-weave.spec.ts` |
| Mirrors list (maintainer's request) | An original realm with mirrors gets a Mirrors (n) button beside Map details; its dialog lists each by the components swapped in. GM view only; no API change | `realms/RealmMirrors.tsx`, `RealmPages.tsx`, `queries.ts` |
| Player toggle contrast | `--on-accent-2` is near-black in Arcana and Arcane (was white, 3.77:1); the maintainer approved it | `index.css`, `docs/design/palettes.json` |
| Map slot copy | Promises a new map only when the preview can be performed; the line beside Perform does the same | `RitualSlots.tsx`, `RitualPage.tsx` |
| Contrast test | Text and edges in all seven themes | `theme/themeContrast.test.ts`, `vite.config.ts` |

Review findings addressed: 2 (Map slot), 5 (links, the UI-1 part), 6 (contrast) and 7 (realm heading).

## Tests
Frontend: 428 unit tests, lint and build pass. E2E: 8 of 8 against the full stack. The backend is unchanged, so its tests were left to CI. Looked at in Ember and Parchment at 1280 px, Ember at 390 px.

## Known limits and deviations
- **The longest realm name takes three lines at 390 px**, not two. Dropping "Map" (UI-2) helps.
- **320 px side-scroll** on Quick Weave's options, Components and the realm page was there before UI-1 (measured on both).
- The phone sheet keeps its own upward shadow, since `--shadow-overlay` points down.

## Please check hardest
1. Selects: keyboard use, the open list's colours in every theme, Firefox, and forced-colors mode.
2. Any link or link-styled button that lost its intended colour or gained an unwanted underline.
3. Text that now wraps or clips because its size moved to the nearest step.

## Running it
`docker compose --profile full up -d --build --wait`, then http://localhost:8080. Tests: `npm test` and `npm run e2e` in `src/frontend`.
