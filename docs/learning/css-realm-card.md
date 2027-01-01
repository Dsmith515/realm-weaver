# Your piece: the realm card's CSS

> **Status:** built (2026-12-15). The CSS is at the end of `src/frontend/src/pages.css`, and the markup is in `src/frontend/src/realms/RealmCard.tsx`. Since then the *Original realm* link has gone: mirrors now fold under their original ([`css-mirror-group.md`](css-mirror-group.md)).

You'll style the new realm cards: two columns, a quieter layout, and a card that opens its realm wherever you click. It's all CSS, in `src/frontend/src/pages.css`. **The look is yours:** type what's here, see it work, then change what you like. The plan is in [`realms-list-plan.md`](../design/realms-list-plan.md).

Do [`css-theme-tokens.md`](css-theme-tokens.md) first: this uses `--link` and `--link-hover` from it.

## What you're building
```
┌──────────────────────────────────────────────────────────┐
│ ● FOREST · FIELD + DUNGEON                (Completed ×2) │  ← __top
│ Aldermere and the Gallows Crypts   Original realm ↗      │  ← __name, __original
│ Beginner's Needle · Sandspun Thread · Goblin Tallow      │  ← __components
│ ──────────────────────────────────────────────────────── │
│ Threat 3 +2 · Quick Weave              (Mirror) (Unique) │  ← __foot
└──────────────────────────────────────────────────────────┘
```

The markup Claude gives you, simplified:
```html
<ul class="realm-cards">
  <li class="realm-card">
    <div class="realm-card__top">
      <p class="realm-card__biome biome--forest">Forest · Field + Dungeon</p>
      <ul class="realm-tags">…Completed…</ul>
    </div>
    <p>
      <a class="realm-card__name" href="…">Aldermere and the Gallows Crypts</a>
      <a class="realm-card__original" href="…">Original realm ↗</a>
    </p>
    <p class="realm-card__components">Beginner's Needle · …</p>
    <div class="realm-card__foot">
      <p class="realm-card__facts"><span class="realm-card__threat">Threat 3 +2</span> · Quick Weave</p>
      <ul class="realm-tags">…Mirror, Unique…</ul>
    </div>
  </li>
</ul>
```
`biome--forest` already exists: it sets `--biome` to that biome's colour.

## Steps
Get the branch: `git switch realms-list`. Run the app and open Realms. The cards will look bare; that's right. Add each block to `pages.css`, below the comment *Realm cards* that Claude leaves at the **end** of the file (some rules tie with earlier ones, and the later rule wins). Look after every step.

**1. Put the cards in a grid.**
```css
.realm-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 26rem), 1fr));
  gap: 0.625rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
```
`auto-fill` means "as many columns as fit, each at least 26rem wide". So a wide screen gets two, a phone gets one, and you don't need a media query. The inner `min(100%, 26rem)` stops a card being wider than a small phone.

*Check:* narrow the window. Two columns become one, with no sideways scrolling.

**2. Make each one a card.**
```css
.realm-card {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 0.8rem 1rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-card);
  overflow-wrap: anywhere;
}

.realm-card p {
  margin: 0;
}

.realm-card__top,
.realm-card__foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.25rem 0.75rem;
}

.realm-card__foot {
  margin-top: auto;
  padding-top: 0.5rem;
  border-top: 1px solid var(--border);
}
```
- `space-between` pushes the tags to the right corner, and `flex-wrap` lets them drop to a new line on a phone.
- `margin-top: auto` on the foot soaks up spare height, so two cards side by side line up along the bottom.
- `overflow-wrap: anywhere` lets a very long word break onto the next line. A component's name can be 100 characters, and without this one long word makes the whole page scroll sideways. Everything inside the card inherits it.
- `position: relative` does nothing you can see yet. Step 4 needs it.

*Check:* Completed is upper right, the other tags lower right.

**3. Give the words an order of importance.** The name should be what you see first.
```css
.realm-card__biome {
  color: color-mix(in srgb, var(--biome) 65%, var(--text));
  font-size: var(--fs-sm);
  font-weight: 600;
  text-transform: uppercase;
}

.realm-card__biome::before {
  content: '';
  display: inline-block;
  width: 9px;
  height: 9px;
  margin-right: 0.45rem;
  border-radius: 50%;
  background: var(--biome);
}

[data-theme='parchment'] .realm-card__biome {
  color: color-mix(in srgb, var(--biome) 40%, var(--text));
}

.realm-card__name {
  color: var(--link);
  font-weight: 600;
  text-decoration: none;
  margin-right: 0.5rem;
}

.realm-card__original {
  color: var(--warn);
  font-size: var(--fs-sm);
  white-space: nowrap;
  text-decoration: none;
}

.realm-card__original:is(:hover, :focus-visible) {
  text-decoration: underline;
}

.realm-card__components {
  padding-bottom: 0.6rem;
}

.realm-card__components,
.realm-card__facts {
  color: var(--muted);
  font-size: var(--fs-sm);
}

.realm-card__threat {
  color: var(--text-2);
  font-weight: 600;
}
```
The name needs `text-decoration: none` because `index.css` underlines every link inside a paragraph, so links in a sentence stand out. Step 5 brings the underline back on hover. The gap before *Original realm* is the name's right margin: as a left margin on the link, it would show as an indent when the link wraps onto its own line.

