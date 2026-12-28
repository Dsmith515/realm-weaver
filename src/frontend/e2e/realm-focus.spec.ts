/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test'
import { openRealm } from './helpers.ts'

// Keyboard focus on the realm page is never behind a bar: the header, a phone's tab bar, or the title bar of the panel
// or sheet it's in. Only a real browser can show it, and browsers scroll to a focused control in their own ways.
test.use({ contextOptions: { reducedMotion: 'reduce' } })

/** What has the focus, if something else covers its top or bottom edge. */
const coveredFocus = (page: Page) =>
  page.evaluate(async () => {
    // Two frames: the scroll, then the bars that answer it.
    for (let frame = 0; frame < 2; frame++) await new Promise((done) => requestAnimationFrame(done))
    const el = document.activeElement!
    const box = el.getBoundingClientRect()
    const seen = [box.top + 3, box.bottom - 3].every((y) => el.contains(document.elementFromPoint(box.left + box.width / 2, y)))
    return seen ? null : `${el.textContent || el.getAttribute('aria-label')} at ${Math.round(box.top)}–${Math.round(box.bottom)}`
  })

async function coveredStops(page: Page, key: 'Tab' | 'Shift+Tab', presses: number) {
  const covered: string[] = []
  for (let i = 0; i < presses; i++) {
    await page.keyboard.press(key)
    const stop = await coveredFocus(page)
    if (stop) covered.push(stop)
  }
  return covered
}

for (const viewport of [{ width: 1280, height: 720 }, { width: 900, height: 720 }, { width: 360, height: 640 }, { width: 320, height: 568 }]) {
  test.describe(`at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })

    test('the Key and Export hide nothing that has the focus', async ({ page }) => {
      await openRealm(page)
      await page.getByRole('button', { name: 'Export' }).focus()
      await page.keyboard.press('Enter')
      const menu = page.getByRole('dialog', { name: 'Export' })
      const stops = await menu.locator('a, button, input').count()
      expect(await coveredStops(page, 'Tab', stops)).toEqual([])
      await page.keyboard.press('Escape')

      await page.getByRole('button', { name: 'Key' }).focus()
      await page.keyboard.press('Enter')
      const rows = page.locator('.key-panel .pick')
      const count = await rows.count()
      expect(count).toBeGreaterThan(8)
      await rows.first().focus()
      expect(await coveredStops(page, 'Tab', count - 1)).toEqual([])
      expect(await coveredStops(page, 'Shift+Tab', count - 1)).toEqual([])
    })

    test('closing Map details after a trip to the map leaves its button in view', async ({ page }) => {
      await openRealm(page)
      const opener = page.getByRole('button', { name: 'Map details', exact: true })
      await opener.focus()
      await page.keyboard.press('Enter')
      await page.getByRole('list', { name: 'Mobs' }).locator('summary').first().press('Enter')
      await page.getByRole('list', { name: 'Mobs' }).getByRole('button', { name: /on the map$/ }).first().press('Enter')
      await expect(page.getByRole('button', { name: /^Back to Map details/ })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(opener).toBeFocused()
      expect(await coveredFocus(page)).toBeNull()
      expect(await coveredStops(page, 'Tab', 1)).toEqual([])
    })
  })
}
