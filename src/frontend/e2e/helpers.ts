import { expect, type Page } from '@playwright/test'

/** Switches the header's "Viewing as" toggle (ADR 0012). The player picker only shows in player view. */
export const viewAs = (page: Page, role: 'GM' | 'Player') =>
  page.getByRole('group', { name: 'Viewing as' }).getByRole('button', { name: role }).click()

/** Creates a player through the header switcher (they get the starter kit) and leaves them selected, in player view. */
export async function newPlayer(page: Page, prefix: string): Promise<string> {
  const name = `${prefix} ${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
  await page.goto('/')
  await viewAs(page, 'Player')
  await page.getByRole('button', { name: 'New player' }).click()
  await page.getByLabel('New player name').fill(name)
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('combobox', { name: 'Player' }).locator('option:checked')).toHaveText(name)
  return name
}

/** Pages that sit inside a menu group (src/nav/navConfig.ts): the group opens first. */
const groupOf: Record<string, string> = { 'Quick Weave': 'Weave', Ritual: 'Weave', Components: 'Codex' }

export async function nav(page: Page, link: string) {
  const menu = page.getByRole('navigation', { name: 'Main' })
  const group = groupOf[link]
  if (group) {
    await menu.getByRole('button', { name: group }).click()
    await menu.getByRole('group', { name: group }).getByRole('link', { name: new RegExp(`^${link}`) }).click()
  } else {
    await menu.getByRole('link', { name: link, exact: true }).click()
  }
}

/** The realm page has drawn its map: the server-rendered SVG is inside the viewer. */
export async function expectMapDrawn(page: Page) {
  // A large random realm (a field and its dungeon) can take a few seconds to export as SVG on a busy dev server.
  await expect(page.locator('.svg-viewer__content svg').first()).toBeVisible({ timeout: 20_000 })
}

/** The phone navigation (src/nav/TabBar.tsx): a group tab opens a sheet of its pages. */
export async function phoneNav(page: Page, link: string) {
  const tabs = page.getByRole('navigation', { name: 'Sections' })
  const group = groupOf[link]
  if (group) {
    await tabs.getByRole('button', { name: group }).click()
    await page.getByRole('dialog', { name: group }).getByRole('link', { name: new RegExp(`^${link}`) }).click()
  } else {
    await tabs.getByRole('link', { name: link, exact: true }).click()
  }
}

/** Weaves a field with a dungeon through the API, and opens it as the GM. */
export async function openRealm(page: Page) {
  const response = await page.request.post('/api/gm/weave', {
    data: { limits: { rarities: [], biomes: [], elements: [], kinds: ['fieldWithDungeon'], mobTypes: [], includeArchived: false }, width: 50, height: 50, eventCount: 12, settlements: 'random', randomSlots: [] },
  })
  expect(response.ok(), await response.text()).toBe(true)
  const { realmId } = (await response.json()) as { realmId: string }
  await page.goto(`/realms/${realmId}`)
  await expectMapDrawn(page)
}
