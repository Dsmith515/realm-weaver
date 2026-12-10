# Your piece: the rarity and kind tokens (UI-1)

You'll turn eight hard-coded colours into theme tokens, so rarity and component kind look right in all seven themes. It's CSS and one test, with no React. **The colours are yours.** The steps below say how to wire them up, not what to choose.

## What a token is, and why we use them
A token is a CSS custom property: a named value such as `--accent`. Each theme block in `src/frontend/src/index.css` sets the same names to different colours, and components only use the names. Switching theme swaps the values, and nothing else has to know.

Some colours skipped this. In `pages.css`, a rare item is always `#4a78c2`, in dark Ember and in light Parchment. It's also the same blue as the Map chip, so one colour means two things:

| Colour | Means | and also |
|---|---|---|
| `#3f9b5a` | uncommon (rarity) | thread (kind) |
| `#4a78c2` | rare (rarity) | map (kind) |

## The goal
Eight tokens in every theme: `--rarity-uncommon`, `--rarity-rare`, `--rarity-epic` and `--rarity-legendary`; `--kind-needle`, `--kind-thread`, `--kind-coating` and `--kind-map`. (Common has no colour of its own: it keeps the plain border.)

**Done when:**
- [ ] No hex colours are left in the `.chip--*` and `.item--*` rules in `pages.css`.
- [ ] Every theme sets all eight, and within a theme no two share a colour.
- [ ] The contrast test covers them, and `npm test` passes.
- [ ] You've looked at the Player page (rarity) and the Ritual page (kind) in every theme.

## Steps
Start a branch from an up-to-date `main`: `git switch main`, `git pull`, then `git switch -c rarity-tokens`. Run the app (`AGENTS.md`, *Commands*) and work in `src/frontend`.

**1. Move today's colours into tokens first, changing nothing you can see.** In `index.css`, find the Ember block (`:where(:root), [data-theme='ember']`). After `--highlight`, add:
```css
  --rarity-uncommon: #3f9b5a;
  --rarity-rare: #4a78c2;
  --rarity-epic: #8a4fc2;
  --rarity-legendary: #d08a1e;
  --kind-needle: #8a8a8a;
  --kind-thread: #3f9b5a;
  --kind-coating: #b8743a;
  --kind-map: #4a78c2;
```
Ember is also the default, so a theme that doesn't set a token yet falls back to Ember's. That's why nothing breaks while you're halfway through.

**2. Use them.** In `pages.css`, search for `.chip--needle` and `.item--uncommon`. Replace each hex with its token, for example:
```css
.chip--thread {
  border-left-color: var(--kind-thread);
}

.item--rare {
  border-left-color: var(--rarity-rare);
}
```
Reload. Everything should look exactly as before. Commit here: moving and changing in separate commits makes each easy to review. (Suggested message: `Read rarity and kind colours from theme tokens`.)

**3. Add the test.** In `src/theme/themeContrast.test.ts`, add to `edgePairs`:
```ts
  ['rarity-uncommon', ['surface']],
  ['rarity-rare', ['surface']],
  // ...and the other six
```
Run `npm test`. It wants 3:1 against the card behind, the WCAG minimum for a graphic that carries meaning. **Some will fail**, and that's useful: the test is telling you which of today's colours are too dim, and in which themes.

**4. Choose colours, one theme at a time.** Copy the eight lines into a theme's block and change the values until you like them and the test passes. Ideas to take or leave:
- Dark themes want lighter colours, and Parchment wants darker ones.
- Keep the familiar order for rarity (green, blue, purple, gold). Players know it from other games.
- Pick kinds from hues rarity doesn't use, such as teal, copper or rose.
- In the browser's dev tools, click a colour swatch in the Styles panel to try values live.

**5. Check it.** Look at both pages in every theme, then run `npm run lint`, `npm test` and `npm run build`.

## If something's wrong
- **A colour didn't change:** inspect the element. A crossed-out rule means a later one wins; an invalid `var()` usually means a typo in the token's name.
- **The test says a token "isn't set":** its name differs between the test and `index.css`, or the value isn't a six-digit hex.

## Trade-offs
Tokens cost eight values per theme, so an eighth theme means choosing eight more. In return, each colour has one home and one meaning, and the test can check every theme at once.
