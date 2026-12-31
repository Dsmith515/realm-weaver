import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeApi } from '../test/fakeApi'
import { renderApp } from '../test/render'

function scrollTo(y: number) {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
  act(() => {
    fireEvent.scroll(window)
  })
}

describe('App footer and back to top', () => {
  afterEach(() => {
    scrollTo(0)
    vi.restoreAllMocks()
  })

  it('credits the maker and links to their LinkedIn in a new tab', async () => {
    fakeApi({ 'GET /api/info': { name: 'Realm Weaver', version: '1.0.0' } })
    renderApp('/')

    const footer = await screen.findByRole('contentinfo')
    expect(footer).toHaveTextContent('Realm Weaver by Dashawn Smith')
    const link = screen.getByRole('link', { name: /on LinkedIn/ })
    expect(link).toHaveAttribute('href', 'https://www.linkedin.com/in/dashawn-a-smith/')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('shows the footer on every page, but leaves it to the landing and About pages on a phone', async () => {
    fakeApi({ 'GET /api/info': { name: 'Realm Weaver', version: '1.0.0' }, 'GET /api/realms/groups': { items: [], page: 1, pageSize: 25, totalCount: 0, mirrorCount: 0, mapFlags: {}, heldMapIds: [] } })
    renderApp('/realms')

    await screen.findByRole('heading', { name: 'Realms' })
    // The class hides it below the phone breakpoint (nav.css); jsdom has no layout, so the class is what's checked.
    expect(screen.getByRole('contentinfo')).toHaveClass('app-footer--wide-only')
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: /on LinkedIn/ })).toBeInTheDocument()
  })

  it('keeps the footer on a phone for the landing page', async () => {
    fakeApi({ 'GET /api/info': { name: 'Realm Weaver', version: '1.0.0' } })
    renderApp('/')

    expect(await screen.findByRole('contentinfo')).not.toHaveClass('app-footer--wide-only')
  })

  it('keeps the demo’s feedback link after the banner is closed', async () => {
    const feedbackUrl = 'https://example.com/feedback'
    fakeApi({ 'GET /api/info': { name: 'Realm Weaver', version: '1.0.0' }, 'GET /api/demo': { enabled: true, paused: false, feedbackUrl } })
    const user = userEvent.setup()
    renderApp('/')

    await user.click(await screen.findByRole('button', { name: 'Hide the demo notice' }))

    const link = within(screen.getByRole('contentinfo')).getByRole('link', { name: /Send feedback/ })
    expect(link).toHaveAttribute('href', feedbackUrl)
    expect(link).toHaveAttribute('target', '_blank')
    sessionStorage.clear()
  })

  it('has the feedback link outside the demo too', async () => {
    const api = fakeApi({ 'GET /api/info': { name: 'Realm Weaver', version: '1.0.0' }, 'GET /api/demo': { enabled: false, paused: false, feedbackUrl: null } })
    renderApp('/')

    await waitFor(() => expect(api.callsTo('GET', '/api/demo')).not.toHaveLength(0))
    const link = within(await screen.findByRole('contentinfo')).getByRole('link', { name: /Send feedback/ })
    expect(link).toHaveAttribute('href', 'https://tally.so/r/xVQQpo')
  })

  it('shows Back to top only after scrolling a screen, and scrolls back up', async () => {
    fakeApi({ 'GET /api/info': { name: 'Realm Weaver', version: '1.0.0' } })
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('contentinfo')

    expect(screen.queryByRole('button', { name: 'Back to top' })).not.toBeInTheDocument()
    scrollTo(window.innerHeight + 100)
    await user.click(screen.getByRole('button', { name: 'Back to top' }))

    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }))
    scrollTo(0)
    expect(screen.queryByRole('button', { name: 'Back to top' })).not.toBeInTheDocument()
  })
})
