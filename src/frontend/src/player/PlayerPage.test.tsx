import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { fakeApi, problem } from '../test/fakeApi'
import type { Component, Player } from '../api/types'
import { forestMap, inventory, moss, needle, owned, player, wax } from '../test/fixtures'
import { renderApp } from '../test/render'

function routes(selfAssign: boolean, overrides: Record<string, unknown> = {}) {
  return {
    'GET /api/info': { name: 'Realm Weaver', version: '1.0.0' },
    'GET /api/players': [player],
    'GET /api/players/:id/inventory': inventory,
    'GET /api/settings': { playersCanSelfAssign: selfAssign },
    'GET /api/components': { items: [moss, wax], page: 1, pageSize: 200, totalCount: 2 },
    ...overrides,
  }
}

const recordedMap = {
  ...forestMap,
  map: { ...forestMap.map!, recipe: { kind: 'fieldWithDungeon', floorCount: 2, biome: 'forest', element: 'earth', mobTags: ['beast'], difficulty: 3 }, threat: 3 },
} as Component

const mapDetails = {
  map: recordedMap,
  needle,
  thread: moss,
  coating: wax,
  originalRealm: {
    realmId: 'realm-1',
    threat: 3,
    digest: {
      mobs: [{ archetypeId: 'grey-wolf', name: 'Grey wolf', count: 5 }],
      loot: [{ areaName: 'Floor 1', id: 'C1', name: 'Hidden chest (rare)', location: 'D4' }],
      resourceNodes: [{ areaName: 'Forest field', id: 'E3', name: 'Resource node', location: 'B2-B3' }],
      settlements: [{ areaName: 'Forest field', id: 'E2', name: 'Village', location: 'D2-F5', population: 'modest' as const, wealth: 'comfortable' as const }],
    },
  },
}

