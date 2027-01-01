# Your piece: the mirrors' gold bar and edge

> **Status:** done by the maintainer. The numbers here are the ones that shipped, and steps 2, 3 and 4 include what the review found. The markup is in `src/frontend/src/realms/RealmMirrorGroup.tsx`, and Claude's structural CSS is at the end of `src/frontend/src/pages.css`.

You'll colour the bar that folds a realm's mirrors away, and the edge that runs down the open list, as in the [mockup you approved](../design/mirrors-with-original/index.html). It's about 50 lines of CSS. The bar already folds, sticks and holds its place. **The look is yours.**

## What you're building
```
┌──────────────────────────────────────────────┐
│ ● FOREST · FIELD + DUNGEON                   │
│ Trailing Warren Beneath Hazelbower           │
│ Threat 1 · Quick Weave                       │
├──────────────────────────────────────────────┤
│ 12 mirrors of Trailing Warren …            ▴ │  ← __bar (gold tint)
├──────────────────────────────────────────────┤
┃ Light · Beast                       Threat 3 │  ← __row
┃ Beginner's Needle · Wheatgold Thread · …     │
┃──────────────────────────────────────────────│
┃ Water · Undead                     Threat 12 │
```
The heavy line on the left is the edge. The markup, simplified:
```html
<div class="mirror-group">
  <button class="mirror-group__bar" aria-expanded="true">12 mirrors of … ▾</button>
  <ul class="mirror-group__list">
    <li><a class="mirror-group__row" href="…">…</a></li>
  </ul>
</div>
```

## Before you start
1. Get the branch: `git switch feature/mirror-groups-page`.
2. Run the app. Any way you usually do is fine.
3. You need an original with several mirrors. If you have none, open a realm's map in Quick Weave and roll a few mirrors of it.
4. Open **Realms** and find that realm. Its bar is grey, and so is its list.
5. In `pages.css`, go to the very end. Your CSS goes **below** the comment *The mirrors' colours*. Some of your rules tie with Claude's above, and the later rule wins.

Save and look after every step.

## Steps

**1. Tint the bar.**
```css
.mirror-group__bar {
  border-top-color: color-mix(in srgb, var(--warn) 65%, var(--surface));
  background: var(--warn-bg);
  color: var(--warn);
  font-size: var(--fs-sm);
  font-weight: 600;
}
```
`--warn` and `--warn-bg` are the Mirror tag's own colours, so the bar says "mirror" without a tag. `color-mix` makes a softer gold: 65% gold, the rest the card's colour.

The background must be **solid**, because the rows scroll behind the bar. `--warn-bg` is mixed with `--surface`, so it is. Mixing with `transparent` would let the rows show through.

*Check:* open the list and scroll. The bar sticks under the header, and no text shows through it.

**2. Answer the mouse, and close the bar off when it's open.**
```css
.mirror-group__bar:hover {
  background: color-mix(in srgb, var(--warn) 28%, var(--surface));
  color: var(--text);
}

.mirror-group__bar[aria-expanded='true'] {
  border-bottom: 1px solid color-mix(in srgb, var(--warn) 65%, var(--surface));
}
```
`[aria-expanded='true']` selects the button by the same attribute a screen reader announces. There's no extra "open" class that could disagree with it.

The text changes too, because gold on a stronger gold gets hard to read. In Parchment, gold text on the 28% tint has a contrast of 3.86, and text this size needs 4.5. `--text` gives 10.96.

*Check:* the bar's tint gets stronger when you point at it, and its text is still easy to read in Parchment. The line under it shows only while the list is open.

**3. Draw the edge.**
```css
.mirror-group__list {
  border-left: 3px solid var(--warn);
}

.mirror-group__row {
  padding-left: calc(1rem - 3px);
}

.mirror-group__list:last-child {
  border-radius: 0 0 calc(var(--r-card) - 1px) calc(var(--r-card) - 1px);
}
```
The edge takes 3px, which pushes the rows' text to the right. Taking 3px off the rows' padding puts it back in line with the text above.

The radius keeps the edge inside the card's rounded corner. It's 1px less than the card's, because the list sits inside the card's 1px border. `:last-child` is there because a "These are the newest…" line sometimes follows the list, and then the list's corners stay square.

*Check:* the first letter of each row lines up with the first letter of the realm's name, and at the bottom the edge follows the card's corner.

**4. Separate the rows, and answer the mouse.**
```css
.mirror-group__list li + li {
  border-top: 1px solid var(--border);
}

.mirror-group__row:hover {
  background: var(--surface-hover);
}

.mirror-group__row:hover .mirror-group__with {
  color: var(--text-2);
}

.mirror-group__list:last-child li:last-child .mirror-group__row:hover {
  border-radius: 0 0 calc(var(--r-card) - 1px) calc(var(--r-card) - 4px) / 0 0 calc(var(--r-card) - 1px) calc(var(--r-card) - 1px);
}
```
- `li + li` means "a row that comes after another row", so the first one doesn't get a second line under the bar.
- The components line darkens on hover for the same reason as the bar's text: in Parchment, `--muted` on `--surface-hover` is only 4.34.
- The last rule rounds the last row's background. The edge takes 3px from the side and nothing from the bottom, so the corner inside it is narrower than it is tall. In `border-radius`, the widths go before the `/` and the heights after it.

*Check:* there's a line between rows and none above the first. Point at the last row: its background stays inside the corner and doesn't cover the edge.

## Done when
- [ ] All four checks pass.
- [ ] You've looked at it in all seven themes, Parchment especially, and in a window 375 pixels wide.
- [ ] You can press Tab onto the bar and the rows, and see the outline on each.
- [ ] In `src/frontend`: `npm run lint`, `npm test` and `npm run build` pass.
- [ ] Commit. (Suggested message: `Colour the mirrors' bar and edge`)

## Make it yours
Easy things to try: `28%` (how strong the bar's hover tint is), the edge's `3px` (change it in the padding too, and the `- 4px` in the last row's corner, which is the edge plus the card's 1px border), or a `transition: background 0.12s` on the rows. If you add a transition to the **bar**, write `transition: top 0.2s ease, background 0.12s`. Claude's rule already animates `top`, and a second `transition` replaces the first instead of adding to it.

## If something's wrong
- **Nothing changes:** your CSS is above Claude's. Move it to the end of the file.
- **Rows show through the bar:** its background is see-through. See step 1.
- **The bar doesn't stick:** something around it has `overflow: hidden`. A sticky element sticks inside the nearest ancestor that clips or scrolls, so the card must not clip. That's why the bar, the list and the last row round their own corners.

## Trade-offs
The colour now means two things: *Mirror*, and a warning such as "Mismatched components". The bar's words keep them apart, and no new token is needed. If they ever get confused, a `--mirror` token would be the fix, and only these rules and the Mirror tag would change.
