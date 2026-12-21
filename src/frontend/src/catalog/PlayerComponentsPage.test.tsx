import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerCatalogItem } from '../api/types'
import { fakeApi, problem, type ApiCall } from '../test/fakeApi'
import { otherPlayer, player } from '../test/fixtures'
import { renderApp } from '../test/render'

const moss: PlayerCatalogItem = {
  id: 'moss',
  type: 'thread',
  name: 'Mossgreen Thread',
  rarity: 'common',
  rank: 1,
  description: '',
  isConsumable: true,
  isArchived: false,
  heldNow: true,
  needle: null,
  thread: { biome: 'forest', element: 'earth' },
  coating: null,
  map: null,
}
const map: PlayerCatalogItem = {
  ...moss,
  id: 'map-1',
  type: 'map',
  name: 'Forest field map',
  isConsumable: false,
  heldNow: false,
  isArchived: true,
  thread: null,
  map: { kind: 'field', threat: 2, width: 24, height: 20, flags: { mapRequired: false, unique: true, componentsMustMatch: false } },
}

function routes(overrides: Record<string, unknown> = {}) {
  return {
    'GET /api/info': { name: 'Realm Weaver', version: '1.0.0' },
    'GET /api/players': [player],
    'GET /api/settings': { playersCanSelfAssign: false, playerCatalog: 'held' },
    'GET /api/players/:id/catalog': { items: [moss, map], page: 1, pageSize: 50, totalCount: 2, view: 'held' },
    'GET /api/realms/mirror-counts': { 'map-1': 1 },
    ...overrides,
  }
}

describe('Components page in player view', () => {
  beforeEach(() => {
    localStorage.setItem('realm-weaver.role', 'player')
    localStorage.setItem('realm-weaver.player', player.id)
  })

  it('lists what the player has held, read-only, with what they hold now and the map rules', async () => {
    const api = fakeApi(routes())
    renderApp('/components')

    const table = await screen.findByRole('table', { name: 'Components' })
    const mossRow = await within(table).findByRole('row', { name: /Mossgreen Thread/ })
    expect(within(mossRow).getByText('Held')).toBeInTheDocument()
    const mapRow = within(table).getByRole('row', { name: /Forest field map/ })
    expect(within(mapRow).getByText('Archived')).toBeInTheDocument()
    expect(within(mapRow).getByText('Unique')).toBeInTheDocument()
    expect(await within(mapRow).findByText('Mirrored ×1')).toBeInTheDocument()
    expect(within(mapRow).getByText('Field · Threat 2')).toBeInTheDocument()
    expect(screen.getByText('Everything you hold or have held, read-only.')).toBeInTheDocument()
    // Nothing a GM does with a component.
    expect(screen.queryByRole('button', { name: /^(Edit|Assign|Archive|New component)/ })).not.toBeInTheDocument()
    expect(api.callsTo('GET', `/api/players/${player.id}/catalog`)).toHaveLength(1)
  })

  it('sends the filters and starts again at page 1', async () => {
    const api = fakeApi(routes({ 'GET /api/players/:id/catalog': (call: ApiCall) => ({ items: [moss], page: Number(call.query.get('page')), pageSize: 50, totalCount: 120, view: 'all' }) }))
    const user = userEvent.setup()
    renderApp('/components')

    await user.click(await screen.findByRole('button', { name: 'Next' }))
    await waitFor(() => expect(api.callsTo('GET', `/api/players/${player.id}/catalog`).at(-1)!.query.get('page')).toBe('2'))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'thread')

    await waitFor(() => expect(api.callsTo('GET', `/api/players/${player.id}/catalog`).at(-1)!.query.get('type')).toBe('thread'))
    expect(api.callsTo('GET', `/api/players/${player.id}/catalog`).at(-1)!.query.get('page')).toBe('1')
    expect(screen.getByText('The whole catalog, read-only.')).toBeInTheDocument()
  })

  it('starts another player’s catalog at page 1, keeping the filters', async () => {
    const api = fakeApi(
      routes({
        'GET /api/players': [player, otherPlayer],
        'GET /api/players/:id/catalog': (call: ApiCall) => ({ items: [moss], page: Number(call.query.get('page')), pageSize: 50, totalCount: 120, view: 'all' }),
      }),
    )
    const user = userEvent.setup()
    renderApp('/components')

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Type' }), 'thread')
    await user.click(await screen.findByRole('button', { name: 'Next' }))
    await waitFor(() => expect(api.callsTo('GET', `/api/players/${player.id}/catalog`).at(-1)!.query.get('page')).toBe('2'))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Player' }), otherPlayer.id)

    await waitFor(() => expect(api.callsTo('GET', `/api/players/${otherPlayer.id}/catalog`)).not.toHaveLength(0))
    const query = api.callsTo('GET', `/api/players/${otherPlayer.id}/catalog`).at(-1)!.query
    expect(query.get('page')).toBe('1')
    expect(query.get('type')).toBe('thread')
  })

  it('sorts by any column but Details, flipping the sorted one', async () => {
    const api = fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/components')
    const last = () => api.callsTo('GET', `/api/players/${player.id}/catalog`).at(-1)!.query

    await user.click(await screen.findByRole('button', { name: /^Rarity/ }))
    await waitFor(() => expect(last().get('sort')).toBe('rarity'))
    expect(last().get('desc')).toBeNull()
    await user.click(screen.getByRole('button', { name: /^Rarity/ }))
    await waitFor(() => expect(last().get('desc')).toBe('true'))
    expect(screen.getByRole('columnheader', { name: /Rarity/ })).toHaveAttribute('aria-sort', 'descending')
    expect(within(screen.getByRole('columnheader', { name: 'Details' })).queryByRole('button')).not.toBeInTheDocument()
  })

  it('says so when the GM has hidden the catalog, and leaves Components out of the menu', async () => {
    fakeApi(
      routes({
        'GET /api/settings': { playersCanSelfAssign: false, playerCatalog: 'hidden' },
        'GET /api/players/:id/catalog': problem(403, 'Catalog hidden'),
      }),
    )
    renderApp('/components')

    expect(await screen.findByText('The GM hasn’t shared the component catalog with players.')).toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'Main' })).queryByRole('link', { name: /Components/ })).not.toBeInTheDocument()
  })
})

