# Your piece: the demo banner (D2d)

> **Status:** built (2026-12-08), including the section 9 stretch. Approved with the D2 plan (2026-12-04; now in the [roadmap](../roadmap.md)). Before it was built: D2a to D2c have merged, so the `useDemoStatus()` hook, `GET /api/demo`, the pause switch and the "Demo feedback" form all exist. Checked against `main` at `faa7aeb` (2026-12-08): the code below passes its tests, lint and the build as written.

You'll build one React component, its styles, its tests, and put it in the app shell. It's small, but it touches everything a React feature does: data from a hook, conditional rendering, formatting for the visitor's locale, CSS with the theme tokens, accessibility, and tests. The guide gives the code with an explanation of each part. Type it rather than paste it, and change what you disagree with: **the look and the copy are yours** (AGENTS.md). What follows is a recommendation with alternatives, not a spec. Try your own ideas freely. Claude and Codex may critique or suggest when they review it, but you decide.

## 1. The brief
**Who sees it:** anyone visiting `realmweavernexus.com`, often someone you sent the link to, who has never seen the app.

**Its job,** from ADR 0015, in order of importance:
1. **This is a demo, and it doesn't keep your work:** everything resets every night, at a time shown in the visitor's own time zone.
2. **Don't enter personal information** (player notes are free text).
3. **Tell us what you think:** a link to the "Demo feedback" issue form.
4. **When the demo is paused** (the maintenance switch), say so instead, and that changes are off for now.

**The constraint:** the map is the product (DESIGN.md), and the realm page is laid out to fill the first screen. The banner must not compete with it. So it's **one slim line** on a desktop (two on a phone), part of the app's chrome, and it **scrolls away** with the page.

### The recommended design
This is a starting point from Claude's design pass. Everything here is a proposal for you to accept or change.

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ Public demo. Everything here resets every night at 3:00 AM CST.                      │
│ Don't enter personal details.                                         Send feedback  │
├ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┤  ← the stitched seam
│ ☰  ◈ REALM WEAVER                                         GM | Player   ◐  ●         │  ← the existing header
└──────────────────────────────────────────────────────────────────────────────────────┘
```

- **Quiet, in the header's own colours.** The same background as the header (`--bar`), muted text (`--muted`), and only the two facts that matter, "Public demo." and the time, in the normal text colour. It reads as part of the app, not as a warning bolted on.
- **One distinctive detail: a stitched seam.** The bottom edge is a dashed line in the accent colour, like a tacking stitch. It separates the notice from the app, and it fits an app about weaving, where a yellow warning stripe wouldn't. It's the only decoration; everything else stays plain.
- **Plain copy, sentence case.** Say what happens, without jargon: "resets", not "is ephemeral". The time is the most useful fact, so it's the one thing that stands out.
- **Paused** swaps in the theme's warning colours (`--warn-bg`, `--warn`), because then something really is different.
- **No motion.** It's information, not an event.

**Alternatives you might prefer:**
- **Copy in the app's voice:** "Everything woven here unravels every night at 3:00 AM CST." It's more fun, but slightly less plain for a first-time visitor. Your call.
- **A dismiss button** that hides it for the rest of the visit. It's an optional stretch at the end of this guide.
- **A solid seam** instead of the dashed one, if the stitch looks fussy in some themes.

## 2. What you get from D2a to D2c
```ts
// src/api/queries.ts (built in D2a)
useDemoStatus()   // a TanStack Query result; data is DemoStatus, or undefined while loading or if the request failed

