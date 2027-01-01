# Mirrors with their original: plan

**From** Claude Code, **for** the maintainer, and for Codex as the independent reviewer (AGENTS.md, *Agent roles*). Resolves [#159](https://github.com/Dsmith515/realm-weaver/issues/159). Mockup: [mirrors-with-original/index.html](mirrors-with-original/index.html), approved by the maintainer on 2026-12-28.

**Status:** design approved and Codex's review [reconciled](#codexs-review-reconciled-2026-12-28); the revised plan was approved by the maintainer the same day. The API is merged (#163), and the page is built, with the maintainer's CSS ([guide](../learning/css-mirror-group.md)).

## What was decided (2026-12-28)
| Part | Decision |
|---|---|
| Where mirrors go | Inside their original's card, folded into one bar. Looking at them is a choice. |
| Colour | The Mirror tag's colour (`--warn`) on the bar, and as an edge down the open list. No tag on each row. |
| A mirror's row | What changed: element and monsters, then threat, then its components line. |
| Finding your way | The bar sticks while an open list scrolls, and names the original. Closing keeps the bar where it was tapped, unless the page is then too short to scroll that far ([why](#codexs-review-of-the-page-reconciled-2026-12-31)). |
| Order and pages | A group sits where its newest weave puts it. A page holds 25 groups. Sort options may come later. |
| A search or filter that matches only a mirror | The original still shows, with just the matching mirrors, opened. |
| A player's list | Grouped only when both realms are in that tab. Otherwise the mirror gets its own card. |
| A mirror's own page | The header says *Mirror*, what it holds now, and what the original held. |
| Empty space beside an open group on desktop | Accepted. |

## The grouping rule
A map can have several realms that aren't mirrors: Quick Weave reopens the first, but every ritual stores its own. So "the original" needs an exact rule.

- **Visible** realms: for the GM, all of them (the GM's tabs only filter). For a player, the ones in their tab, before search and filters, **whoever wove them**: *Assigned* holds every realm on a map they hold, and *Completed* any realm they took part in.
- **Matching** realms: those that also pass the tab, search and filters.
- A realm that isn't a mirror always has its own card, as today.
- A mirror goes under the **oldest visible realm of its map that isn't a mirror** (created first, then the lowest id). For a player that can differ from the map's real original. If there is none (a player who never saw the original), it gets its own card.
- A group appears when anything in it matches. Its place is its newest **matching** realm, then the id, so pages are stable.
- The originals, mirrors, counts and order all come from the same visible set, so none of them can hint at a realm outside it. *Completed ×n* is separate: it counts the whole map, as today.
- The group opens by itself only when its original **doesn't** match. Searching for the map's name matches everything in the group, so it stays folded.

## Backend
1. **Element and monsters on the summary.** `RealmSummaryDto` gains `Element` and `MobTypes`. Both are in the stored document (`request.element`, `request.mobTags`), but the list deliberately doesn't load documents, so they become columns on `realms.realms`, set in `SaveAsync`. The migration fills existing rows with one `UPDATE` from the jsonb document, so no database reset is needed. The columns also prepare #133's element filter, which isn't part of this.
2. **`GET /api/realms/groups`**, with the same parameters as `GET /api/realms`. Each item has the realm, whether it matches, its visible and matching mirror counts, and its newest 50 matching mirrors. `totalCount` counts groups, and `mirrorCount` the matching mirrors inside them, across all pages. Map flags and held maps come back as today.
   - The flat list stays as it is: the realm page's *Mirrors* dialog uses it, and it answers a different question.
   - The mirrors come in the same response, so opening a group is instant and *Mirrors only* doesn't send 25 more requests. Past 50, a last line says these are the newest 50 and to search to narrow them down.
   - A fixed number of queries, whatever the page holds. Grouping, counting and paging happen in the database.
   - **For a player:** `MobTypes` is empty unless they hold the map, and `OriginalRealmId` is null unless the original is visible.
   - It gets its own entry in `DemoRules` (`Open`, like `ListRealms`).
   - The endpoint shares its scope and filter parsing with the flat list, so the two can't drift.
3. No change to `RealmWeaver.Generation`, so no version bump. No change to completions: *Completed ×n* still counts the whole map until #160.

## Frontend
1. **`RealmCard`** gains the bar and list (`RealmMirrorGroup.tsx`): a `button` with `aria-expanded` and `aria-controls`, then a list labelled "Mirrors of …". The button's name includes the original's, folded or open. Each row is one link, read out in full: what changed, the threat and the components.
2. **Open groups are remembered in the history entry**, so Back from a mirror returns to the same open list and scroll place. The *← Realms* link carries them too, and starts at the top as it does today. The page's scroll restoring depends on the list having its old height.
3. **Sticking:** the bar sits below the app header, and moves up when a phone's bars slide away. The rows' scroll margin includes the bar's measured height, since its text can wrap, and `useFocusInView` covers the rows. So keyboard focus is never hidden under it (the defect found in #161).
4. The card can't clip its overflow, because that would cut off the tags' tooltips. The bar and list round their own corners.
5. **A mirror on its own card** keeps the Mirror tag and gains the element and monsters line (the element alone for a player without the map). For a player, the *Original realm* link goes: it points at a realm that isn't in their list. The GM never sees that card unless the map has no original.
6. **Realm page header:** `MirrorBadge` becomes the mirror line from the mockup. The player's briefing says *Mirror* and its element, without the original.
7. The pager counts cards only: "Page 1 of 3 · 61 realms". Each card's bar says how many mirrors it has.
8. **Switching player or a player's tab** never shows the last one's list while the next loads. Today's hook keeps the previous page unconditionally; it will only do so for the same viewer.

## Tests
- **Backend:** a mirror under its original; several rituals on one map (each its own card, mirrors under the oldest); a map with no original; order and paging with mirrors newer than other realms; a search matching only a mirror, and one matching both; GM source tabs and *No mirrors*; several mirrors with no original; equal timestamps; 50 and 51 mirrors; the migration's backfill; and a fixed query count.
- **Visibility:** two players on one map with a shared completion and a map hand-out. Each tab counts and returns only its own realms, never the id of an original outside it, and monsters only with the map.
- **Frontend:** folded by default, opened by a mirror-only match, the count labels, Back and *← Realms* restoring the open group, closing keeping the bar in place, distinct accessible names, Enter and Space, and a slow response while switching player.
- **E2E, Chromium and Firefox:** the bar sticks and closes without a jump on a phone, and nothing with keyboard focus is hidden under it, tabbing both ways with a bar that wraps. The fixture in `realms-list.spec.ts` moves to the new endpoint, with the app's sliding header and stuck pager in place.

## Order of work
Two pull requests, so each stays reviewable: the backend (columns, migration, endpoint), then the frontend with `DESIGN.md`.

**Concept practised:** paging over groups. The page has to be cut *after* grouping, in the database. Grouping a page of rows in the browser would split groups and give wrong totals.

**The maintainer's piece (proposed):** the CSS for the bar and the edge, from a step-by-step guide, once the markup is in. The card's CSS is already theirs.

## Codex's review, reconciled (2026-12-28)
Codex reviewed `7623b30`. All ten findings hold, some with a lighter fix than proposed.

| # | Finding | Result |
|---|---|---|
| 1 | Player rule contradicted by its test | **Fixed.** The rule was right and the test wrong. What counts is being in the player's tab, whoever wove it. |
| 2 | The response still carries the original's id | **Accepted**, for the grouped endpoint: the id is null when the original isn't visible. The flat list keeps it. It's a preview, not access control (ADR 0012), and the player pages stop using it. |
| 3 | Monsters shown to a player without the map | **Accepted.** The briefing already shows the element to everyone and creatures only to a map holder, so the list does the same. |
| 4 | The previous player's list shows while switching | **Accepted.** It happens in today's list too, so both are fixed. |
| 5 | Focus behind the sticky bar | **Accepted.** The plan already asked for this clearance; it now says the bar is measured, because its text can wrap. |
| 6, 7 | Loading past 20, and Back to a row past 20 | **Removed instead.** Up to 50 mirrors come with the group, and there is no loading more. |
| 7 | *← Realms* forgets the open groups | **Accepted.** The link carries them too. |
| 8 | Accessible names | **Accepted**, and fixed in the mockup. |
| 9 | The pager calls groups realms | **Accepted, then dropped.** It added the mirrors ("61 realms, with 13 mirrors"). After seeing it on staging the maintainer found that unnecessary, as the pager pages through cards and each card's bar gives its own count. |
| 10 | A demo rule for the new endpoint | **Accepted.** `Open`, like the flat list. |

Codex preferred keeping the oldest visible original and the separate endpoint. Both stay.

**Found while checking 10, not part of this work:** ADR 0015 says a demo visitor's items are readable only through their own session. The realm list (`playerId`, `scope=assigned`), the briefing and the GM's roster all say whether any player holds a map. The roster needs that to hand out maps, so the ADR probably needs an amendment ("holding a map is shared") more than the code needs a change. The maintainer accepted the exposure for the demo; an issue tracks the amendment.

## Codex's review of the page, reconciled (2026-12-31)
Codex reviewed `dfad2a5` (#165). All six findings hold.

| # | Finding | Result |
|---|---|---|
| 1 | The GM's cached list shows in Player view while no player is chosen | **Fixed.** The code on `main` had it too. |
| 2 | Closing the last group moves its bar down | **Accepted by the maintainer.** The page gets too short to hold the bar's place. The bar stays on screen, and the only cure is a large blank space under the list. |
| 3 | A pager that wraps covers the row with keyboard focus | **Fixed.** The pager is measured, and a bar opened just above it scrolls clear. |
| 4 | Search can't single out every mirror past the newest 50 | **Reworded**: the line no longer promises it. Mirrors with the same components hold the same encounters, so only repeat runs are out of reach. #133's player filter would tell most of them apart. |
| 5 | The original's contents go missing after 100 realms on a map | **Fixed.** It's looked up by its id. |
| 6 | The mirrors' bar slides with reduced motion on | **Fixed**, and for the pager, which did the same. |
