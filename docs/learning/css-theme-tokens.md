# Your piece: the theme tokens (UI-1)

There are three parts, smallest first. You'll make links ivory, and blue on hover. You'll give **Completed** its green. Then you'll turn eight hard-coded colours into theme tokens, and add a ninth for Common, so rarity and component kind look right in all seven themes. It's CSS and one test, with no React. **The colours are yours:** you've already chosen parts 1 and 2, and part 3 says how to wire them up, not what to choose.

## What a token is, and why we use them
A token is a CSS custom property: a named value such as `--accent`. Each theme block in `src/frontend/src/index.css` sets the same names to different colours, and components only use the names. Switching theme swaps the values, and nothing else has to know.

Some colours skipped this. In `pages.css`, a rare item is always `#4a78c2`, in dark Ember and in light Parchment. It's also the same blue as the Map chip, so one colour means two things:

| Colour | Means | and also |
|---|---|---|
| `#3f9b5a` | uncommon (rarity) | thread (kind) |
| `#4a78c2` | rare (rarity) | map (kind) |

## The goal
Links and Completed get their colours from tokens. Then nine more in every theme: `--rarity-common`, `--rarity-uncommon`, `--rarity-rare`, `--rarity-epic` and `--rarity-legendary`; `--kind-needle`, `--kind-thread`, `--kind-coating` and `--kind-map`.

**Done when:**
- [ ] Links use `--link`, and `--link-hover` on hover and keyboard focus (part 1's update).
- [ ] Completed is green in every theme.
- [ ] No hex colours are left in the `.chip--*` and `.item--*` rules in `pages.css`.
- [ ] Every theme sets all nine rarity and kind tokens, and within a theme no two share a colour.
- [ ] The contrast test covers them, and `npm test` passes.
- [ ] You've looked at the Player page (rarity) and the Ritual page (kind) in every theme.

## Steps
Your branch, `theme-tokens`, is already set up: `git switch theme-tokens`. Run the app (`AGENTS.md`, *Commands*) and work in `src/frontend`.

### Part 1: the realm-name tokens (the warm-up)
> **Update, 2026-12-11.** You finished this, then chose the same look for **every** link (`DESIGN.md`, *Links*). So `--link` and `--link-hover` replace the two `--realm-name` tokens, the global link rules in `index.css` use them, the `.realm-list__head a` rules go, and the contrast test checks `link-hover`. The steps below are the original version.

A token can point at another token. That's called an *alias*. Each theme already has a good text colour (`--text`) and a good light blue (`--info-hover`; on Parchment it's a dark blue), so you don't need a single new hex value. One pair of lines covers all seven themes.

**1. Name the two roles.** In `src/index.css`, find the comment *Roles built on the palette* in the first block (`:root`). Under `--field-border`, add:
```css
  --realm-name: var(--text);
  --realm-name-hover: var(--info-hover);
```
Why not use `var(--text)` directly on the card? Because the name says what the colour is *for*. If you change your mind later, you change one line.

**2. Use them.** In `src/pages.css`, find the `.realm-list__head` rule and add these below it:
```css
.realm-list__head a {
  color: var(--realm-name);
}

.realm-list__head a:is(:hover, :focus-visible) {
  color: var(--realm-name-hover);
}
```
`.realm-list__head a` means "a link inside a realm card's top line", so links everywhere else keep `--link`. `:focus-visible` is the keyboard's version of hover, so someone using Tab sees the change too.

**3. Look.** Open the Realms page. Names are ivory, and turn blue with an underline when you hover or Tab to them. Switch to Parchment: names should be near black, then dark blue.

**4. Test it.** In `src/theme/themeContrast.test.ts`, add to `textPairs`, under the `link` line:
```ts
  ['realm-name', ['surface', 'surface-hover']],
  ['realm-name-hover', ['surface', 'surface-hover']],
```
Run `npm test`. Everything should pass: the test follows the alias to each theme's real colour.

**5. Commit.** (Suggested message: `Give realm names their own theme colours`.)

### Part 2: Completed's green
This one can't be an alias: you picked a particular green for each theme, so each theme block gets its own pair.

