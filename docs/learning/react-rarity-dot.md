# Your piece: the rarity dot

You'll build one small React component, `RarityDot`, and use it everywhere the app shows a component's rarity. On the Player page, a card's coloured edge will then show the component's kind instead of its rarity. It's one new component, some CSS, four small edits and one test.

This follows on from [`css-theme-tokens.md`](css-theme-tokens.md), so start once PR #115 is merged.

## Why
`DESIGN.md` (*Rarity and kind*) gives each colour one shape and one meaning:
- **A coloured edge means kind** (Needle, Thread, Coating, Map).
- **A coloured dot means rarity**, always with the rarity's word beside it.

The word matters. Today the Player page shows rarity only as the colour of the card's edge, so anyone who can't tell the colours apart doesn't see it. WCAG calls this *use of colour* (1.4.1): colour can add to a meaning, but it can't be the only way to show it. The dot adds the colour, and the word carries the meaning.

## The goal
| Where | Today | After |
|---|---|---|
| Player page cards | edge = rarity, no word | edge = kind; a dot and the rarity's word under the name |
| A filled Ritual slot | "Rare · you have 2" | the same, with a dot before "Rare" |
| Components tables (GM and player) | "Rare" | a dot and "Rare" |
| An item's dialog (Player page) | "Thread · Rare · …" | a dot before "Rare" |
| Ritual chips | kind edge | unchanged: no dot (too small for the word) |

**Done when:**
- [ ] `RarityDot` exists and every place in the table uses it.
- [ ] Player cards have a kind edge, the same colours as the Ritual chips.
- [ ] No `.item--uncommon` (or other rarity) rules are left in `pages.css`.
- [ ] Your new test passes, and so do `npm run lint`, `npm test` and `npm run build`.
- [ ] You've looked at the Player page, the Ritual page and both Components pages in at least Ember and Parchment.

## Steps
Make a branch from an up-to-date `main` (`git switch main`, `git pull`, `git switch -c rarity-dot`), run the app (`AGENTS.md`, *Commands*) and work in `src/frontend`.

### 1. The component
Create **`src/components/RarityDot.tsx`**:

```tsx
import type { Rarity } from '../api/types'
import { label } from '../api/types'

/** A component's rarity: a dot in its colour, then its word. The word carries the meaning; the dot only adds colour. */
export function RarityDot({ rarity }: { rarity: Rarity }) {
  return (
    <span className={`rarity rarity--${rarity}`}>
      <span className="rarity__dot" aria-hidden="true" />
      {label(rarity)}
    </span>
  )
}
```

What each part is doing:
- **`{ rarity }: { rarity: Rarity }`** is the component's *props*: what the caller passes in, as in `<RarityDot rarity="epic" />`. `Rarity` is the type generated from the API, so TypeScript stops you passing `"ultra"`.
- **`rarity--${rarity}`** builds a class such as `rarity--epic`, which the CSS in step 2 turns into a colour. It's the same pattern as `chip--thread` on the Ritual page.
- **`aria-hidden="true"`** hides the dot from screen readers. It's decoration, and the word right after it already says the rarity.
- **`label(rarity)`** turns `epic` into `Epic`, the same helper the rest of the app uses.

### 2. The styles
In **`src/pages.css`**, after the `.chip__qty` rule, add:

```css
/* A rarity (RarityDot.tsx): a dot in the rarity's colour, then its word. */
.rarity {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  white-space: nowrap;
}

.rarity__dot {
  flex: none;
  width: 0.6rem;
  height: 0.6rem;
  border-radius: 50%;
  background: var(--dot);
}

.rarity--common {
  --dot: var(--rarity-common);
}

.rarity--uncommon {
  --dot: var(--rarity-uncommon);
}

.rarity--rare {
  --dot: var(--rarity-rare);
}

.rarity--epic {
  --dot: var(--rarity-epic);
}

.rarity--legendary {
  --dot: var(--rarity-legendary);
}
```
`--dot` is a *local* custom property: each `.rarity--*` class sets it, and `.rarity__dot` reads it. One rule draws the dot and five rules pick its colour, so you write the dot's size and shape once. `flex: none` stops the dot shrinking when the line is tight. `white-space: nowrap` keeps the dot and its word together.

