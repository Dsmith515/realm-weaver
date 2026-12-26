import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ComponentInput } from '../api/types'
import { fakeApi, json, problem } from '../test/fakeApi'
import { forestMap, moss, needle, otherPlayer, owned, player, wax } from '../test/fixtures'
import { renderApp } from '../test/render'

function routes(overrides: Record<string, unknown> = {}) {
  return {
    'GET /api/info': { name: 'Realm Weaver', version: '1.0.0' },
    'GET /api/players': [player, otherPlayer],
    'GET /api/settings': { playersCanSelfAssign: true },
    'GET /api/components': { items: [needle, moss, wax], page: 1, pageSize: 25, totalCount: 3 },
    'GET /api/realms/mirror-counts': {},
    'GET /api/components/name-suffixes': { needle: ['Needle'], thread: ['Thread', 'Cord'], coating: ['Coating', 'Wax'] },
    ...overrides,
  }
}

describe('Components page', () => {
  it('tags a map with its rules and how many mirrors it has, so they stand out', async () => {
    const ruled = { ...forestMap, map: { ...forestMap.map!, flags: { mapRequired: false, unique: true, componentsMustMatch: true } } }
    const api = fakeApi(routes({ 'GET /api/components': { items: [ruled, moss], page: 1, pageSize: 25, totalCount: 2 }, 'GET /api/realms/mirror-counts': { [ruled.id]: 2 } }))
    renderApp('/components')

    const row = (await screen.findByRole('button', { name: ruled.name })).closest('tr')!
    await waitFor(() => expect(within(within(row).getByRole('list', { name: 'Map tags' })).getAllByRole('listitem').map((t) => t.textContent)).toEqual(['Mirrored ×2', 'Unique', 'No mirrors']))
    // Only the page's maps are asked about.
    expect(api.callsTo('GET', '/api/realms/mirror-counts')[0].query.getAll('mapId')).toEqual([ruled.id])
    expect(within((await screen.findByRole('button', { name: 'Mossgreen Thread' })).closest('tr')!).queryByRole('list', { name: 'Map tags' })).not.toBeInTheDocument()
  })

  it('lists components and sends filters to the API', async () => {
    const api = fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/components')

    expect(await screen.findByRole('cell', { name: 'Mossgreen Thread' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Forest · Earth' })).toBeInTheDocument()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'thread')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Biome' }), 'forest')

    await waitFor(() => {
      const query = api.callsTo('GET', '/api/components').at(-1)!.query
      expect(query.get('type')).toBe('thread')
      expect(query.get('biome')).toBe('forest')
      expect(query.get('page')).toBe('1')
    })
  })

  it('shows the server validation errors next to the fields', async () => {
    const api = fakeApi(
      routes({
        'POST /api/components': problem(400, 'One or more fields are invalid.', {
          name: ['A name is required.'],
          'needle.difficultyTier': ['Difficulty tier must be between 1 and 10.'],
        }),
      }),
    )
    const user = userEvent.setup()
    renderApp('/components')

    await user.click(await screen.findByRole('button', { name: 'New component' }))
    const form = screen.getByRole('form', { name: 'New component' })
    const tier = within(form).getByRole('spinbutton', { name: 'Difficulty tier' })
    await user.clear(tier)
    await user.type(tier, '11')
    await user.type(within(form).getByRole('textbox', { name: 'Abilities (comma separated)' }), 'Spark, Hum')
    await user.click(within(form).getByRole('button', { name: 'Create' }))

    expect(await within(form).findByText('A name is required.')).toBeInTheDocument()
    expect(within(form).getByText('Difficulty tier must be between 1 and 10.')).toBeInTheDocument()
    const sent = api.callsTo('POST', '/api/components')[0].body as ComponentInput
    expect(sent.needle).toEqual({ difficultyTier: 11, category: '', abilities: ['Spark', 'Hum'] })
    expect(sent.thread).toBeNull()
  })

  it('switching the type swaps the details section', async () => {
    const api = fakeApi(routes({ 'POST /api/components': () => json(wax, 201) }))
    const user = userEvent.setup()
    renderApp('/components')

    await user.click(await screen.findByRole('button', { name: 'New component' }))
    const form = screen.getByRole('form', { name: 'New component' })
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Type' }), 'coating')
    await user.type(within(form).getByRole('textbox', { name: 'Name' }), 'Test Wax')
    await user.type(within(form).getByRole('textbox', { name: 'Mob types (comma separated)' }), 'beast, undead')
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Realm kind' }), 'dungeon')
    await user.click(within(form).getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(screen.queryByRole('form', { name: 'New component' })).not.toBeInTheDocument())
    expect(api.callsTo('POST', '/api/components')[0].body).toMatchObject({
      type: 'coating',
      name: 'Test Wax',
      needle: null,
      coating: { mobTypes: ['beast', 'undead'], realmKind: 'dungeon', floorCount: 1 },
    })
  })

  it('assigns a component to a chosen player', async () => {
    const api = fakeApi(routes({ 'POST /api/components/:id/assign': owned(moss, 4) }))
    const user = userEvent.setup()
    renderApp('/components')

    await user.click(await screen.findByRole('button', { name: 'Assign Mossgreen Thread' }))
    const form = screen.getByRole('form', { name: 'Assign Mossgreen Thread' })
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Player' }), otherPlayer.id)
    await user.clear(within(form).getByRole('spinbutton', { name: 'Quantity' }))
    await user.type(within(form).getByRole('spinbutton', { name: 'Quantity' }), '4')
    await user.click(within(form).getByRole('button', { name: 'Assign' }))

    await waitFor(() => expect(api.callsTo('POST', `/api/components/${moss.id}/assign`)[0]?.body).toEqual({ playerId: otherPlayer.id, quantity: 4 }))
  })

  it('opens the forms in a dialog and closes it on cancel', async () => {
    fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/components')

    await user.click(await screen.findByRole('button', { name: 'New component' }))
    const dialog = screen.getByRole('dialog', { name: 'New component' })
    expect(within(dialog).getByText('Ends with: Needle')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('locks the recipe fields of a component that maps were woven from', async () => {
    const used = { ...wax, usedByMapCount: 2 }
    const api = fakeApi(routes({ 'GET /api/components': { items: [used], page: 1, pageSize: 25, totalCount: 1 }, 'PUT /api/components/:id': used }))
    const user = userEvent.setup()
    renderApp('/components')

    expect(await screen.findByText('2 maps')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Edit Beastward Wax' }))
    const form = screen.getByRole('form', { name: 'Edit Beastward Wax' })

    expect(within(form).getByRole('note')).toHaveTextContent('Used by 2 maps')
    expect(within(form).getByRole('combobox', { name: 'Realm kind' })).toBeDisabled()
    expect(within(form).getByRole('textbox', { name: 'Mob types (comma separated)' })).toBeDisabled()
    await user.type(within(form).getByRole('textbox', { name: 'Description' }), 'Still the same wax.')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.callsTo('PUT', `/api/components/${wax.id}`)[0]?.body).toMatchObject({ description: 'Still the same wax.' }))
  })

  it('clones a component into a new one', async () => {
    const api = fakeApi(routes({ 'POST /api/components': () => json(wax, 201) }))
    const user = userEvent.setup()
    renderApp('/components')

    await user.click(await screen.findByRole('button', { name: 'Clone Beastward Wax' }))
    const form = screen.getByRole('form', { name: 'Clone Beastward Wax' })
    const name = within(form).getByRole('textbox', { name: 'Name' })
    await user.clear(name)
    await user.type(name, 'Deepward Wax')
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Realm kind' }), 'dungeon')
    await user.click(within(form).getByRole('button', { name: 'Create copy' }))

    await waitFor(() =>
      expect(api.callsTo('POST', '/api/components')[0]?.body).toMatchObject({
        type: 'coating',
        name: 'Deepward Wax',
        coating: { mobTypes: ['beast'], realmKind: 'dungeon', floorCount: 1 },
      }),
    )
  })

  it('won’t create a clone identical to its template, and warns when it keeps the name', async () => {
    fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/components')

    await user.click(await screen.findByRole('button', { name: 'Clone Beastward Wax' }))
    const form = screen.getByRole('form', { name: 'Clone Beastward Wax' })
    expect(within(form).getByRole('button', { name: 'Create copy' })).toBeDisabled()
    expect(within(form).getByText(/An identical clone would just be a duplicate/)).toBeInTheDocument()

    await user.selectOptions(within(form).getByRole('combobox', { name: 'Realm kind' }), 'dungeon')
    expect(within(form).getByRole('button', { name: 'Create copy' })).toBeEnabled()
    expect(within(form).getByText(/keeps the name Beastward Wax/)).toBeInTheDocument()

    // Changing it back counts as no change again.
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Realm kind' }), 'field')
    expect(within(form).getByRole('button', { name: 'Create copy' })).toBeDisabled()
  })

  it('sorts by a column header, flipping the order on a second click', async () => {
    const api = fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/components')

    const rarity = await screen.findByRole('button', { name: /^Rarity/ })
    await user.click(rarity)
    await waitFor(() => expect(api.callsTo('GET', '/api/components').at(-1)!.query.get('sort')).toBe('rarity'))
    expect(screen.getByRole('columnheader', { name: /Rarity/ })).toHaveAttribute('aria-sort', 'ascending')

    await user.click(rarity)
    await waitFor(() => expect(api.callsTo('GET', '/api/components').at(-1)!.query.get('desc')).toBe('true'))
    expect(screen.getByRole('columnheader', { name: /Rarity/ })).toHaveAttribute('aria-sort', 'descending')
  })

  it('opens a map’s details from its name, with the edit form on the other tab', async () => {
    fakeApi(
      routes({
        'GET /api/components': { items: [forestMap], page: 1, pageSize: 25, totalCount: 1 },
        'GET /api/maps/:id/details': {
          map: forestMap,
          needle: null,
          thread: null,
          coating: null,
          originalRealm: { realmId: 'realm-1', threat: 2, digest: { mobs: [{ archetypeId: 'wolf', name: 'Grey wolf', count: 5, placements: [{ areaId: 'field', areaKind: 'field', floorNumber: 0, eventId: 'E1', eventName: 'Wolf den', location: 'B2-C3', count: 5 }] }], loot: [], resourceNodes: [], settlements: [] } },
        },
      }),
    )
    const user = userEvent.setup()
    renderApp('/components')

    await user.click(await screen.findByRole('button', { name: forestMap.name }))
    const dialog = screen.getByRole('dialog', { name: `Edit ${forestMap.name}` })
    expect(within(dialog).getByRole('tab', { name: 'Map details' })).toHaveAttribute('aria-selected', 'true')
    const mobs = await within(dialog).findByRole('list', { name: 'Mobs' })
    expect(within(mobs).getByText('Grey wolf').closest('summary')).toHaveTextContent('5× Grey wolf')
    // No map on this page, so the placements are only listed.
    expect(within(mobs).getByText('E1 Wolf den')).toBeInTheDocument()
    expect(within(mobs).queryByRole('button')).not.toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Open the original realm' })).toHaveAttribute('href', '/realms/realm-1')

    await user.click(within(dialog).getByRole('tab', { name: 'Edit' }))
    expect(within(dialog).getByRole('form', { name: `Edit ${forestMap.name}` })).toBeInTheDocument()

    await user.click(within(dialog).getByRole('tab', { name: 'Map details' }))
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('randomizes the new component form', async () => {
    fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/components')

    await user.click(await screen.findByRole('button', { name: 'New component' }))
    const form = screen.getByRole('form', { name: 'New component' })
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Type' }), 'thread')
    await user.click(within(form).getByRole('button', { name: 'Randomize' }))

    expect((within(form).getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toMatch(/ (Thread|Cord)$/)
    expect(within(form).getByRole('combobox', { name: 'Type' })).toHaveValue('thread')
  })

  it('archives after confirming, and toggles self-assign', async () => {
    const api = fakeApi(routes({ 'DELETE /api/components/:id': () => json(null, 204), 'PUT /api/settings': { playersCanSelfAssign: false } }))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const user = userEvent.setup()
    renderApp('/components')

    await user.click(await screen.findByRole('button', { name: 'Archive Beastward Wax' }))
    await user.click(screen.getByRole('switch', { name: /Players can add assignable components/ }))

    await waitFor(() => expect(api.callsTo('DELETE', `/api/components/${wax.id}`)).toHaveLength(1))
    await waitFor(() => expect(api.callsTo('PUT', '/api/settings')[0]?.body).toEqual({ playersCanSelfAssign: false }))
    expect(screen.getByRole('switch', { name: /Players can add assignable components/ })).not.toBeChecked()
  })

  it('edits a map’s rules and a needle’s base type and boon', async () => {
    const api = fakeApi(
      routes({
        'GET /api/components': { items: [needle, forestMap], page: 1, pageSize: 25, totalCount: 2 },
        'PUT /api/components/:id': (call: { body: unknown }) => ({ ...forestMap, ...(call.body as object) }),
      }),
    )
    const user = userEvent.setup()
    renderApp('/components')

    await user.click(await screen.findByRole('button', { name: `Edit ${forestMap.name}` }))
    const mapForm = screen.getByRole('form', { name: `Edit ${forestMap.name}` })
    // Maps are open unless the GM seals them (ADR 0010).
    expect(within(mapForm).getByRole('switch', { name: /Map required/ })).not.toBeChecked()
    await user.click(within(mapForm).getByRole('switch', { name: /Map required/ }))
    await user.click(within(mapForm).getByRole('switch', { name: /Components must match/ }))
    await user.click(within(mapForm).getByRole('switch', { name: /Unique/ }))
    await user.click(within(mapForm).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(api.callsTo('PUT', `/api/components/${forestMap.id}`)).toHaveLength(1))
    const body = api.callsTo('PUT', `/api/components/${forestMap.id}`)[0].body as ComponentInput
    expect(body.map?.flags).toEqual({ mapRequired: true, componentsMustMatch: true, unique: true })

    await user.click(await screen.findByRole('button', { name: `Edit ${needle.name}` }))
    const needleForm = screen.getByRole('form', { name: `Edit ${needle.name}` })
    await user.type(within(needleForm).getByRole('textbox', { name: /Base type/ }), "Beginner's Needle")
    await user.selectOptions(within(needleForm).getByRole('combobox', { name: /Boon/ }), 'trapSense')
    await user.click(within(needleForm).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(api.callsTo('PUT', `/api/components/${needle.id}`)).toHaveLength(1))
    const needleBody = api.callsTo('PUT', `/api/components/${needle.id}`)[0].body as ComponentInput
    expect(needleBody.needle).toMatchObject({ baseType: "Beginner's Needle", boon: 'trapSense' })
  })

  it('in the public demo, shows the edit controls disabled with the reason, and leaves Assign open', async () => {
    const demo = { enabled: true, paused: false, playerId: player.id, playerName: player.name, nextResetUtc: '2026-12-08T09:00:00Z', feedbackUrl: null }
    const api = fakeApi(routes({ 'GET /api/demo': demo }))
    const user = userEvent.setup()
    renderApp('/components')

    const reason = await screen.findByRole('note')
    expect(reason).toHaveTextContent('The demo keeps the catalog fixed')
    const fixed = [
      screen.getByRole('button', { name: 'New component' }),
      screen.getByRole('button', { name: `Edit ${moss.name}` }),
      screen.getByRole('button', { name: `Clone ${moss.name}` }),
      screen.getByRole('button', { name: `Archive ${moss.name}` }),
      screen.getByRole('switch', { name: /Players can add assignable components/ }),
      screen.getByRole('combobox', { name: 'Players can browse' }),
    ]
    for (const control of fixed) {
      expect(control).toBeDisabled()
      expect(control).toHaveAccessibleDescription(reason.textContent!)
    }
    expect(screen.getByRole('button', { name: `Assign ${moss.name}` })).toBeEnabled()

    // The form can still be read, but not saved.
    await user.click(screen.getByRole('button', { name: moss.name }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(within(dialog).getByRole('note')).toHaveTextContent('The demo keeps the catalog fixed')
    expect(api.calls.filter((c) => c.method !== 'GET')).toEqual([])
  })
})
