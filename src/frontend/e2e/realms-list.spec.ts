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

/** Weaves a realm and fills the list with 25 cards, the last of them the real realm. Returns the last card's link. */
async function longRealmsList(page: Page) {
  await page.goto('/weave/quick')
  await page.getByRole('main').getByRole('button', { name: 'Roll', exact: true }).first().click()
  await page.getByRole('main').getByRole('button', { name: 'Weave' }).click()
  await expect(page).toHaveURL(/\/realms\/[0-9a-f-]+$/)
  await expectMapDrawn(page)
  const id = page.url().split('/').at(-1)!
  const { summary } = await (await page.request.get(`/api/realms/${id}`)).json()
  const items = Array.from({ length: 25 }, (_, i) => ({ ...summary, id: i === 24 ? id : `stub-${i}`, completionCount: 2, components: { ...summary.components, mapName: longName } }))
  await page.route(/\/api\/realms\?/, (route) => {
    const asked = Number(new URL(route.request().url()).searchParams.get('page') ?? 1)
    return route.fulfill({ json: { items, page: asked, pageSize: 25, totalCount: 75, mapFlags: {}, heldMapIds: [] } })
  })
  await page.goto('/realms')
  const last = page.locator(`main li a[href="/realms/${id}"]`)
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
      const covered = box.bottom > pager.top + 1 || box.top < header.bottom - 1 || !!middle?.closest('.back-to-top')
      return { text: `${el.textContent} at ${Math.round(box.top)}`, hidden: covered }
    })
    if (stop) stops++
    if (stop?.hidden) hidden.push(stop.text)
  }
  expect(stops).toBeGreaterThan(10)
  return hidden
}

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