### 3. The Player page: dot under the name, kind on the edge
In **`src/player/PlayerPage.tsx`**, import the component with the others:
```tsx
import { RarityDot } from '../components/RarityDot'
```
In the `Inventory` function, change the card's class from rarity to kind:
```tsx
<li key={item.component.id} className={`item item--${item.component.type}`}>
```
Then replace the line `<span className="muted">{describe(item.component)}</span>` with:
```tsx
<span className="item__meta muted">
  <RarityDot rarity={item.component.rarity} />
  <span>{describe(item.component)}</span>
</span>
```
The details get their own `<span>`. An existing test finds the text "Field + Dungeon · Threat 3", and Testing Library matches the text of one element. If the dot and the details shared a span, that text would be split across two elements and the test would fail.

In **`src/pages.css`**, replace the four `.item--uncommon` … `.item--legendary` rules with the kinds, and add the meta line:
```css
.item--needle {
  border-left-color: var(--kind-needle);
}

.item--thread {
  border-left-color: var(--kind-thread);
}

.item--coating {
  border-left-color: var(--kind-coating);
}

.item--map {
  border-left-color: var(--kind-map);
}

.item__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.15rem 0.6rem;
}
```
The `gap` puts space between the rarity and the details, so they need no "·" between them. `flex-wrap` lets the details drop to a second line on a narrow card. `.item .muted` already makes the line span the card's full width.

*Check:* each card has its kind's colour on the edge (the same as the Ritual chips), and a dot with its word under the name.

### 4. The other places
Each is a swap of `label(…rarity)` for `<RarityDot rarity={…} />`, plus the import (the path is `'../components/RarityDot'` from all three folders).

- **`src/ritual/RitualSlots.tsx`**, in the filled slot:
  ```tsx
  <span className="slot__meta">
    <RarityDot rarity={filled.component.rarity} /> · you have {filled.ownedQuantity}
  </span>
  ```
- **`src/catalog/ComponentsPage.tsx`** and **`src/catalog/PlayerComponentsPage.tsx`**, the rarity cell:
  ```tsx
  <td><RarityDot rarity={c.rarity} /></td>
  ```
- **`src/player/ItemModal.tsx`**, the first line of the dialog:
  ```tsx
  {label(component.type)} · <RarityDot rarity={component.rarity} />
  ```

`label` is still used elsewhere in those files, so leave its import alone. Lint tells you if an import becomes unused.

### 5. The test
In **`src/player/PlayerPage.test.tsx`**, add inside `describe('Player page', …)`:

```tsx
it('shows an item’s rarity as a word and its kind on the edge', async () => {
  const epicMoss = { ...moss, rarity: 'epic' as const }
  fakeApi(routes(true, { 'GET /api/players/:id/inventory': inventory.map((i) => (i.component.id === moss.id ? owned(epicMoss, 3) : i)) }))
  renderApp('/player')

  const threads = await screen.findByRole('region', { name: 'Threads' })
  const card = within(threads).getByRole('button', { name: `Open ${moss.name}` }).closest('li')!
  expect(within(card).getByText('Epic')).toBeInTheDocument()
  expect(card).toHaveClass('item--thread')
})
```
What it's doing:
- **`{ ...moss, rarity: 'epic' as const }`** copies the test thread and changes one field. The shared fixtures are all Common, and Common would pass even if your code always printed "Common". `as const` tells TypeScript it's the exact value `'epic'`, not any string.
- **`findByRole('region', { name: 'Threads' })`** waits for the Threads card group. `find…` waits for the fake API to answer, and `get…` doesn't wait.
- **`.closest('li')!`** goes from the name's button up to its card. The `!` tells TypeScript you're sure there is one.
- **The two checks:** the word is there (what a screen reader reads), and the edge's class is the kind.

Run `npm test`. To check the test really tests something, change `item--${item.component.type}` back to `rarity`: the test should fail. Then change it back.

### 6. Check and commit
Run `npm run lint`, `npm test` and `npm run build`, and look at the four pages in Ember and Parchment. (Suggested messages: `Show rarity as a dot and its word` for steps 1–2 and 4, `Give player cards a kind edge` for steps 3 and 5, or one commit for all of it.)

## If something's wrong
- **No dot, but the word shows:** the `.rarity--*` class doesn't match. Inspect the element: the class should be `rarity rarity--epic`, and `--dot` should appear in the Styles panel.
- **The dot is squashed into an oval:** `flex: none` is missing on `.rarity__dot`.
- **An old test can't find its text:** the dot and the text share one element. Give the text its own `<span>`, as in step 3.
- **Cards have no coloured edge:** the class is still `item--${…rarity}`, or the `.item--needle` rules are missing.

## Trade-offs
A component for one dot and one word can seem like a lot. But it puts the rule ("the dot never appears without its word") in one file, so a new page can't break it by accident. And if the design changes, for example to a dot with a ring for Legendary, it changes in one place. The cost is an import in each file that uses it.