describe('Components page for the GM', () => {
  it('saves how much of the catalog players can browse, keeping the other setting', async () => {
    const api = fakeApi({
      'GET /api/info': { name: 'Realm Weaver', version: '1.0.0' },
      'GET /api/players': [player],
      'GET /api/settings': { playersCanSelfAssign: true, playerCatalog: 'held' },
      'PUT /api/settings': { playersCanSelfAssign: true, playerCatalog: 'all' },
      'GET /api/components': { items: [], page: 1, pageSize: 50, totalCount: 0 },
    })
    const user = userEvent.setup()
    renderApp('/components')

    const browse = await screen.findByRole('combobox', { name: 'Players can browse' })
    await waitFor(() => expect(browse).toBeEnabled())
    await user.selectOptions(browse, 'all')

    await waitFor(() => expect(api.callsTo('PUT', '/api/settings')[0]?.body).toEqual({ playersCanSelfAssign: true, playerCatalog: 'all' }))
  })

  it('folds the player settings away on a phone', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 767px)', addEventListener: () => {}, removeEventListener: () => {} }))
    fakeApi({
      'GET /api/info': { name: 'Realm Weaver', version: '1.0.0' },
      'GET /api/players': [player],
      'GET /api/settings': { playersCanSelfAssign: true, playerCatalog: 'held' },
      'GET /api/components': { items: [], page: 1, pageSize: 50, totalCount: 0 },
    })
    const user = userEvent.setup()
    renderApp('/components')

    const title = await screen.findByText('Player settings')
    expect(title.closest('details')).not.toHaveAttribute('open')
    await user.click(title)
    expect(title.closest('details')).toHaveAttribute('open')
    expect(screen.getByRole('combobox', { name: 'Players can browse' })).toBeInTheDocument()
  })
})
