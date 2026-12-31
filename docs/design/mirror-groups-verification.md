# Mirrors with their original: verification handoff

**From** Claude Code, **for** Codex. Delete this file once the review is finished.

- **Branch:** `feature/mirror-groups-page`, at its latest commit. The API it uses is on `main` (#163).
- **Plan:** [`mirrors-with-original-plan.md`](mirrors-with-original-plan.md). Settled decisions: [`DESIGN.md`](../../DESIGN.md).

## What changed
| Page | Change | Source (`src/frontend/src/`) |
|---|---|---|
| Realms | A map's mirrors fold into one bar on their original's card. The pager counts both. | `realms/RealmMirrorGroup.tsx`, `RealmPages.tsx`, `RealmCard.tsx` |
| Realms | Open groups are kept in the history entry, for Back and for *← Realms*. | `realms/realmListAddress.ts`, `BackToRealms.tsx` |
| Realms | The page before stays up while loading only for the same player and tab. | `api/queries.ts` (`useRealmGroups`) |
| Realm, briefing | A line under a mirror's name says what it holds. The GM's also names what the original holds. | `realms/MirrorLine.tsx`, `RealmView.tsx`, `RealmBriefing.tsx` |
| Realms | The bar's gold, the list's edge and the rows' hover colours: the maintainer's piece ([guide](../learning/css-mirror-group.md)). | the end of `pages.css` |
| All | `--top-bar`: what the header covers right now. | `nav.css`, `pages.css` |

It covers the ten findings of the plan's review, as reconciled in the plan.

## Tests
- Unit: `RealmPages.test.tsx`, *mirrors under their original*.
- Browser: `e2e/realms-list.spec.ts`, at four screen sizes. Chromium was run locally; CI also runs Firefox.
- By hand, in Chromium: the bar's and a hovered row's text contrast in all seven themes (lowest 4.65), and the list's bottom corners in Ember and Parchment.

## Known limits
- An open group leaves empty space beside it on a desktop (accepted).
- Not tried on a real phone or with a screen reader.

## Please check most
1. Focus and the sticky bar in Firefox: the bar wraps to several lines on a small phone.
2. Closing a long list from the stuck bar, on a phone, with the header both hidden and shown.
3. What a screen reader says for the bar and a row.
4. A player who can see a mirror but not its original: nothing should name or link to the original.

## How to run it
`dotnet run --project src/backend/RealmWeaver.AppHost`, then open Realms. For mirrors, open a realm's map in Quick Weave and roll some. Browser tests, in `src/frontend`: `npm run e2e -- realms-list` (set `E2E_BASE_URL` to test a dev server).
