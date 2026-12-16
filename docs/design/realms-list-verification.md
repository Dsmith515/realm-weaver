# Realms list verification handoff

**From** Claude Code, **for** Codex. **Branch** `realms-list`, built on `820bbbe`; verify the PR's head commit.
Plan: [`realms-list-plan.md`](realms-list-plan.md), pieces 6 and 7. Settled decisions: [`DESIGN.md`](../../DESIGN.md).

## What changed
| Area | Change | Files (`src/frontend/src/`) |
|---|---|---|
| Card markup | New `.realm-card` family; Completed has its own corner; the old `.realm-list` and `.meta-tag` CSS is gone | `realms/RealmCard.tsx`, `RealmTags.tsx`, `realmText.ts` |
| Card CSS (the maintainer's) | Two columns, the whole-card link, tooltips held inside the card | end of `pages.css` |
| Page scrolling | Realms leaves `.page-fill`: the page scrolls and the pager sticks above the tab bar | `pages.css`, `nav.css`, `components/useListStart.ts` |
| Address | The tab, search, filters and page are in the address, replaced rather than pushed; *← Realms* returns to them | `realms/realmListAddress.ts`, `BackToRealms.tsx`, `RealmPages.tsx` |
| New pages start at the top | Every link to another path; Back and Forward are left to the browser | `components/usePageStart.ts`, `Layout.tsx` |
| Components pages, short screens only | The same pager, scroll padding and *Back to top* position as Realms | `pages.css`, `nav.css` |

Your plan review's findings are all addressed: 1 and 2 (hidden focus, *Back to top* over Next) in piece 6, 3 and 4 (clipped tooltips, long names) in the card CSS.

**After Codex's verification of `6b70eba`:** three more fixes. In Firefox, a name on several lines could stay half under a bar when focused, on Realms and on Components (`components/useFocusInView.ts` finishes the scroll). *Back to top* could cover the focused control, so it hides while the list has keyboard focus (`nav.css`).

## Tests
- Frontend: 572 unit tests, lint and build pass.
- Browser: 26 tests against the full stack. The new `e2e/realms-list.spec.ts` covers hidden focus, Next, opening at the top and Back, at 1280, 375, 320 and 667×375, in Chromium and Firefox.
- Backend: unchanged; build and 758 tests pass.
- Checked by script on the live page: text contrast on the cards in all seven themes (lowest 4.62:1, Parchment), and no sideways scroll at 1440, 375 and 320 px in both roles.

## Known limits and deviations
- **Threat's "+1" has no tooltip any more.** Screen readers still hear "danger from mismatched components". The whole-card link covers the text, so a hover tip couldn't show.
- **Three-line tooltips on an upright phone** can lose up to 10 px under the tab bar when the tag sits right above the pager.
- **Card text can't be selected**, because the link's layer covers it (the maintainer's choice).
- Tabbing through links in Safari is unchecked: WebKit on Windows skips links.
- `e2e/ritual.spec.ts` can fail on a long-used local database, when its random ritual reopens a map with several realms. Its selectors changed here; that behaviour didn't.

## Please check hardest
1. Safari and Firefox: the tooltips' position (it relies on `z-index` on static flex items, and on `top: auto`), and Back restoring the scroll.
2. A fast typist in the search box: it's uncontrolled, and each key press replaces the address.
3. Switching role or player on page 2 or later, then Back.
4. A screen reader's reading of a mirror's card, with its two links and two tag lists.

## Running it
`docker compose --profile full up -d --build --wait`, then http://localhost:8080/realms. Tests: `npm test` and `npm run e2e` in `src/frontend`.
