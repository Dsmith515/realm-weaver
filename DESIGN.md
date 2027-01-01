# Realm Weaver design

This is the record of Realm Weaver's visual identity and its settled design decisions, so no agent reopens them by accident. Claude Code maintains it. Codex and other reviewers propose changes in their review notes, not by editing this file, and a design tool must never replace it wholesale (Impeccable's documenter included). The maintainer approves every change to the *Approved* section.

**The look belongs to the maintainer** (AGENTS.md). Agents propose; the maintainer decides.

## Identity
- **A GM's tool with a fantasy voice** (ADR 0010). The map is the product. The theme is weaving realms from components (Needle, Thread, Coating, Map), with a dark, jewelled, arcane look.
- **Modern usability inside that look.** Intentional fantasy styling (Cinzel display type, the glowing medallion, jewel accents) isn't removed because a generic guideline discourages it. Readability, contrast and keyboard access aren't traded away for it either.

## Where the system lives
| What | Where |
|---|---|
| Colour tokens and the seven themes | `src/frontend/src/index.css` (sources in `docs/design/palettes.json`) |
| Radius, type, shadow, link and field tokens | the first block in `src/frontend/src/index.css` |
| Contrast rules | `src/frontend/src/theme/themeContrast.test.ts` (every theme) |
| Page and navigation styles | `src/frontend/src/pages.css`, `src/frontend/src/nav.css` |
| Logo, icon and halo | `docs/design/logo.md`, `src/frontend/public/brand/` |
| Component kind icons | `src/frontend/src/assets/icons/kinds/`, drawn by `src/frontend/src/components/KindIcon.tsx` |
| Display font | Cinzel bold, bundled in `src/frontend/src/main.tsx` (no font CDN) |
| UI review and mockups (2026-12) | `docs/design/ui-review-2026-12/index.html` |

