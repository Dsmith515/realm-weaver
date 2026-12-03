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
| Page and navigation styles | `src/frontend/src/pages.css`, `src/frontend/src/nav.css` |
| Logo, icon and halo | `docs/design/logo.md`, `src/frontend/public/brand/` |
| Display font | Cinzel bold, bundled in `src/frontend/src/main.tsx` (no font CDN) |
| UI review and mockups (2026-12) | `docs/design/ui-review-2026-12/index.html` |

## Approved
- **Seven themes, one token set.** Ink & Ember is the default; the others are arcana, gilded, emerald, abyss, arcane and parchment. Components use only `var(--token)`, never raw colours, so every theme works everywhere.
- **Type:** Cinzel bold for display headings only (it is all capitals, so short headings only). The system UI font for everything else. No other fonts. *The maintainer is open to another display face; that choice is made in UI-1, when the `--display` token lands.*
- **Brand art stays raster** (painted glow), except a flat SVG favicon (`docs/design/logo.md`).
- **Realm names:** keep the needle's prefix (for example "Beginner's") and the components line wherever a realm is listed, because names can change and the components identify a realm. Only the trailing "Map" may be dropped, and only in lists.
- **GM and Player views** are a preview switch, not security (ADR 0012). The player map has no markers, seed or legend.
- **Navigation:** the steady side rail and the Codex group (Milestone 8i and 8j; see the roadmap).
- **The design review's direction is accepted and scheduled** (roadmap, Milestone 9 UI track):
  - **UI-1 foundations:** radius, type-scale, elevation, `--display` and `--link` tokens. The maintainer adds the themed rarity and kind tokens.
  - **UI-2 realm page:** the map fills the first screen; a two-line header with the full name (minus "Map") and the components line; a toolbar row with the area tabs and an Objectives ring.
  - **Milestone 10 polish:** the ritual stage, a real map in the landing hero (and its phone order), the Quick Weave roll as a recipe card, and list columns with a row actions menu.

## Proposed, awaiting the maintainer
The detailed visuals of each item above (exact radius and type scale, the elevation shadows, the link style, how the Objectives ring looks) are proposals in the mockups. They're decided when each PR is built, not before.

## Not to reintroduce
- New fonts, colours outside the token set, new icon sets, or a component library.
- Generic "SaaS" restyling that removes the fantasy character.