// The generated type is in src/api/schema.d.ts (components['schemas']['DemoStatus']). The fields this guide uses:
interface DemoStatus {
  enabled: boolean              // false everywhere except the hosted demo
  paused: boolean               // the maintenance switch (D2b)
  nextResetUtc: string | null   // e.g. "2026-12-09T09:00:00+00:00"
  feedbackUrl: string | null    // the "Demo feedback" issue form (set on the VM in D2c)
  // Also there, not needed here: playerId and playerName (the visitor's player, e.g. "Wanderer Amber Fox"),
  // and maxRealmSize and maxEventCount (the demo's size caps, D2b).
}
```
Read `useDemoStatus` in `src/api/queries.ts`. It has `retry: false`, so a failed request (an older API without `/api/demo`, or a test that doesn't fake it) leaves `data` undefined straight away, and the banner's `!data?.enabled` check treats that as "not a demo". That's why the banner can be on every page without breaking the existing tests.

## 3. The component
Create **`src/frontend/src/components/DemoBanner.tsx`**:

```tsx
import { useDemoStatus } from '../api/queries'

// One formatter, made once. `undefined` means "the visitor's own locale", so a visitor in Berlin sees 10:00 and one in
// Chicago sees 3:00 AM. timeZoneName adds "CST", "GMT+1" and so on, so nobody has to guess which time zone it is.
const resetTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })

/**
 * The hosted demo's notice above the app (ADR 0015): that it's a demo, when it resets, not to enter personal details,
 * and where to send feedback. It renders nothing outside the demo.
 */
export function DemoBanner() {
  const { data } = useDemoStatus()

  // Loading, an error or not a demo: show nothing. `?.` means "data may be undefined".
  if (!data?.enabled) return null

  if (data.paused) {
    return (
      <aside className="demo-banner demo-banner--paused" aria-label="Demo notice">
        <p className="demo-banner__text">
          <strong>The demo is paused for maintenance.</strong> You can look around, but changes are off until it's back.
        </p>
      </aside>
    )
  }

  return (
    <aside className="demo-banner" aria-label="Demo notice">
      <p className="demo-banner__text">
        <strong>Public demo.</strong>{' '}
        {data.nextResetUtc ? (
          <>
            Everything here resets every night at{' '}
            <time dateTime={data.nextResetUtc}>{resetTime.format(new Date(data.nextResetUtc))}</time>.
          </>
        ) : (
          'Everything here resets every night.'
        )}{' '}
        Don't enter personal details.
      </p>
      {data.feedbackUrl && (
        <a className="demo-banner__link" href={data.feedbackUrl} target="_blank" rel="noopener noreferrer">
          Send feedback<span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      )}
    </aside>
  )
}
```

What each part is doing:
- **Early returns.** A component can return `null` to render nothing. Handling "not a demo" and "paused" first keeps the normal case unindented at the bottom.
- **`<aside aria-label="Demo notice">`.** `aside` is a *landmark* (content beside the main page), and the label is what a screen reader announces when someone jumps between landmarks. The paused version uses the same label, so it's the same notice in a different state.
- **`<time dateTime={…}>`.** The visible text is for people and the attribute is the exact moment, for machines. Your test will use the attribute, because the visible text depends on the time zone of whatever computer runs the test.
- **`{' '}`.** JSX drops the spaces at line breaks between elements, so a space between `</strong>` and the next sentence has to be written out.
- **`<>…</>`** is a *fragment*: it groups several pieces where only one is allowed, without adding a `<div>` to the page.
- **`data.feedbackUrl && (…)`** renders the link only when there's a URL. It's safe here because the value is a string or `null`. (With a number, `0 && …` would render a stray "0".)
- **The link opens a new tab,** so the visitor doesn't lose their place in the demo. `rel="noopener noreferrer"` stops the new tab from controlling this one, and the visually hidden text tells screen-reader users it opens a new tab. It's the same pattern as the footer's LinkedIn link.

## 4. The styles
Add to the end of **`src/frontend/src/nav.css`**, the app chrome's stylesheet:

```css
/* The hosted demo's notice (D2, DemoBanner.tsx). Above the app shell, in the header's colours, and it scrolls away with
   the page. The dashed accent seam is its one decoration: a tacking stitch, for an app about weaving. */