describe('Player page', () => {
  it('shows a map’s realm kind and threat, and its details when opened', async () => {
    const withMap = inventory.map((i) => (i.component.id === forestMap.id ? owned(recordedMap) : i))
    const api = fakeApi(
      routes(true, {
        'GET /api/players/:id/inventory': withMap,
        'GET /api/maps/:id/details': mapDetails,
        'PUT /api/players/:id/inventory/:componentId/notes': { ...owned(recordedMap), notes: 'Wolves by the river.' },
      }),
    )
    const user = userEvent.setup()
    renderApp('/player')

    const maps = await screen.findByRole('region', { name: 'Maps' })
    expect(within(maps).getByText('Field + Dungeon · Threat 3')).toBeInTheDocument()
    expect(within(maps).queryByText(/seed/i)).not.toBeInTheDocument()

    await user.click(within(maps).getByRole('button', { name: `Open ${forestMap.name}` }))
    const dialog = screen.getByRole('dialog', { name: forestMap.name })
    expect(await within(dialog).findByText('18446744073709551000')).toBeInTheDocument()
    expect(within(dialog).getByText('Field + Dungeon (2 floors)')).toBeInTheDocument()
    // A player sees what kinds of creatures and loot to expect, not how many or where.
    expect(within(dialog).getByText('Grey wolf')).toBeInTheDocument()
    expect(within(dialog).queryByText(/5×/)).not.toBeInTheDocument()
    expect(within(dialog).getByText('Hidden chest (rare)')).toBeInTheDocument()
    expect(within(dialog).getByText('Resource node')).toBeInTheDocument()
    expect(within(dialog).queryByRole('link', { name: 'Open the original realm' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('list', { name: 'Settlements' })).not.toBeInTheDocument()

    await user.type(within(dialog).getByRole('textbox', { name: 'Your notes' }), 'Wolves by the river.')
    await user.click(within(dialog).getByRole('button', { name: 'Save notes' }))
    await waitFor(() =>
      expect(api.callsTo('PUT', `/api/players/${player.id}/inventory/${forestMap.id}/notes`)[0]?.body).toEqual({ notes: 'Wolves by the river.' }),
    )
  })

  it('groups the inventory by type with total quantities', async () => {
    fakeApi(routes(true))
    renderApp('/player')

    const threads = await screen.findByRole('region', { name: 'Threads' })
    expect(within(threads).getByText('Mossgreen Thread')).toBeInTheDocument()
    expect(within(threads).getByLabelText('Quantity 3')).toBeInTheDocument()
    expect(within(threads).getByText('(3)')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Maps' })).getByText('Forest field map 1A2B3C')).toBeInTheDocument()
  })

  it('heads each Supplies group with its name and how many components it holds', async () => {
    fakeApi(routes(true))
    const user = userEvent.setup()
    renderApp('/player')

    await user.click(await screen.findByRole('button', { name: 'Supplies' }))
    const supplies = screen.getByRole('dialog', { name: 'Supplies' })
    const groups = await within(supplies).findAllByRole('region')

    expect(groups.length).toBeGreaterThan(0)
    for (const group of groups) {
      const rows = within(group).getAllByRole('button', { name: /^Add / }).length
      const heading = within(group).getByRole('heading', { level: 3 })
      expect(heading).toHaveTextContent(`${group.getAttribute('aria-label')} ${rows}`)
    }
  })

  it('adds a component from Supplies when self-assign is on', async () => {
    const api = fakeApi(routes(true, { 'POST /api/players/:id/inventory': owned(moss, 5) }))
    const user = userEvent.setup()
    renderApp('/player')

    await user.click(await screen.findByRole('button', { name: 'Supplies' }))
    const supplies = screen.getByRole('dialog', { name: 'Supplies' })
    const quantity = await within(supplies).findByRole('spinbutton', { name: 'Quantity of Mossgreen Thread' })
    await user.clear(quantity)
    await user.type(quantity, '2')
    await user.click(within(supplies).getByRole('button', { name: 'Add Mossgreen Thread' }))

    await waitFor(() => expect(api.callsTo('POST', `/api/players/${player.id}/inventory`)[0]?.body).toEqual({ componentId: moss.id, quantity: 2 }))
  })

  it('steps the amount up with +', async () => {
    const api = fakeApi(routes(true, { 'POST /api/players/:id/inventory': owned(moss, 6) }))
    const user = userEvent.setup()
    renderApp('/player')

    await user.click(await screen.findByRole('button', { name: 'Supplies' }))
    const supplies = screen.getByRole('dialog', { name: 'Supplies' })
    await user.click(within(supplies).getByRole('button', { name: 'More Mossgreen Thread' }))
    await user.click(within(supplies).getByRole('button', { name: 'More Mossgreen Thread' }))
    await user.click(within(supplies).getByRole('button', { name: 'Add Mossgreen Thread' }))

    await waitFor(() => expect(api.callsTo('POST', `/api/players/${player.id}/inventory`)[0]?.body).toEqual({ componentId: moss.id, quantity: 3 }))
  })

  it('resets the amount to 1 when the player clicks the Add button', async () => {
    const api = fakeApi(routes(true, { 'POST /api/players/:id/inventory': owned(moss, 5) }))
    const user = userEvent.setup()
    renderApp('/player')

    await user.click(await screen.findByRole('button', { name: 'Supplies' }))
    const supplies = screen.getByRole('dialog', { name: 'Supplies' })
    await user.click(within(supplies).getByRole('button', { name: 'More Mossgreen Thread' }))
    await user.click(within(supplies).getByRole('button', { name: 'Add Mossgreen Thread' }))

    await waitFor(() => expect(api.callsTo('POST', `/api/players/${player.id}/inventory`)[0]?.body).toEqual({ componentId: moss.id, quantity: 2 }))
    await waitFor(() => expect(within(supplies).getByRole('spinbutton', { name: 'Quantity of Mossgreen Thread' })).toHaveValue(1))
  })

  it('shows how many of each supply the player already has', async () => {
    fakeApi(routes(true))
    const user = userEvent.setup()
    renderApp('/player')

    await user.click(await screen.findByRole('button', { name: 'Supplies' }))
    const supplies = screen.getByRole('dialog', { name: 'Supplies' })

    const mossRow = (await within(supplies).findByRole('button', { name: 'Add Mossgreen Thread' })).closest('.self-add-row') as HTMLElement
    const waxRow = within(supplies).getByRole('button', { name: 'Add Beastward Wax' }).closest('.self-add-row') as HTMLElement

    expect(await within(mossRow).findByText('Owned: 3')).toBeInTheDocument()
    expect(within(waxRow).getByText('Owned: 2')).toBeInTheDocument()
  })

  it('sends at least one when the amount box is left empty', async () => {
    const api = fakeApi(routes(true, { 'POST /api/players/:id/inventory': owned(moss, 4) }))
    const user = userEvent.setup()
    renderApp('/player')

    await user.click(await screen.findByRole('button', { name: 'Supplies' }))
    const supplies = screen.getByRole('dialog', { name: 'Supplies' })
    await user.clear(await within(supplies).findByRole('spinbutton', { name: 'Quantity of Mossgreen Thread' }))
    await user.click(within(supplies).getByRole('button', { name: 'Add Mossgreen Thread' }))

    await waitFor(() => expect(api.callsTo('POST', `/api/players/${player.id}/inventory`)[0]?.body).toEqual({ componentId: moss.id, quantity: 1 }))
  })

  it('adds more of an owned component from its card', async () => {
    const api = fakeApi(routes(true, { 'POST /api/players/:id/inventory': owned(moss, 4) }))
    const user = userEvent.setup()
    renderApp('/player')

    await user.click(await screen.findByRole('button', { name: 'Open Mossgreen Thread' }))
    const card = screen.getByRole('dialog', { name: 'Mossgreen Thread' })
    await user.click(await within(card).findByRole('button', { name: 'Add Mossgreen Thread' }))

    await waitFor(() => expect(api.callsTo('POST', `/api/players/${player.id}/inventory`)[0]?.body).toEqual({ componentId: moss.id, quantity: 1 }))
  })

  it('offers no Add more for an owned component the GM has since archived', async () => {
    const archivedMoss = { ...moss, isArchived: true }
    fakeApi(routes(true, { 'GET /api/players/:id/inventory': [owned(archivedMoss, 3), owned(wax, 2)] }))
    const user = userEvent.setup()
    renderApp('/player')

    // A live consumable shows Add more, so the settings have loaded before the archived one is checked.
    await user.click(await screen.findByRole('button', { name: 'Open Beastward Wax' }))
    expect(await within(screen.getByRole('dialog', { name: 'Beastward Wax' })).findByRole('region', { name: 'Add more' })).toBeInTheDocument()
    await user.click(within(screen.getByRole('dialog', { name: 'Beastward Wax' })).getByRole('button', { name: 'Close dialog' }))

    await user.click(screen.getByRole('button', { name: 'Open Mossgreen Thread' }))
    const card = screen.getByRole('dialog', { name: 'Mossgreen Thread' })
    expect(within(card).queryByRole('region', { name: 'Add more' })).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Add Mossgreen Thread' })).not.toBeInTheDocument()
  })

  it('disables adding when the GM has turned self-assign off', async () => {
    fakeApi(routes(false))
    const user = userEvent.setup()
    renderApp('/player')

    await user.click(await screen.findByRole('button', { name: 'Supplies' }))
    const supplies = screen.getByRole('dialog', { name: 'Supplies' })
    expect(await within(supplies).findByText('Your GM has turned off adding components yourself.')).toBeInTheDocument()
    expect(await within(supplies).findByRole('button', { name: 'Add Beastward Wax' })).toBeDisabled()
  })

  it('shows the reason when the server refuses', async () => {
    fakeApi(routes(true, { 'POST /api/players/:id/inventory': problem(403, "This component can't be self-assigned.") }))
    const user = userEvent.setup()
    renderApp('/player')

    await user.click(await screen.findByRole('button', { name: 'Supplies' }))
    await user.click(await within(screen.getByRole('dialog', { name: 'Supplies' })).findByRole('button', { name: 'Add Beastward Wax' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("This component can't be self-assigned.")
  })

  it('attunes a needle and shows its abilities and boon', async () => {
    const scout = { ...needle, id: 'needle-scout', name: "Scout's Needle", needle: { difficultyTier: 2, category: 'Brass', abilities: ['Keen Eye'], boon: 'trapSense' } } as Component
    let current: Player = { ...player, attunedNeedleId: needle.id }
    const api = fakeApi(
      routes(true, {
        'GET /api/players': () => [current],
        'GET /api/players/:id/inventory': [...inventory, owned(scout)],
        'PUT /api/players/:id/attunement': () => (current = { ...current, attunedNeedleId: scout.id }),
      }),
    )
    const user = userEvent.setup()
    renderApp('/player')

    const card = await screen.findByRole('region', { name: 'Attunement' })
    await user.selectOptions(await within(card).findByLabelText('Attuned needle'), scout.id)

    expect(api.callsTo('PUT', '/api/players/p1/attunement')[0].body).toEqual({ needleId: scout.id })
    expect(await within(card).findByText('Keen Eye')).toBeInTheDocument()
    expect(within(card).getByText('Trap sense')).toBeInTheDocument()
    expect(within(card).queryByRole('checkbox')).not.toBeInTheDocument()
  })
})