Parchment gets its own biome colour because the pale ones (tundra's ice blue) are too faint on cream.

*Check:* try all seven themes, Parchment especially.

**4. Make the whole card open the realm.** This is the interesting one.
```css
.realm-card__name::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--r-card);
}

.realm-card__original {
  position: relative;
  z-index: 1;
}

.realm-card .map-tag {
  position: static;
  z-index: 1;
}

.realm-card .map-tag:is(:hover, :focus-visible) {
  z-index: 4;
}

.realm-card .map-tag[data-tip]::after {
  display: block;
  top: auto;
  right: 1rem;
  left: auto;
  box-sizing: border-box;
  max-width: min(22rem, calc(100% - 2rem));
  margin-top: 0.35rem;
}
```
You might expect to wrap the card in a link. But a mirror's card has a second link, and a link inside a link isn't allowed in HTML. Instead, the name's link gets an invisible layer (`::after`) that **stretches over the whole card**. `inset: 0` means "reach every edge of the nearest `position: relative` parent", which is why step 2 set that on the card.

That layer covers everything, so the original's link and the tags are lifted above it with `z-index`. A tag you hover or focus goes up to 4, so its tooltip isn't hidden behind its neighbour, or behind the paging bar when the card is at the bottom of the screen (the bar is at 3).

The tooltip is the tricky part. It's placed from the nearest positioned parent, and normally that's its own tag. On a phone, a tooltip that starts at a tag in the middle of the card runs off the screen. So:
- `position: static` on the tag takes it out of the running, and the next positioned parent is **the card**. (`z-index` usually does nothing on a `static` element. It works here because the tags sit in a flex row, and flex items are an exception.)
- `right: 1rem` then means "1rem in from the card's right edge", and `100%` in `max-width` means the card's width. So the tooltip can't leave the card sideways.
- `top: auto` leaves it at the height where it would naturally sit: just under its tag.

*Check:* click an empty part of a card: the realm opens. Click *Original realm*: the original opens. Hover every tag, then do it again with the window 375 and 320 pixels wide: each tooltip shows in full. Scroll so a card's tags sit right above the paging bar, and hover those too.

**5. Show that it's clickable.**
```css
.realm-card:has(.realm-card__name:is(:hover, :focus-visible)) {
  background: var(--surface-hover);
  border-color: var(--link-hover);
}

.realm-card__name:is(:hover, :focus-visible) {
  color: var(--link-hover);
  text-decoration: underline;
}

.realm-card:has(.realm-card__name:is(:hover, :focus-visible)) :is(.realm-card__components, .realm-card__facts) {
  color: var(--text-2);
}

.realm-card:has(.realm-card__name:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.realm-card__name:focus-visible {
  outline: none;
}
```
`:has()` styles the card according to what's happening **inside** it: "a card whose name is hovered". The stretched layer is part of the name, so hovering anywhere on the card counts. Over *Original realm* the card goes dark again, which tells you that link goes somewhere else.

The last two rules move the keyboard's outline from the name to the whole card. Never remove an outline without putting one back.

*Check:* press Tab through the list. Each card lights up with an outline, and a mirror has a second stop on its link.

## Done when
- [ ] All five checks pass.
- [ ] You've looked at the GM's and the player's Realms pages, in every theme, and on a phone-sized window.
- [ ] `npm run lint`, `npm test` and `npm run build` pass.
- [ ] Commit. (Suggested message: `Style the realm cards`.)

## Make it yours
Easy things to try: `26rem` (when it becomes one column), the card's `padding`, the `gap`, dropping `text-transform: uppercase`, or a `transition: background 0.12s` on `.realm-card`.

## If something's wrong
- **Clicking opens the same realm wherever you click:** `.realm-card` is missing `position: relative`, so the invisible layer covers the whole page.
- **Original realm opens the mirror instead:** it's under the layer. Check the `z-index` rule in step 4.
- **A tooltip runs off the screen:** its tag, or something between the tag and the card, has `position: relative`. Only the card should.
- **Nothing changes on hover:** check that `--link-hover` exists. A misspelt token fails silently.

## Trade-offs
Text on the card is hard to select, because the invisible layer is in the way, and clicking a tag does nothing. In return the target is the whole card, and the HTML stays simple for screen readers: one link per place you can go.