.demo-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.25rem 1rem;
  padding: 0.5rem 1rem;
  background: var(--bar);
  border-bottom: 2px dashed color-mix(in srgb, var(--accent) 55%, transparent);
  color: var(--muted);
  font-size: 0.875rem;
  line-height: 1.45;
}

.demo-banner__text {
  margin: 0;
  max-width: 75ch;
}

.demo-banner strong,
.demo-banner time {
  color: var(--text);
  font-weight: 600;
}

.demo-banner__link {
  color: var(--accent);
  text-underline-offset: 0.2em;
  white-space: nowrap;
  /* A taller hit area on touch screens, without making the strip taller. */
  padding-block: 0.25rem;
}

.demo-banner__link:hover {
  color: var(--accent-hover);
}

.demo-banner--paused {
  background: var(--warn-bg);
  border-bottom: 2px solid var(--warn);
  color: var(--text);
}
```

Why it's written this way:
- **Only `var(--token)`, never a hex colour** (DESIGN.md: "seven themes, one token set"). Every theme sets these tokens, so the banner works in all seven, including the light parchment one, without any extra code.
- **`flex-wrap` and `justify-content: space-between`** put the text on the left and the link on the right on a wide screen; on a phone the link wraps under the text. There's no media query to maintain.
- **`color-mix(… 55%, transparent)`** softens the accent for the seam, so it's a stitch rather than a stripe. The header already uses `color-mix` for its glow.
- **`max-width: 75ch`** keeps the sentence from stretching across a wide monitor, where it would be hard to read.
- **Focus:** the link gets the app's existing `:focus-visible` outline (in `pages.css`). Don't remove it.
- **The link colour is the accent for now.** UI-1 adds a `--link` token for every link, and then this switches to it.

## 5. Put it in the app
In **`src/frontend/src/components/Layout.tsx`**:
1. Import it next to the other components: `import { DemoBanner } from './DemoBanner'`.
2. Render it **before** the `<div className="app …">`, wrapping both in a fragment, because a component returns one thing:
   ```tsx
   return (
     <>
       <DemoBanner />
       <div className={`app…`}>
         {/* everything that's already there, unchanged */}
       </div>
     </>
   )
   ```

**Why above the app, not inside it.** The `.app` element is a CSS grid with the header, the rail, the page and the footer in fixed places, and the rail and the full-height pages (the realm map) work out their size from the header's height. Inside that grid, the banner would push those sums out. Above it, nothing inside changes: the banner scrolls off, and the sticky header takes over at the top as before. The trade-off is that on full-height pages the page scrolls by the banner's height. Note that for UI-2, which reworks the realm page.

## 6. Tests
Create **`src/frontend/src/components/DemoBanner.test.tsx`**. It renders the whole app with a fake API, like `AppChrome.test.tsx`, so it also proves the banner is in the layout:

```tsx
import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeApi } from '../test/fakeApi'
import { renderApp } from '../test/render'

const info = { name: 'Realm Weaver', version: '1.0.0' }
const demo = {
  enabled: true,
  paused: false,
  nextResetUtc: '2026-12-05T09:00:00Z',
  feedbackUrl: 'https://github.com/Dsmith515/realm-weaver/issues/new?template=demo-feedback.yml',
  playerName: 'Wanderer Amber Fox',
}

