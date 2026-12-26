import { expect, test } from '@playwright/test'
import { expectMapDrawn } from './helpers.ts'

test('a GM rolls a Quick Weave within limits and weaves the realm that was shown', async ({ page }) => {
  await page.goto('/weave/quick')

  // Everything that steers the roll is folded away: open Advanced options, then the slot inside.
  const advanced = page.getByRole('region', { name: 'Advanced options' })
  await advanced.getByRole('heading', { name: 'Advanced options' }).click()

  const thread = page.getByRole('region', { name: 'Thread' })
  await thread.getByRole('heading', { name: /^Thread/ }).click()
  const biomes = thread.getByRole('group', { name: 'Biome' })
  await biomes.getByRole('button', { name: 'Select all' }).click()
  await expect(biomes.getByRole('button', { name: 'Unselect all' })).toBeVisible()

  // Type to search, then pick the match: its limits make way for a note, and the roll keeps it.
  await thread.getByRole('combobox', { name: 'Thread' }).fill('mossgreen')
  await thread.getByRole('option', { name: /^Mossgreen Thread/ }).click()
  await expect(thread.getByText('Picked by hand, so the limits for this slot don’t apply.')).toBeVisible()
  await expect(thread.getByRole('heading', { name: 'Thread · Picked: Mossgreen Thread' })).toBeVisible()

  await advanced.getByRole('button', { name: 'Roll with these options' }).click()
  const rolled = page.getByRole('region', { name: 'Rolled components' })
  await expect(rolled).toContainText('Needle:')
  await expect(rolled).toContainText('Thread: Mossgreen Thread')
  await expect(page.getByRole('main').getByRole('button', { name: 'Weave' })).toBeEnabled()

  await page.getByRole('main').getByRole('button', { name: 'Weave' }).click()
  await expect(page).toHaveURL(/\/realms\/[0-9a-f-]+$/)
  await expectMapDrawn(page)

  // Its map opens the same realm again.
  const realmUrl = page.url()
  const mapName = ((await page.getByRole('heading', { level: 1 }).textContent()) ?? '').trim()
  await page.goto('/weave/quick')
  await advanced.getByRole('heading', { name: 'Advanced options' }).click()
  const map = page.getByRole('region', { name: 'Map', exact: true })
  await map.getByRole('heading', { name: /^Map/ }).click()
  await map.getByRole('combobox', { name: 'Map' }).fill(mapName)
  await map.getByRole('option').filter({ hasText: mapName }).first().click()
  await expect(rolled).toContainText('Thread: Mossgreen Thread')
  await page.getByRole('button', { name: 'Open this realm' }).click()
  await expect(page).toHaveURL(realmUrl)
})
