# Mirrors with their original: plan

**From** Claude Code, **for** the maintainer, and for Codex as the independent reviewer (AGENTS.md, *Agent roles*). Resolves [#159](https://github.com/Dsmith515/realm-weaver/issues/159). Mockup: [mirrors-with-original/index.html](mirrors-with-original/index.html), approved by the maintainer on 2026-12-28.

**Status:** design approved; this plan awaits Codex's review and the maintainer's approval. Nothing is built.

## What was decided (2026-12-28)
| Part | Decision |
|---|---|
| Where mirrors go | Inside their original's card, folded into one bar. Looking at them is a choice. |
| Colour | The Mirror tag's colour (`--warn`) on the bar, and as an edge down the open list. No tag on each row. |
| A mirror's row | What changed: element and monsters, then threat, then its components line. |
| Finding your way | The bar sticks while an open list scrolls, and names the original. Closing keeps the bar where it was tapped. |
| Order and pages | A group sits where its newest weave puts it. A page holds 25 groups. Sort options may come later. |
| A search or filter that matches only a mirror | The original still shows, with just the matching mirrors, opened. |
| A player's list | Grouped only when both realms are in that tab. Otherwise the mirror gets its own card. |
| A mirror's own page | The header says *Mirror*, what it holds now, and what the original held. |
| Empty space beside an open group on desktop | Accepted. |

## The grouping rule
A map can have several realms that aren't mirrors: Quick Weave reopens the first, but every ritual stores its own. So "the original" needs an exact rule.

- **Visible** realms: for the GM, all of them (the GM's tabs only filter). For a player, the ones in their tab, before search and filters.
- **Matching** realms: those that also pass the tab, search and filters.
- A realm that isn't a mirror always has its own card, as today.
- A mirror goes under the **oldest visible realm of its map that isn't a mirror**. If there is none (a player who never saw the original), it gets its own card.
- A group appears when anything in it matches. Its place is its newest **matching** realm, then the id, so pages are stable.
- The group opens by itself only when its original **doesn't** match. Searching for the map's name matches everything in the group, so it stays folded.

## Backend
1. **Element and monsters on the summary.** `RealmSummaryDto` gains `Element` and `MobTypes`. Both are in the stored document (`request.element`, `request.mobTags`), but the list deliberately doesn't load documents, so they become columns on `realms.realms`, set in `SaveAsync`. The migration fills existing rows with one `UPDATE` from the jsonb document, so no database reset is needed. The columns also prepare #133's element filter, which isn't part of this.
2. **`GET /api/realms/groups`**, with the same parameters as `GET /api/realms`. Each item has the realm, whether it matches, its visible and matching mirror counts, and its newest 20 matching mirrors. `totalCount` counts groups. Map flags and held maps come back as today.
   - The flat list stays as it is: the realm page's *Mirrors* dialog uses it, and it answers a different question.
   - The mirrors come in the same response, so opening a group is instant and *Mirrors only* doesn't send 25 more requests. Past 20, a last row loads the rest from the flat list (`mapId`, `mirror=true` and the same filters).
   - A fixed number of queries, whatever the page holds. Grouping, counting and paging happen in the database.
   - The endpoint shares its scope and filter parsing with the flat list, so the two can't drift.
3. No change to `RealmWeaver.Generation`, so no version bump. No change to completions: *Completed ×n* still counts the whole map until #160.

## Frontend
1. **`RealmCard`** gains the bar and list (`RealmMirrorGroup.tsx`): a `button` with `aria-expanded` and `aria-controls`, then a list labelled "Mirrors of …". Each row is one link.
2. **Open groups are remembered in the history entry**, so Back from a mirror returns to the same open list and scroll place. The page's scroll restoring depends on the list having its old height.
3. **Sticking:** the bar sits below the app header, and moves up when a phone's bars slide away. The rows' scroll margin includes the bar, so keyboard focus is never hidden under it (the defect found in #161).
4. The card can't clip its overflow, because that would cut off the tags' tooltips. The bar and list round their own corners.
5. **A mirror on its own card** keeps the Mirror tag and gains the element and monsters line. For a player, the *Original realm* link goes: it points at a realm that isn't in their list. The GM never sees that card unless the map has no original.
6. **Realm page header:** `MirrorBadge` becomes the mirror line from the mockup. The player's briefing shows what the mirror holds, without the original.
7. The pager counts groups: "1–25 of 61 realms".

## Tests
- **Backend:** a mirror under its original; several rituals on one map (each its own card, mirrors under the oldest); a map with no original; order and paging with mirrors newer than other realms; a search matching only a mirror, and one matching both; each player tab with and without the original; another player's mirrors never counted or returned; more than 20 mirrors; the migration's backfill; and a fixed query count.
- **Frontend:** folded by default, opened by a mirror-only match, the count labels, Back restoring the open group, and closing keeping the bar in place.
- **E2E, Chromium and Firefox:** the bar sticks and closes without a jump on a phone, and nothing with keyboard focus is hidden under it.

## Order of work
Two pull requests, so each stays reviewable: the backend (columns, migration, endpoint), then the frontend with `DESIGN.md`.

**Concept practised:** paging over groups. The page has to be cut *after* grouping, in the database. Grouping a page of rows in the browser would split groups and give wrong totals.

**The maintainer's piece (proposed):** the CSS for the bar and the edge, from a step-by-step guide, once the markup is in. The card's CSS is already theirs.

## Risks to check in review
1. Can the player rule leak anything? Counts and rows must both come from the player's own tab.
2. Is "oldest visible realm that isn't a mirror" the right original when a player has several?
3. Does the sticky bar behave with the phone's sliding header and the stuck pager?
4. Is a second endpoint better than a parameter on the first?
