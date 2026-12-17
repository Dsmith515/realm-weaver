import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
  afterEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
  })

  it('says the demo resets, shows when, and links to the feedback form in a new tab', async () => {
    fakeApi({ 'GET /api/info': info, 'GET /api/demo': demo })
    renderApp('/')

    const banner = await screen.findByRole('complementary', { name: 'Demo notice' })
    expect(banner).toHaveTextContent('Public demo:')
    expect(banner).toHaveTextContent("Don't enter personal details.")
    // The visible time depends on the test machine's time zone, so check the machine-readable one.
    expect(banner.querySelector('time')).toHaveAttribute('datetime', demo.nextResetUtc)

    const link = within(banner).getByRole('link', { name: /Send feedback/ })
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

  it('still shows the paused notice after the visitor hid the banner', async () => {
    sessionStorage.setItem('realm-weaver.demo-banner', 'hidden') // as if they'd clicked Hide earlier
    fakeApi({ 'GET /api/info': info, 'GET /api/demo': { ...demo, paused: true } })
    renderApp('/')

    const banner = await screen.findByRole('complementary', { name: 'Demo notice' })
    expect(banner).toHaveTextContent('paused for maintenance')
    expect(screen.queryByRole('button', { name: 'Hide the demo notice' })).toBeNull()
  })

  it('hides the notice when the visitor closes it', async () => {
    fakeApi({ 'GET /api/info': info, 'GET /api/demo': demo })
    renderApp('/')

    await screen.findByRole('complementary', { name: 'Demo notice' })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Hide the demo notice' }))

    expect(screen.queryByRole('complementary', { name: 'Demo notice' })).toBeNull()
  })

  it('shows nothing outside the demo', async () => {
    fakeApi({ 'GET /api/info': info, 'GET /api/demo': { ...demo, enabled: false } })
    renderApp('/')

    await screen.findByRole('contentinfo') // wait until the app has rendered
    expect(screen.queryByRole('complementary', { name: 'Demo notice' })).toBeNull()
  })
})