describe('Demo banner', () => {
  afterEach(() => vi.restoreAllMocks())

  it('says the demo resets, shows when, and links to the feedback form in a new tab', async () => {
    fakeApi({ 'GET /api/info': info, 'GET /api/demo': demo })
    renderApp('/')

    const banner = await screen.findByRole('complementary', { name: 'Demo notice' })
    expect(banner).toHaveTextContent('Public demo.')
    expect(banner).toHaveTextContent("Don't enter personal details.")
    // The visible time depends on the test machine's time zone, so check the machine-readable one.
    expect(banner.querySelector('time')).toHaveAttribute('datetime', demo.nextResetUtc)

    const link = screen.getByRole('link', { name: /Send feedback/ })
    expect(link).toHaveAttribute('href', demo.feedbackUrl)
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('says the demo is paused instead, without the reset time', async () => {
    fakeApi({ 'GET /api/info': info, 'GET /api/demo': { ...demo, paused: true } })
    renderApp('/')

    const banner = await screen.findByRole('complementary', { name: 'Demo notice' })
    expect(banner).toHaveTextContent('paused for maintenance')
    expect(banner.querySelector('time')).toBeNull()
  })

  it('shows nothing outside the demo', async () => {
    fakeApi({ 'GET /api/info': info, 'GET /api/demo': { ...demo, enabled: false } })
    renderApp('/')

    await screen.findByRole('contentinfo') // wait until the app has rendered
    expect(screen.queryByRole('complementary', { name: 'Demo notice' })).toBeNull()
  })
})
```

- **`findBy…`** waits for something to appear (the banner shows only after the fake API answers); **`queryBy…`** returns `null` instead of failing, which is what you want when checking something *isn't* there.
- **`complementary`** is the accessibility role of `<aside>`. Finding it by role and name tests what a screen-reader user gets, not the CSS class.
- Run them with `npm test -- DemoBanner` in `src/frontend`, then the whole suite with `npm test`, so you know nothing else changed.

## 7. Look at it
1. Run the API with demo mode on, then the web app:
   ```powershell
   $env:DemoMode__Enabled = 'true'
   # Without this the API sends no feedbackUrl, and "Send feedback" doesn't appear (by design: no link, no button).
   $env:DemoMode__FeedbackUrl = 'https://github.com/Dsmith515/realm-weaver/issues/new?template=demo-feedback.yml'
   dotnet run --project src/backend/RealmWeaver.Api
   ```
   and `npm run dev` in `src/frontend`; open http://localhost:5173.
2. **Every theme:** switch through all seven with the theme picker, especially **parchment** (the light one). The text should be easy to read and the seam visible in each.
3. **A phone:** in the browser's dev tools (F12), the device toolbar at 360 px wide. The link should wrap under the text, and nothing should overflow sideways.
4. **The keyboard:** reload and press Tab. "Send feedback" should be the first thing focused, with a visible outline.
5. **Paused:** stop the API, add `$env:DemoMode__Paused = 'true'`, start it again and reload. Afterwards, `Remove-Item Env:DemoMode__*` (or close the terminal) puts your API back to normal; otherwise demo mode stays on in that terminal.

## 8. Acceptance criteria
- [ ] The banner shows in demo mode, with the reset time in the visitor's time zone and the feedback link, and shows nothing outside demo mode.
- [ ] The paused state replaces the message.
- [ ] It uses only theme tokens, and reads well in all seven themes and at 360 px.
- [ ] The feedback link is reachable by keyboard, with a visible focus outline, and opens in a new tab.
- [ ] The three tests pass, and so does the rest of `npm test`, plus `npm run lint` and `npm run build`.
- [ ] Commit it on a branch (a suggestion: `Show a demo banner with the reset time and a feedback link`) and ask Claude for a review.

## 9. Optional stretch: hide it for this visit
Add a small "Hide" button that hides the banner until the browser tab is closed. You'll need:
- **`useState`** for whether it's hidden, starting from **`sessionStorage`** (which lasts for the tab, unlike `localStorage`), wrapped in `try`/`catch` the way `Layout.tsx`'s `loadPinned` does, because private browsing can block storage;
- a `<button type="button" aria-label="Hide the demo notice">` with an `×` icon (copy the inline-SVG style of the header's buttons), at least 24 × 24 px;
- the paused state **not** hideable: maintenance is worth seeing every time;
- a fourth test that clicks it and checks the banner is gone.

Try it yourself first; ask Claude when you're stuck.
