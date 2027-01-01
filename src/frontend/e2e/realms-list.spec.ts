/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test'
import { expectMapDrawn } from './helpers.ts'

/**
 * What only a real browser can show: nothing is hidden behind the bars stuck to the screen's edges, and moving between
 * the list and a realm keeps your place. The lists are stubbed with a full page, so they're long whatever the database
 * holds. Every stubbed realm opens the same real one.
 */
// The bars slide in and out. Without the animation, each key press can be checked as soon as the page has settled.
test.use({ contextOptions: { reducedMotion: 'reduce' } })

/** Takes several lines on a phone, so it can be half covered: Firefox doesn't scroll to what it can partly see. */
const longName = "Beginner's Mossgreen Blightsap Varnish Forest Field and Dungeon Map"

const sizes = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 375, height: 667 },
  { name: 'small phone', width: 320, height: 568 },
  { name: 'phone on its side', width: 667, height: 375 },
]

/** The third card's mirrors: enough to scroll past on every screen. */
const mirrorCount = 12

/**
 * Weaves a realm and fills the list with 25 cards, the last of them the real realm. The third has mirrors, and the last
 * of those opens the real realm too. Returns the last card's link.
 */
async function longRealmsList(page: Page) {
  await page.goto('/weave/quick')
  await page.getByRole('main').getByRole('button', { name: 'Roll', exact: true }).first().click()
  await page.getByRole('main').getByRole('button', { name: 'Weave' }).click()
  await expect(page).toHaveURL(/\/realms\/[0-9a-f-]+$/)
  await expectMapDrawn(page)
  const id = page.url().split('/').at(-1)!
  const { summary } = await (await page.request.get(`/api/realms/${id}`)).json()
  const stub = { ...summary, completionCount: 2, components: { ...summary.components, mapName: longName } }
  const mirrors = Array.from({ length: mirrorCount }, (_, i) => ({ ...stub, id: i === mirrorCount - 1 ? id : `mirror-${i}`, isMirror: true, originalRealmId: 'stub-2' }))
  const items = Array.from({ length: 25 }, (_, i) => {
    const under = i === 2 ? mirrors : []
    return { realm: { ...stub, id: i === 24 ? id : `stub-${i}` }, matches: true, mirrorCount: under.length, matchingMirrorCount: under.length, mirrors: under }
  })
  await page.route(/\/api\/realms\/groups\?/, (route) => {
    const asked = Number(new URL(route.request().url()).searchParams.get('page') ?? 1)
    return route.fulfill({ json: { items, page: asked, pageSize: 25, totalCount: 75, mirrorCount, mapFlags: {}, heldMapIds: [] } })
  })
  await page.goto('/realms')
  const last = page.locator(`main .realm-card__name[href="/realms/${id}"]`)
  await expect(last).toBeVisible()
  return last
}

/** Presses a key until focus has been through the list, and returns whatever landed behind a bar or Back to top. */
async function hiddenStops(page: Page, key: 'Tab' | 'Shift+Tab', presses: number) {
  const hidden: string[] = []
  let stops = 0
  for (let i = 0; i < presses; i++) {
    await page.keyboard.press(key)
    const stop = await page.evaluate(async () => {
      // Two frames: the scroll, then the bars that answer it.
      for (let frame = 0; frame < 2; frame++) await new Promise((done) => requestAnimationFrame(done))
      const el = document.activeElement
      if (!el?.closest('main li, main table') || !el.matches(':focus')) return null
      const box = el.getBoundingClientRect()
      const pager = document.querySelector('.pager')!.getBoundingClientRect()
      const header = document.querySelector('.app-header')!.getBoundingClientRect()
      const middle = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      // A mirror's row also has to clear its group's own bar.
      const bar = el.matches('.mirror-group__row') ? el.closest('.mirror-group')!.querySelector('.mirror-group__bar')!.getBoundingClientRect() : header
      const covered = box.bottom > pager.top + 1 || box.top < Math.max(header.bottom, bar.bottom) - 1 || !!middle?.closest('.back-to-top')
      return { text: `${el.textContent} at ${Math.round(box.top)}`, hidden: covered }
    })
    if (stop) stops++
    if (stop?.hidden) hidden.push(stop.text)
  }
  expect(stops).toBeGreaterThan(10)
  return hidden
}

const mirrorsBar = (page: Page) => page.getByRole('button', { name: `${mirrorCount} mirrors of ${longName}` })
const topOf = (page: Page) => mirrorsBar(page).evaluate((bar) => bar.getBoundingClientRect().top)

/** What a click in the middle of Next would hit. */
const overNext = (page: Page) =>
  page.evaluate(() => {
    const next = [...document.querySelectorAll('.pager button')].at(-1)!
    const box = next.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    return hit === next ? 'Next' : (hit?.outerHTML.slice(0, 120) ?? 'nothing')
  })

async function expectNextClickable(page: Page) {
  // Back to top stays away while the list has keyboard focus, so let go of it first.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  // Down hides a phone's bars and a little up brings them back; the last stop is the very end of the page.
  for (const y of [1200, 1100, 100_000]) {
    await page.evaluate((top) => window.scrollTo(0, top), y)
    await expect(page.getByRole('button', { name: 'Back to top', exact: true })).toBeVisible()
    await expect.poll(() => overNext(page), { message: `Next at ${y}px` }).toBe('Next')
  }
}

