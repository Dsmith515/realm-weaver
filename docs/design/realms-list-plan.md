# The Realms list: plan and handoff

**From** Claude Code, **for** the maintainer, and for Codex as the independent reviewer (AGENTS.md, *Agent roles*). Decided with the maintainer on 2026-12-10, after two outside critiques of the Realms page. Mockups: the Realms list workbench, <https://claude.ai/artifact/6osG3rubz3VErf71BYp6xH> (private to the maintainer).

## What was decided
| Part | Decision |
|---|---|
| Realm names | Ivory, and blue on hover and keyboard focus. Since 2026-12-11 that's every link's style (`--link` and `--link-hover`; [DESIGN.md](../../DESIGN.md), *Links*), not only realm names. |
| Card | Two columns on a wide screen. Top line: biome and kind. Then the name, the components, a thin rule, and threat and who wove it. |
| Clicking | The whole card opens the realm. No arrow. |
| Tags | **Completed** upper right, in green. The rest lower right. |
| A mirror's original | The Mirror tag stays, and the *Original realm* link sits beside the name. |
| Scrolling | Realms only: the whole page scrolls and the pager sticks to the bottom. The Components pages keep their box. |
| Generated names | Replace the component-based name on **new** maps. The components line stays under it. |
| Map thumbnails | Wanted (left side, the card's full height, about 132px wide), but **later**. Nothing here waits for them. |

Not taken from the critiques: softer filter borders (it undoes UI-1 and drops below 3:1), grey navigation icons, and a result count above the list. Sorting waits for the API.

## The work, in order
| # | Piece | Who | Guide | Done when |
|---|---|---|---|---|
| 1 | Theme tokens: realm names, the Completed green, then rarity and kind | Maintainer | [`css-theme-tokens.md`](../learning/css-theme-tokens.md) | its checklist |
| 2 | Draft and trim the name lists (any time from now) | Maintainer, with ChatGPT | [`realm-names.md`](../learning/realm-names.md), part 1 | a list file you like |
| 3 | The name picker and its tests, with the forest lists | Claude | — | below |
| 4 | Add the other lists | Maintainer | [`realm-names.md`](../learning/realm-names.md), part 2 | the name tests pass |
| 5 | Codex reviews this plan; the maintainer weighs the findings | Codex | — | done 2026-12-15, [below](#piece-5-what-the-review-changed) |
| 6 | The card's markup, the page scrolling and their tests | Claude | — | done 2026-12-15, [below](#piece-6-the-markup-claude) |
| 7 | The card's CSS, on the same branch once Claude has finished with it | Maintainer | [`css-realm-card.md`](../learning/css-realm-card.md) | done 2026-12-15 |
| 8 | Map thumbnails | Claude | — | later, see below |

Pieces 1–7 land before the public launch. D3 doesn't depend on them, so it can go in between. Pieces 3–4 and 6–7 are one pull request each.

## Piece 3: the name picker (Claude)
The patterns, pools and rules are in [`realm-names-design.md`](realm-names-design.md) (decided 2026-12-11).
- A pure function in `RealmWeaver.Generation`, drawing from its own `Fork("name")` stream (ADR 0002). The same seed and inputs always give the same name.
- Inputs: seed, biome, kind, and the recipe's **mob tags**. Not the coating's name, so a coating the GM invents works too. A tag with no list uses the neutral words.
- The name is chosen once, when the map is created, and saved as it is today (`RitualService.MapNameFor` is what it replaces). So editing the lists later never renames an existing map.
- It isn't part of `RealmDocument`, so `GeneratorLimits.Version` stays. If review finds it has to be, it bumps.
- Two maps can get the same name by chance. That's fine: the components line and the seed tell them apart.
- Tests:
  - the same seed gives the same name
  - every pattern's longest possible name is 44 characters or fewer
  - no word, or form of a word, is in two lists
  - every biome and mob type has a list
  - in 1,000 names, no more than 1 in 6 starts with "The"

## Piece 5: what the review changed
Codex reviewed the plan at `820bbbe` on 2026-12-15 and found four defects. Claude reproduced all four on a test page, using the app's stylesheets and the card CSS, at 1440, 844, 375 and 320px wide. The fixes below cleared them at every size. The name picker passed.

| Finding | Fix | Piece |
|---|---|---|
| **P1** Tabbing to a link can leave it hidden behind the sticky pager | Scroll padding on the page, as tall as the bars that cover it | 6 |
| **P1** On a phone, *Back to top* sits over **Next** | On Realms, the button floats above the pager | 6 |
| **P2** On a phone, a tag's tooltip runs off the left edge | Tooltips line up with the card, not with their own tag | 7, step 4 |
| **P2** A long component name makes the page scroll sideways | The whole card may break long words, not only the name | 7, step 2 |

## Piece 6: the markup (Claude)
- A new `.realm-card` class family, with a *Realm cards* comment at the end of `pages.css` for the CSS to go under, so the old `.realm-list` rules can't interfere. The contract is in the CSS guide.
- The Realms page leaves `.page-fill`: the list flows down the page, and the pager sticks to the bottom (above the tab bar on a phone, and following it when it hides).
- **Going back keeps your place** (the maintainer noticed it too): the tab, filters and page go in the address, so Back from a realm returns to the same list. The browser restores the scroll position.
  - Changing the tab, a filter or the page replaces the address instead of adding to the history, so Back leaves the list in one press.
  - The *← Realms* link on a realm's page returns to the same list too.
  - Switching role or player still starts at page 1. An address with a tab, filter or page that doesn't exist falls back to the default.
- **Opening a realm starts at its top.** Nothing resets the scroll today: on a short screen, a realm that's already loaded opens partway down its page. Once the whole list scrolls, that would happen on every screen. Only new navigation resets; Back keeps your place.
- **Nothing hides behind the bars.** Scroll padding keeps a focused link or tag clear of the header, the pager and the tab bar, and *Back to top* floats above the pager.
- *Completed* splits from the other tags, so each can sit in its own corner.
- Existing tests that find cards by `.realm-list` are updated, the end-to-end ones included.
- New tests:
  - the address keeps the tab, filters and page, and a bad address falls back
  - in a browser, at phone and desktop sizes: Tab and Shift+Tab never land on something hidden, **Next** can be clicked after scrolling with the bars shown and hidden, a realm opens at its top, and Back returns to the same place
- **The Components pages too, on short screens** (the maintainer's decision, 2026-12-15). On a phone held sideways they already had a sticky pager, with focus hiding behind it and the tab bar covering it. They get the same rules, and look the same.
- Both the GM and the player lists change, since they share the card.

## Piece 8: thumbnails, later
The map is drawn fresh on every request, and the demo runs 4 exports at once with 16 waiting, so a page of 25 could see some refused. They need small saved images first, and must use the **player view**, so a thumbnail never gives away markers.

## Known limits
- **Renaming.** A GM can rename a map on the Components page, but realms already woven keep the old name (ADR 0006). Decided 2026-12-11: the name belongs to the map, and a rename will show on every realm from it, with the generated name kept for reset. It's built after this plan, and amends ADR 0006 then. See [`realm-names-design.md`](realm-names-design.md), *Renaming*.

## For Codex: what to check
1. The whole-card link: is anything inside the card hard to reach with a mouse, keyboard or screen reader?
2. The sticky pager on a phone, with the tab bar and the demo banner.
3. Whether the name picker really leaves `RealmDocument` alone.
4. Anything above that contradicts an ADR or `DESIGN.md`.

The built pages have their own handoff: [`realms-list-verification.md`](realms-list-verification.md).

Label findings *defect* or *preference*. The settled choices at the top aren't up for review unless one causes a defect.
