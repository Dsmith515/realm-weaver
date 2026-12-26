# The realm page, map first: plan

Status: **approved** (2026-12-25), being built in the order under [Suggested PRs](#suggested-prs). Codex's design review of `54a40d6` is folded in (see [Design review](#design-review-reconciled)). Mockups: the realm page [`realm-map-viewer/index.html`](realm-map-viewer/index.html), with [Quick Weave](realm-map-viewer/quick-weave.html), [the ritual](realm-map-viewer/ritual.html) and [the front page](realm-map-viewer/landing.html) beside it (see the end of this plan). It's live (it pans, zooms, pinches, and opens the panel, sheets and menus) and drawn from a real local Quick Weave. Settled decisions are in [DESIGN.md](../../DESIGN.md). This plan builds UI-2 as approved there and in the [design review](ui-review-2026-12/index.html#revised), and lists where it adds to or departs from them.

## Why
The maintainer's phone review found the map clunky: panning stops hard at the edges, zoom pulls towards the top left, there's no pinch, and the header and zoom row push the map down. The viewer, the toolbar, the header and the panel turned out to be too intertwined to change halfway, so **UI-2 moves forward from after D4 to now**; the maintainer agreed, since it came from feedback on the demo (the roadmap edit goes with PR 1). The rest of the design review's polish (Quick Weave, the ritual and the front page) comes with it, which finishes that review.

## Decided by the maintainer (2026-12-24)
- Folder tabs on the map's top edge.
- The first view and Reset fit the map's width.
- Zoom controls over the map, always visible, styled as in the mockup (no maintainer piece for them).
- Mob breakdown in Map details: expandable rows, and tapping a placement jumps to it on the map.
- The header keeps only the name and the components line. Everything else moves into Map details.
- Show structures comes before Objectives, and Key (formerly Placements) sits at the right end.
- The chosen tab keeps the accent line.
- Downloads keep the light paper.
- Objectives manage completions in place, with a *Show on map* link (location pin); finding things on the map belongs to **Key**, which starts with the objectives. On a phone the button reads Key too.
- The completion form keeps today's roster as it is (search, the include switch, Player / Done / Map with the ✓ and ✗ circles, select all on the page, the selected count with Clear, the hand-over switch, the Unique keeper choice, Complete objective, Assign map (n), the result banners), and *Player completion* (players and history) moves to the foot of the Objectives list. Move `CompleteRealmCard` and `PlayerCompletion` rather than rebuilding them; the objective `<select>` goes, since the objective is the row you opened.
- Quick Weave: as mocked, including the *Picked* tag and the mirror state; Re-roll is the die alone on a phone.
- Front page: the swamp field (a static SVG, encounters marked, no caption), the seal on the bottom-right corner, the icons as the step knots in their colours with each stretch of thread (the last one too) in its icon's colour, and the second premise paragraph moved under How weaving works.
- The pinned objective gets a *GM pin* tag with a pushpin (drawn for the project) on its row, in Objectives and in Key.
- A whole-realm objective's link reads *Show the whole map* and fits the current area.
- The map's paper in the app is a slightly lighter version of each theme: in the dark themes, the theme's `--surface` mixed 10% towards white with `color-mix()` (one rule for all six); Parchment keeps its light paper.
- Feature markers become drawn symbols that match the Key: stairs for every way between areas (the entrance keeps its green), the classic warning triangle with ! for a trap, a chest and a door, and a symbol for the spawn point too (see below).
- Event labels must stay findable: see the exporter fix below. A moved label may sit above or below the centre, as long as it stays inside its event's box.
- The Markdown export keeps its name, *Placement sheet*.
- Touch: one finger pans, except when the map is zoomed out to the frame's width or less, where one finger scrolls the page, two fingers move the map, and a message says so.

## What changes
1. **Viewer** (`SvgViewer`): controls over the map in the lower right (plus, minus, a reset icon, the scale). Zoom keeps its point (the frame's centre, the pointer, or between the fingers). Pinch zoom. Panning gets 48px of slack, and a map smaller than the frame is centred. The first view and Reset fit the width, and the frame shrinks to the fitted map, up to its usual height. Touch follows the rule above, which replaces the fixed 65% threshold. A way to focus an event: centre it, zoom to it, highlight it. **Moving it without dragging:** the map is a named, focusable group; when focused, the arrow keys pan it (Shift for bigger steps), + and − zoom and 0 resets, and a click or tap while zoomed in brings that spot to the centre (not after a drag or pinch). At fit the map leaves a strip on the right for the zoom buttons, so they never cover a marker.
2. **Themed map paper, in the app only:** the paper, grid letters and legend follow the theme (a quiet grey a step above the surfaces in each dark theme; parchment in Parchment), and the legend's event colours lighten on dark paper. Downloads keep the light paper for printing. The exporter gains ids or classes for the paper (`#labels` and `#legend` exist already) and for the legend's category colours. That only changes rendering, so the generator version stays.
3. **Header:** the name (without "Map") and the components line, plus the mirror line and mismatch warning when they apply (DESIGN.md keeps both visible everywhere). Actions: Map details, Mirrors, Export.
4. **Map details** gains *This realm*: who opened it and when, the size, the generator version (the seed, kind and threat are already there).
5. **Toolbar:** Show structures, then Objectives (n) and Key on the right. On a phone the switch reads "Structures". Folder tabs sit under the toolbar, on the map's edge, with the chosen tab in the map's paper and a thin accent line on top. On a phone they sit as on a desktop: inset by the frame's corner radius, which keeps its rounded corners, with slightly less padding so four fit at 320px (maintainer, 2026-12-25). They follow the tabs pattern: one tab stop, arrow keys between tabs, and the map frame as their `tabpanel`.
6. **Side panel** (desktop): Objectives and Key swap what it shows, and pressing a button again or × hides it. On a phone they open a bottom sheet.
   - **Objectives manage.** Choosing one opens its form in place: a *Show on map* link, then today's completion roster and buttons (see Decided). On a phone the sheet stays open; on a desktop the map beside it follows along.
   - **Key finds.** It starts with the objectives (across every area), then this area's spawn, events and features. Choosing one goes to the map.
   - **A way back.** When a list sends you to the map on a phone, a *Back to …* button on the map reopens the list where you were.
7. **Export** menu: this area (SVG, image prompt) apart from the whole realm (**All maps (zip)**, Markdown, JSON). The zip holds each area's SVG and image prompt; it's a new `format=zip` on the export endpoint, built with `System.IO.Compression` (no new dependency), shown only when the realm has more than one area. At its foot, *Include structures* is the same setting as the toolbar switch, so the link between them is explicit.
8. **Mob breakdown** (`RealmDigest.cs`, `MapDetailsView.tsx`): each `MobTally` gains its placements (area, event, location, count), summed per event. Rows expand, grouped by area when there's more than one, and a placement jumps to the map. Exporter only, so no generator bump. The OpenAPI contract and `schema.d.ts` are regenerated. The player view stays names only.

## Exporter fix: findable labels and matching symbols
A cave mouth or castle puts its dungeon entrance on its centre tile, exactly where `SvgExporter` centres the event's label, and the marker is drawn after it, so the label is always hidden (stairs can do the same). The fix: draw event labels last, in their own `<g id="event-labels">` above every marker, with a thin paper-coloured halo (`paint-order="stroke"`); when a marker or the spawn point sits on the label's tile, move the label one tile up inside its box, or one down if the box is too short. The legend's raw `DungeonEntrance` (it prints `FeatureKind`) becomes readable text. Rendering only, so no `GeneratorLimits.Version` bump; SVG tests cover a cave mouth's label clearing its entrance.

**Symbols that match the Key** (proposed in round 6): the map draws features as keyboard characters (`@` entrance, `>` `<` stairs, `$` chest, `!` trap, `?` hidden door) while the Key lists them by id (X1, D1, C1, T1, H1), so nothing on the map matches its Key row. `FeatureMarker` returns a small drawn path instead of a character: steps with an arrow for every way between areas (the entrance points down on the field and up on Floor 1, where it's the way out, and keeps its green), a chest with a rounded lid, a warning triangle with ! for a trap, a door for a hidden door, and for the spawn point a white marker with a portal drawn after the ritual icon (chosen over an archway and a flag). **On a dungeon floor the spawn always shares the stairs up's tile** (that's where you arrive), so the two get one badge: the stairs, with a small portal on its top-right corner. The spawn keeps its own outline-only box on that tile, so choosing Spawn or the stairs in the Key highlights the same place. They're simple strokes drawn for the project, so nothing needs generating or licensing. Markers grow from 14 to 16px; the colours stay. The Key shows the same picture in place of the id, with the id kept, smaller, beside the location; the SVG legend shows it too. On Parchment the legend darkens gold to `#7d6400` and orange to `#a84300` (5.4:1 and 5.7:1 on the paper; they were 2.71:1 and 3.93:1); marker fills keep their colours. The paths live in the exporter and in one small frontend component (`FeatureSymbol`), with a test that the two lists match. The feature ids don't change (they're generator output, in the Markdown and JSON). Rendering only, so no version bump.

## Still open
Nothing. Every Key row, the spawn point and features included, jumps to its marker on the map and highlights it, as events do.

## Suggested PRs
0. The exporter fix: findable labels, readable feature names and the matching symbols, with the Key's symbol column (small, and the other PRs' screenshots look right after it).
1. Mob breakdown, and *This realm* in Map details.
2. The viewer and the themed paper.
3. The header, toolbar, folder tabs, Export menu (with All maps), and the Objectives and location panel.
4. Quick Weave's recipe card (frontend only).
5. The ritual on a thread (frontend only).
6. The front page (frontend only, after PR 2 so it reuses the themed paper).

## For the reviewer (done: see Design review)
- Phone usability of the touch modes, and the toolbar's fit at 360px (it wraps below that).
- The overlay controls' and the folder tabs' contrast across the seven themes, and the lightened legend colours on dark paper.
- Keyboard and screen-reader use: the controls in the frame, the tabs (`role="tab"`), the expandable rows (`<details>`), the placement buttons' names, focus after a jump, and the two structures switches sharing one state.
- Whether showing one setting in two places (toolbar and Export menu) is clear or confusing.
- The *Back to …* button: whether it's found, and where focus goes when it reopens the list.

## Quick Weave, the ritual and the front page
All three come from the [design review](ui-review-2026-12/index.html), and all three are frontend only.
- **Quick Weave** ([mockup](realm-map-viewer/quick-weave.html)): the roll becomes a recipe card. Each component gets a row in one grid (icon, slot, name, rarity and details), with Re-roll in its own column. Only hand-picked slots are marked (*Picked*, in Re-roll's place). The heading is "Rolled components", with what the roll makes under it. The map gets a row ("New map", or the picked map with the mirror warning). The card holds **Weave this realm** and **Roll all again**, which becomes **Re-roll random slots** when anything is picked. The page's Roll button shows only before the first roll.
- **The front page** ([mockup](realm-map-viewer/landing.html)): the picture is a woven realm (a swamp field, a static SVG cropped to the grid, on the theme's map paper), with the logo as a seal on its bottom-right corner. The field comes from `dotnet run --project tools/RealmWeaver.Cli -- --seed 29 --biome swamp --size 24x24 --events 7 --kind fieldwithdungeon --floors 1 --structures off`, exported again after the label fix, cropped to the grid and saved under `src/frontend/public/`. On a phone the order is headline, map band, buttons, then the premise. One left edge, no eyebrow, and the three steps on one thread. The copy is as approved in #146, with the second paragraph moved under How weaving works.
- **The ritual** ([mockup](realm-map-viewer/ritual.html)): the four slots become knots on a thread (needle, thread, coating, map), and each stitch to the next knot turns solid once its slot is filled, blending from its slot's colour into the next one's (as on the front page); on a phone the thread runs down the left. The stitch draws in and the name settles when a slot fills (off with reduced motion). Perform says what's missing ("Add a coating to begin"); when ready, a line says what the ritual makes, built from the components as in Quick Weave, and whether it makes a new map or reopens one. Tapping an empty slot opens a list of what fits it on a phone (choosing one closes the list and leaves you on the slot, never scrolling to the inventory), or filters the inventory to its type on a desktop (dragging stays). A woven realm shows the ritual icon beside *The portal opens*. Clear becomes a small ✕ per slot. The mismatch, owned-map, known-recipe and result messages move inside the stage, and on a phone Perform is full width and last. The inventory chips and Advanced fold stay. The icon is a looping portal: it turns slowly, a fainter copy turns the other way inside it, and a glow breathes behind it (CSS only, still with reduced motion). It keeps looping while the message is shown, at the mocked speed.

## Design review, reconciled
Codex reviewed `54a40d6` (report in `.local/reviews/pr-152-realm-map-viewer.md`) and passed the touch modes, toolbar fit, overlay and tab contrast, dark legends, map paper and front page. The maintainer chose the combined floor badge and click-to-centre (2026-12-25); both are in the mockup, with the Parchment legend, the zoom strip and the reduced-motion fix. The rest are behaviour the build must get right, so each becomes a requirement of its PR, with a test:

| Finding | Requirement | PR |
|---|---|---|
| Back turned hand-over back on (P1) | A completion's whole draft (players, the hand-over switch, the keeper) survives a trip to the map and back, on a phone and a desktop. | 3 |
| Focus escaped the sheets (P1) | Phone sheets and the Export menu hold focus while open. Escape closes only the top one and returns focus to what opened it. | 3 |
| Jumps lost the row (P1) | After a jump the destination is announced; on a phone focus moves to *Back to …*, and Back returns focus to the row you came from (Map details included). The mob breakdown's jumps get Back too. | 1, 3 |
| Keyboard couldn't pan (P1) | See the viewer above. | 2 |
| Stairs hid the spawn (P1) | The combined floor badge. | 0 |
| Parchment legend contrast (P1) | The darker legend text above, checked in the theme contrast test. | 0, 2 |
| Zoom covered markers at 360×640 (P2) | The zoom strip at fit. | 2 |
| Tabs (P2) | The tabs pattern above. | 3 |
| Roster switch thumb (P2) | Scope the roster's checkbox sizing to the table, so the hand-over switch keeps the app's own style. | 3 |
| Ritual spun with reduced motion (P2) | Both portal layers stop. | 5 |
| Names drop count and location (P2) | A mob placement's button is named for the event and gets "4×, AA14–AI20" as its description; the Key's spawn row doesn't repeat "Spawn point". | 1, 3 |
| Zoom focus ring clipped (P2) | Focus is drawn inside each 44px zoom button. | 2 |
| Focus lost on redraw (P2) | Choosing a roster player, re-rolling a slot or filtering by a ritual knot keeps focus on that control (stable keys, no rebuilt markup). | 3, 4, 5 |
| Zoom lost on a floor's first load (PR 1's review) | The viewer unmounts while an unvisited floor is drawn, so its zoom goes back to 100%. It stays mounted, or remembers its view, so a first jump behaves like a later one. | 2 |
| Back's label (preference) | *Back to …* keeps its text; the description truncates first. | 3 |

Kept as designed, as the review recommended: both structures switches, and Back at the top left.
