import { expect, test } from '@playwright/test'
import { nav, newPlayer } from './helpers.ts'

test('a player discards some of a thread, confirms it, and the Threads count drops', async ({ page }) => {
  await newPlayer(page, 'E2E Discard')
  await nav(page, 'Player')

  // The starter kit gives two threads, three of each: six in all.
  const threads = page.getByRole('region', { name: 'Threads' })
  await expect(threads.getByRole('heading')).toContainText('(6)')
  const first = threads.getByRole('button', { name: /^Open / }).first()
  const name = (await first.textContent())!.trim()
  await first.click()

  const dialog = page.getByRole('dialog', { name })
  const discard = dialog.getByRole('region', { name: 'Discard' })
  await discard.getByRole('button', { name: `More ${name} to discard` }).click()
  await discard.getByRole('button', { name: 'Discard…' }).click()
  await expect(discard).toContainText(`Throw away 2 × ${name}? This can’t be undone.`)
  await discard.getByRole('button', { name: 'Discard 2' }).click()

  await expect(discard.getByRole('status')).toHaveText('Discarded 2.')
  // One Discard section, back at its first step (a duplicate key once left a stale copy stuck on "Discard 2").
  await expect(dialog.getByRole('region', { name: 'Discard' })).toHaveCount(1)
  await expect(discard.getByRole('button', { name: 'Discard…' })).toBeVisible()
  await expect(threads.getByRole('heading')).toContainText('(4)')
  await expect(threads.getByRole('listitem').filter({ hasText: name }).getByLabel('Quantity 1')).toBeAttached()
})
