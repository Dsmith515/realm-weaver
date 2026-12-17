import { expect, test, type Page } from '@playwright/test'

// Layout only a real browser can check. A narrow phone with larger text is the hard case: it's where wide content
// pushed sections off the screen.
test.use({ viewport: { width: 344, height: 700 }, hasTouch: true })

const largerText = (page: Page) => page.addStyleTag({ content: 'html { font-size: 20px }' })

/** How far the page can scroll sideways: 0 when everything fits. */
const sidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('Quick Weave’s options fit a narrow phone with every fold open', async ({ page }) => {
  await page.goto('/weave/quick')
  await largerText(page)
  await page.getByRole('heading', { name: 'Advanced options' }).click()
  for (const slot of ['Needle', 'Thread', 'Coating', 'Map']) {
    await page.getByRole('region', { name: slot, exact: true }).getByRole('heading').click()
  }
  await expect(page.getByRole('combobox', { name: 'Settlements' })).toBeVisible()

  const overflowing = await page.locator('.quick-weave__advanced').evaluate((card) => {
    const edge = card.getBoundingClientRect().right
    return [...card.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > edge + 1).length
  })
  expect(overflowing).toBe(0)
  expect(await sidewaysScroll(page)).toBe(0)
})

test('the Components list keeps its header row in view and fills most of a phone screen', async ({ page }) => {
  await page.goto('/components')
  const list = page.locator('.scroll-region')
  await expect(page.getByRole('button', { name: /^Edit / }).first()).toBeAttached()

  expect((await list.boundingBox())!.height).toBeGreaterThan(400)
  await list.evaluate((e) => e.scrollTo(0, 300))
  await expect.poll(() => list.evaluate((e) => e.scrollTop)).toBeGreaterThan(0)
  const gap = await list.evaluate((e) => e.querySelector('thead th')!.getBoundingClientRect().top - e.getBoundingClientRect().top)
  expect(Math.abs(gap)).toBeLessThanOrEqual(2)
})