It also fixes a bug. Completed was always meant to be green, but every tag shows amber. The rule `.map-tag--completed` says green, and further down the file `.map-tag` says amber. Both are one class, so they're equally strong (the same *specificity*), and then **the later one wins**.

**1. Add the colours.** In `src/index.css`, at the end of each theme's block (after `--highlight`), add its two lines:

| Theme's block | `--completed` | `--completed-edge` |
|---|---|---|
| `ember` | `#c8ecb8` | `#576849` |
| `arcana` | `#c0ecc4` | `#4c6b62` |
| `gilded` | `#bfeec9` | `#44706a` |
| `emerald` | `#def2a6` | `#6c8440` |
| `abyss` | `#cdf2a8` | `#4d7d55` |
| `arcane` | `#b6f0cf` | `#4a7678` |
| `parchment` | `#2b6840` | `#9dbd9c` |

Ember's, for example:
```css
  --completed: #c8ecb8;
  --completed-edge: #576849;
```

**2. Use them.** In `src/pages.css`, find `.map-tag--completed` and replace the whole rule with:
```css
.realm-tags .map-tag--completed {
  border: 0.5px solid var(--completed-edge);
  background: transparent;
  color: var(--completed);
}
```
Two classes beat one, so `.realm-tags .map-tag--completed` now wins wherever it sits in the file.

**3. Look.** On the Realms page, Completed is pale green with a thin edge. Try all seven themes.

**4. Test it.** In `themeContrast.test.ts`, add to `textPairs`:
```ts
  ['completed', ['surface', 'surface-hover']],
```
Run `npm test`. It should pass. "Isn't set" means a theme is missing its pair.

**5. Commit.** (Suggested message: `Show Completed in green in every theme`.)

### Part 3: the rarity and kind tokens

**1. Move today's colours into tokens first, changing nothing you can see.** In `index.css`, find the Ember block (`:where(:root), [data-theme='ember']`). After `--highlight`, add:
```css
  --rarity-common: #a19b91;
  --rarity-uncommon: #3f9b5a;
  --rarity-rare: #4a78c2;
  --rarity-epic: #8a4fc2;
  --rarity-legendary: #d08a1e;
  --kind-needle: #8a8a8a;
  --kind-thread: #3f9b5a;
  --kind-coating: #b8743a;
  --kind-map: #4a78c2;
```
`--rarity-common` is new, and its grey is only a starting value. Nothing uses it until the rarity dots are built (`DESIGN.md`, *Rarity and kind*).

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
  ['rarity-common', ['surface']],
  ['rarity-uncommon', ['surface']],
  // ...and the other seven
```
Run `npm test`. **Ember passes and the other six themes fail with "isn't set in the … theme".** That's expected: the browser falls back to Ember's colours, but the test wants each theme to set its own. It's your to-do list for step 4.

Once a theme sets a colour, the test wants 3:1 against the card behind, the WCAG minimum for a graphic that carries meaning. If you only copied today's colours everywhere, two would fail on Parchment: legendary (2.8) and Common's starting grey (2.7).

**4. Choose colours, one theme at a time.** Copy the nine lines into a theme's block and change the values until you like them and the test passes. Ideas to take or leave:
- Dark themes want lighter colours, and Parchment wants darker ones.
- Keep the familiar order for rarity (green, blue, purple, gold). Players know it from other games.
- Pick kinds from hues rarity doesn't use, such as teal, copper or rose.
- In the browser's dev tools, click a colour swatch in the Styles panel to try values live.

**5. Check it.** Look at both pages in every theme, then run `npm run lint`, `npm test` and `npm run build`.

## If something's wrong
- **A colour didn't change:** inspect the element. A crossed-out rule means a later one wins; an invalid `var()` usually means a typo in the token's name.
- **The test says a token "isn't set":** if you haven't done that theme yet, carry on with step 4. Otherwise its name differs between the test and `index.css`, or the value isn't a six-digit hex.

## Trade-offs
The rarity and kind tokens cost nine values per theme, so an eighth theme means choosing nine more. In return, each colour has one home and one meaning, and the test can check every theme at once.
