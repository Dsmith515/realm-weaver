import { expect, test } from '@playwright/test'
import { expectMapDrawn, nav, newPlayer, viewAs } from './helpers.ts'

test('a new player performs a random ritual, the GM completes an objective and hands out the map, and exports download', async ({ page }) => {
  const name = await newPlayer(page, 'E2E Ritual')

  await nav(page, 'Ritual')
  await page.getByRole('button', { name: 'Random' }).click()
  const perform = page.getByRole('button', { name: 'Perform ritual' })
  await expect(perform).toBeEnabled()
  await perform.click()
  const opened = page.getByRole('status').filter({ hasText: 'The portal opens.' })
  // A random pick may reopen a realm woven before with the same ingredients; either way the ritual grants no map.
  await expect(opened).toContainText(/A new realm was woven|You reopened a realm woven before/)

  await nav(page, 'Player')
  const maps = page.getByRole('region', { name: 'Maps' })
  await expect(maps.getByRole('heading')).toContainText('(0)')

  // A new player has exactly the one realm they just opened. Without its map they get a briefing (realm-briefing.spec.ts).
  await nav(page, 'Realms')
  const realms = page.locator('.realm-list').getByRole('link')
  await expect(realms).toHaveCount(1)
  // The card says who wove it, by the name the player had then.
  await expect(page.getByRole('list', { name: 'About this realm' }).getByText(`Woven by ${name}`)).toBeVisible()
  await realms.click()
  await expect(page.getByRole('region', { name: 'Realm briefing' })).toBeVisible()

  // The GM sees the whole realm: it renders, and exports download.
  await viewAs(page, 'GM')
  await expectMapDrawn(page)

  for (const [link, extension] of [['Download SVG', '.svg'], ['Placement sheet (Markdown)', '.md'], ['JSON', '.json']] as const) {
    const download = page.waitForEvent('download')
    await page.getByRole('link', { name: link }).click()
    expect((await download).suggestedFilename().endsWith(extension), `${link} downloads a ${extension} file`).toBe(true)
  }

  await page.getByRole('button', { name: 'Image prompt' }).click()
  await expect(page.getByRole('dialog')).toContainText('battle map')
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()

  // The GM completes an objective (the first is chosen) and hands the map to the weaver, who is ticked by default.
  // The Objectives region starts folded, opening on the objective list; completing is a fold of its own.
  const objectives = page.getByRole('region', { name: 'Objectives' })
  await objectives.getByText('Objectives', { exact: true }).click()
  await objectives.getByRole('button', { name: 'Help: Objective list' }).click()
  await expect(objectives.getByText('as often as the realm is run')).toBeVisible()
  await objectives.getByText('Complete an objective (GM)').click()
  const completion = page.getByRole('region', { name: 'Completion' })
  await expect(completion.getByRole('checkbox', { name: /\(weaver\)/ })).toBeChecked()
  await completion.getByRole('button', { name: 'Complete objective' }).click()
  await expect(completion.getByRole('status')).toContainText('Map handed to E2E Ritual')

  // The realm stays open for the next party; the weaver is now on its completion list.
  await objectives.getByText('Player completion').click()
  await expect(objectives.getByRole('list', { name: 'Players who completed an objective' })).toContainText('E2E Ritual')

  // Back in player view, the weaver now holds the map, so their briefing shows it.
  await viewAs(page, 'Player')
  await expect(page.getByRole('region', { name: 'Realm briefing' })).toBeVisible()
  await expectMapDrawn(page)
  await expect(page.getByRole('heading', { name: 'Creatures' })).toBeVisible()

  await nav(page, 'Player')
  await expect(page.getByRole('region', { name: 'Maps' }).getByRole('heading')).toContainText('(1)')

  // Their Assigned realms list it now, tagged as a map they hold.
  await nav(page, 'Realms')
  await page.getByRole('tab', { name: 'Assigned' }).click()
  const assigned = page.locator('.realm-list__item')
  await expect(assigned).toHaveCount(1)
  await expect(assigned.getByRole('list', { name: 'Tags' })).toContainText('Map held')
})
