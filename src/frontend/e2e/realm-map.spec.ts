import { expect, test, type Page } from '@playwright/test'
import { expectMapDrawn } from './helpers.ts'

// Layout, touch and scrolling only a real browser can check. The realm is woven through the API, with a dungeon, so
// there's a second area to draw.

const content = (page: Page) => page.getByTestId('realm-svg')
const frame = (page: Page) => page.getByRole('group', { name: 'Map', exact: true })
const scale = async (page: Page) => Number((await page.locator('.svg-viewer__scale').textContent())!.replace('%', ''))
const boxOf = async (page: Page, of: 'map' | 'frame') => (await (of === 'map' ? content(page) : frame(page)).boundingBox())!

async function openRealm(page: Page) {
  const response = await page.request.post('/api/gm/weave', {
    data: { limits: { rarities: [], biomes: [], elements: [], kinds: ['fieldWithDungeon'], mobTypes: [], includeArchived: false }, width: 50, height: 50, eventCount: 12, settlements: 'random', randomSlots: [] },
  })
  expect(response.ok(), await response.text()).toBe(true)
  const { realmId } = (await response.json()) as { realmId: string }
  await page.goto(`/realms/${realmId}`)
  await expectMapDrawn(page)
}

test.describe('with a mouse and keyboard', () => {
  test('the map fits beside the zoom buttons, zooms at the pointer and pans from the keyboard', async ({ page }) => {
    await openRealm(page)
    const [map, box] = [await boxOf(page, 'map'), await boxOf(page, 'frame')]
    const buttons = (await page.locator('.svg-viewer__zoom').boundingBox())!
    expect(map.x).toBeGreaterThanOrEqual(box.x)
    expect(map.x + map.width).toBeLessThanOrEqual(buttons.x + 1)

    await frame(page).focus()
    for (let i = 0; i < 5; i++) await page.keyboard.press('+')
    // The buttons sit beside the frame, not in it, so point well inside the map.
    const at = { x: box.x + box.width / 3, y: box.y + box.height / 3 }
    await page.mouse.move(at.x, at.y)
    const spot = async () => {
      const m = await boxOf(page, 'map')
      return ((at.x - m.x) / m.width) * 1000
    }
    const before = await spot()
    const from = await scale(page)
    await page.mouse.wheel(0, -100)
    await expect.poll(() => scale(page)).toBeGreaterThan(from)
    expect(Math.abs((await spot()) - before)).toBeLessThan(1)

    const { x } = await boxOf(page, 'map')
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => Math.round((await boxOf(page, 'map')).x - x)).toBe(-60)

    // A floor drawn for the first time keeps the GM's zoom.
    const zoomed = await scale(page)
    await page.getByRole('tab', { name: 'Floor 1' }).click()
    await expectMapDrawn(page)
    expect(await scale(page)).toBe(zoomed)
  })

  test('the map’s paper follows the theme', async ({ page }) => {
    await openRealm(page)
    const paper = () => content(page).locator('#paper').evaluate((e) => getComputedStyle(e).fill)
    const dark = await paper()
    expect(dark).not.toBe('rgb(251, 248, 241)')
    await page.evaluate(() => (document.documentElement.dataset.theme = 'parchment'))
    expect(await paper()).toBe('rgb(251, 248, 241)')
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true })

  /** Fingers on the screen, through the browser's own input pipeline, so scrolling and touch-action are real. */
  async function gesture(page: Page, steps: { x: number; y: number }[][]) {
    const session = await page.context().newCDPSession(page)
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: steps[0].map((p, id) => ({ ...p, id })) })
    for (const step of steps.slice(1)) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: step.map((p, id) => ({ ...p, id })) })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }

  test('one finger scrolls the page past the fitted map, two zoom it, and then one pans it', async ({ page }) => {
    await openRealm(page)
    await frame(page).evaluate((e) => e.scrollIntoView({ block: 'center' }))
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    let box = await boxOf(page, 'frame')
    const buttons = (await page.locator('.svg-viewer__zoom').boundingBox())!
    const map = await boxOf(page, 'map')
    expect(map.x + map.width).toBeLessThanOrEqual(buttons.x + 1)

    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    const scrolled = () => page.evaluate(() => window.scrollY)
    const top = await scrolled()
    await gesture(page, [0, 20, 40, 60, 80].map((d) => [{ x: middle.x, y: middle.y - d }]))
    await expect.poll(scrolled).toBeGreaterThan(top)
    await expect(page.getByText('Zoom in, or use two fingers, to move the map')).toHaveCSS('opacity', '1')

    const fitted = await scale(page)
    box = await boxOf(page, 'frame')
    const y = box.y + box.height / 2
    await gesture(page, [20, 40, 60, 80].map((d) => [{ x: middle.x - d, y }, { x: middle.x + d, y }]))
    await expect.poll(() => scale(page)).toBeGreaterThan(fitted * 2)

    const before = { page: await scrolled(), map: await boxOf(page, 'map') }
    await gesture(page, [0, 15, 30].map((d) => [{ x: middle.x - d, y: y - d }]))
    await expect.poll(async () => Math.round((await boxOf(page, 'map')).x - before.map.x)).toBe(-30)
    expect(await scrolled()).toBe(before.page)
  })
})