## Approved
- **Seven themes, one token set.** Ink & Ember is the default; the others are arcana, gilded, emerald, abyss, arcane and parchment. Components use only `var(--token)`, never raw colours, so every theme works everywhere.
- **Type:** Cinzel bold for display headings only (it is all capitals, so short headings only). The system UI font for everything else. No other fonts. **Cinzel stays the display face** (confirmed 2026-12-03, after the independent review). The one exception to "short headings only" is the realm page heading: Cinzel at about 20–28 px, wrapping to two lines, checked against the longest generated name at 320 px. Lists use the system font.
- **Brand art stays raster** (painted glow), except a flat SVG favicon (`docs/design/logo.md`).
- **Realm names:** keep the needle's prefix (for example "Beginner's") and the components line wherever a realm is listed, because names can change and the components identify a realm. Only the trailing "Map" may be dropped, and only in lists and in the realm page header (approved 2026-12-03). The stored name never changes. **From the Realms list on** (approved 2026-12-10), new maps get a generated name instead, and the components line carries the needle and the rest; maps named before that keep theirs.
- **The Realms list** (approved 2026-12-10; [plan](docs/design/realms-list-plan.md)): cards in two columns that open wherever you click, with no arrow; realm names styled like every other link (below); Completed upper right in green, other tags lower right; and the page scrolls with a sticky pager, on Realms only.
- **Mirrors sit with their original** (approved 2026-12-28; [plan](docs/design/mirrors-with-original-plan.md)): the Realms list folds a map's mirrors into one bar on their original's card, closed unless only mirrors match the search. The bar carries the Mirror tag's colour (`--warn`) and the open list has an edge in it, so its rows have no tag. A row says what changed: element and monsters, threat, components. A mirror's own page says the same under its name. A mirror whose original isn't in the viewer's list has a card of its own, which doesn't mention the original to a player.
- **Links** (approved 2026-12-11; replaces "realm names only"): every link, and every button that reads as one, is ivory (`--link`) and turns blue on hover and keyboard focus (`--link-hover`). On Parchment that's near black and dark blue. A link inside a sentence is also underlined at rest, so it doesn't pass for plain text. So is a component's name on the Components and Player pages (requested 2026-12-17 after testing on a phone): nothing around it says it opens, and a touch screen has no hover to show it. That underline is soft, and full on hover and focus. Navigation and links styled as buttons keep their own colours.
- **Rarity and kind** (approved 2026-12-11): a coloured left **edge** always means the component's kind, and a coloured **dot** always means its rarity, with the rarity's word beside it. Player page cards show both. Ritual chips keep the edge and have no dot; a filled slot and the Components tables put the dot beside the rarity they already show. All five rarities have a colour, Common included.
- **Kind icons** (approved 2026-12-13): each kind (Needle, Thread, Coating, Map, and Thimble for later) has one flat SVG icon in its kind colour, drawn with `KindIcon`. The maintainer chose the icons: they generated the sheets and Claude traced and cleaned up the picks. The icon is decoration, so something nearby always names the kind (a heading, a slot title or a chip's group). The icons appear on the Ritual slot titles, the Ritual chips, the Player page's group headings, the Components tables' Type column, the Supplies bands and the item dialog.
- **The map's paper** (approved 2026-12-24): in the app the realm map's paper is a slightly lighter version of the theme (`--map-paper`: the surface mixed 10% towards white), and its labels and legend follow it (`--text-2`, `--event-*`). Parchment keeps light paper, and so does every download, for printing.
- **GM and Player views** are a preview switch, not security (ADR 0012). The player map has no markers, seed or legend.
- **Navigation:** the steady side rail and the Codex group (Milestone 8i and 8j; see the roadmap).
- **The design review's direction is accepted and scheduled** (roadmap, Milestone 9 UI track):
  - **UI-1 foundations:** radius, type-scale, elevation, `--display` and `--link` tokens; a realm-heading size step; contrast usage rules with a test across the seven themes; and the empty Map slot copy fix (a live bug; ADR 0010). The maintainer adds the themed rarity and kind tokens.
  - **UI-2 realm page:** the map fills the first screen; a two-line header with the full name (minus "Map") and the components line; a toolbar row with the area tabs on the left and, on the right, **Objectives (n)** and **Placements**. These swap what the side panel shows on desktop (the panel can be hidden), and open a bottom drawer on a phone. Choosing an objective highlights it on the map and opens its form in place: tick who ran it, then **Complete objective** (primary) or **Assign map only** (secondary). There is no progress ring and no lone Complete button in the header, because completion is repeatable (ADR 0010, ADR 0011; approved 2026-12-03, and the panel arrangement may be critiqued again before UI-2). The realm page keeps Reset view and the scale beside zoom, and Export groups this area apart from the whole realm.
  - **Milestone 10 polish:** the ritual stage, a real map in the landing hero (and its phone order), the Quick Weave roll as a recipe card, and list columns with a row actions menu.

## Proposed, awaiting the maintainer
The detailed visuals of each item above (exact radius and type scale, the elevation shadows, the link style, the toolbar's look) are proposals in the mockups. They're decided when each PR is built, not before.

The independent review (Codex, 2026-12-03) and its reconciliation are in the *Revised after the independent review* section of `docs/design/ui-review-2026-12/index.html`. Its three amendments were approved on 2026-12-03 and are folded into *Approved* above.

**Settled for UI-2** by the approved plan ([realm-map-viewer-plan.md](docs/design/realm-map-viewer-plan.md), 2026-12-25), which updates the UI-2 item above: Map details and Export stay in the header on a phone, with no ⋯ menu; Placements is now **Key**; the area tabs are folder tabs on the map's top edge; and Objectives and Key share one side panel.

## Not to reintroduce
- New fonts or a component library.
- Colours outside the token set. New colours, or swaps within a palette, can be *proposed*, and so can an icon set. Each must be free, with an open licence, self-hosted and no paid tier, and must have a clear reason. Each proposal comes with a mockup of the change in the app's themes, and the maintainer approves it before it's built.
- Generic "SaaS" restyling that removes the fantasy character.