for (const { name, ...viewport } of sizes) {
  test.describe(`on a ${name}`, () => {
    test.use({ viewport })

    test('the realms list hides nothing behind its bars', async ({ page }) => {
      await longRealmsList(page)
      await page.getByRole('textbox', { name: 'Search realms' }).focus()
      expect(await hiddenStops(page, 'Tab', 70)).toEqual([])
      await page.getByRole('button', { name: 'Next' }).focus()
      expect(await hiddenStops(page, 'Shift+Tab', 60)).toEqual([])
      await expectNextClickable(page)
    })

    test('an open list of mirrors hides nothing behind its bar', async ({ page }) => {
      await longRealmsList(page)
      await mirrorsBar(page).focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('list', { name: `Mirrors of ${longName}` }).getByRole('link')).toHaveCount(mirrorCount)
      expect(await hiddenStops(page, 'Tab', 20)).toEqual([])
      expect(await hiddenStops(page, 'Shift+Tab', 20)).toEqual([])
    })

    test('room is kept for the pager however many lines it takes, and a bar opened above it stays clear', async ({ page }) => {
      await longRealmsList(page)
      // At the top of the page, where a phone's tab bar shows too.
      const room = () =>
        page.evaluate(() => {
          const covered = window.innerHeight - document.querySelector('.pager')!.getBoundingClientRect().top
          return parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) - covered
        })
      await expect.poll(room).toBeGreaterThanOrEqual(0)

      // Folded, the bar is one line, just above the pager. Opening it adds the original's name, which can wrap.
      const gap = () =>
        page.evaluate(() => document.querySelector('.pager')!.getBoundingClientRect().top - document.querySelector('.mirror-group__bar')!.getBoundingClientRect().bottom)
      await mirrorsBar(page).focus()
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.evaluate((by) => window.scrollBy(0, by), -(await gap()) + 1)
      await page.keyboard.press('Enter')
      await expect(page.locator('.mirror-group__row')).toHaveCount(mirrorCount)
      await expect.poll(gap).toBeGreaterThanOrEqual(0)
    })

    test('the stuck bars don’t slide with reduced motion', async ({ page }) => {
      await longRealmsList(page)
      for (const bar of ['.app-header', '.pager', '.mirror-group__bar']) {
        expect(await page.locator(bar).first().evaluate((el) => getComputedStyle(el).transitionDuration), bar).toBe('0s')
      }
    })

    test('the mirrors’ bar stays on screen while they scroll, and closing it there keeps its place', async ({ page }) => {
      await longRealmsList(page)
      await mirrorsBar(page).click()
      const rows = page.locator('.mirror-group__row')
      await expect(rows).toHaveCount(mirrorCount)

      const header = () => page.evaluate(() => Math.max(0, document.querySelector('.app-header')!.getBoundingClientRect().bottom))
      // Down to the seventh row, then a little up, which brings a phone's header back.
      const seventh = await rows.nth(6).evaluate((row) => row.getBoundingClientRect().top + window.scrollY)
      for (const y of [seventh, seventh - 60]) {
        await page.evaluate((top) => window.scrollTo(0, top), y)
        await expect.poll(async () => Math.abs((await topOf(page)) - (await header()))).toBeLessThan(2)
      }

      await mirrorsBar(page).click()
      await expect(rows).toHaveCount(0)
      await expect.poll(async () => Math.abs((await topOf(page)) - (await header()))).toBeLessThan(2)
    })

    test('Back from a mirror finds its list open, at the same place', async ({ page }) => {
      await longRealmsList(page)
      await mirrorsBar(page).click()
      const row = page.locator('.mirror-group__row').last()
      await row.scrollIntoViewIfNeeded()
      const place = await page.evaluate(() => window.scrollY)
      expect(place).toBeGreaterThan(200)
      await row.click()
      await expectMapDrawn(page)

      await page.goBack()
      await expect(row).toBeVisible()
      await expect.poll(() => page.evaluate((y) => Math.abs(window.scrollY - y), place)).toBeLessThan(5)
    })

    test('a realm opens at its top, and Back returns to the same page and place', async ({ page }) => {
      const last = await longRealmsList(page)
      await page.getByRole('button', { name: 'Next' }).click()
      await expect(page).toHaveURL(/\/realms\?page=2$/)

      // Twice: the second time the realm is already loaded, so its page is tall at once and could keep the old scroll.
      for (let visit = 0; visit < 2; visit++) {
        await last.scrollIntoViewIfNeeded()
        const place = await page.evaluate(() => window.scrollY)
        expect(place).toBeGreaterThan(200)
        await last.click()
        await expectMapDrawn(page)
        expect(await page.evaluate(() => window.scrollY)).toBe(0)

        await page.goBack()
        await expect(page).toHaveURL(/\/realms\?page=2$/)
        await expect.poll(() => page.evaluate((y) => Math.abs(window.scrollY - y), place)).toBeLessThan(5)
      }
    })
  })
}

test.describe('the Components page on a phone on its side', () => {
  test.use({ viewport: { width: 667, height: 375 } })

  test('hides nothing behind its bars', async ({ page }) => {
    await page.route(/\/api\/components\?/, async (route) => {
      const list = await (await route.fetch()).json()
      for (const item of list.items) item.name = longName
      await route.fulfill({ json: list })
    })
    await page.goto('/components')
    await expect(page.getByRole('button', { name: 'Next' })).toBeEnabled()
    await page.locator('main table button').first().focus()
    expect(await hiddenStops(page, 'Tab', 40)).toEqual([])
    await page.getByRole('button', { name: 'Next' }).focus()
    expect(await hiddenStops(page, 'Shift+Tab', 40)).toEqual([])
    await expectNextClickable(page)
  })
})
