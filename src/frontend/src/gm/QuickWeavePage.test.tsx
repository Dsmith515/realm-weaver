import { screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { QuickWeavePreview, QuickWeaveRequest } from '../api/types'
import { biomes, realmKinds } from '../api/types'
import { fakeApi, json, problem, type ApiCall } from '../test/fakeApi'
import { component, moss, needle, player, slot, wax, wheat } from '../test/fixtures'
import { renderApp } from '../test/render'

const rolled = (threadPick = moss): QuickWeavePreview => ({
  needle: slot(needle, 'selected', 0),
  thread: slot(threadPick, 'random', 0),
  coating: slot(wax, 'random', 0),
  map: null,
  isMismatch: false,
  mismatchedSlots: [],
  dangerModifier: 0,
  createsNewMap: true,
  issues: [],
  canWeave: true,
})

const oldMap = component('map', 'Mossy Hollow', { id: 'map-1' })
/** What the server answers for a chosen map: its own components, or a mirror with another thread. */
const onMap = (threadPick = moss, existingRealmId: string | null = null): QuickWeavePreview => ({
  ...rolled(threadPick),
  needle: slot(needle, 'fromMap', 0),
  thread: slot(threadPick, threadPick === moss ? 'fromMap' : 'random', 0),
  coating: slot(wax, 'fromMap', 0),
  map: slot(oldMap, 'selected', 0),
  isMismatch: threadPick !== moss,
  mismatchedSlots: threadPick === moss ? [] : ['thread'],
  dangerModifier: threadPick === moss ? 0 : 1,
  createsNewMap: false,
  existingRealmId,
})

const cavePitch = component('coating', 'Cave Pitch', { id: 'coating-cave', coating: { mobTypes: ['beast'], realmKind: 'dungeon', floorCount: 2 } })

function routes(previews: QuickWeavePreview[]) {
  let call = 0
  return {
    'GET /api/info': { name: 'Realm Weaver', version: '1.0.0', generator: { version: '0.7.0', minSize: 15, maxSize: 100, minEvents: 5, maxEvents: 60, maxFloors: 3, minTier: 1, maxTier: 10 } },
    'GET /api/players': [player],
    'GET /api/components/mob-types': ['beast', 'undead'],
    'GET /api/components': (call: ApiCall) => {
      // The server searches names and descriptions; here, names are enough.
      const search = call.query.get('search')?.toLowerCase()
      const items = [needle, moss, wheat, wax, cavePitch, oldMap].filter((c) => c.type === call.query.get('type') && (!search || c.name.toLowerCase().includes(search)))
      return { items, page: 1, pageSize: 50, totalCount: items.length }
    },
    'POST /api/gm/weave/preview': () => previews[Math.min(call++, previews.length - 1)],
    'POST /api/gm/weave': () => json({ realmId: 'realm-9', mapId: 'map-9', mapCreated: true, needleId: needle.id, threadId: moss.id, coatingId: wax.id, isMismatch: false, dangerModifier: 0, realmCreated: true }, 201),
    'GET /api/realms/:id': () => json({ status: 404, title: 'Not found' }, 404),
  }
}

/** Picks a component the way a GM does: type part of its name into the slot's box, then click the match. */
async function pick(user: UserEvent, slotName: string, text: string, option: RegExp) {
  const box = screen.getByRole('combobox', { name: slotName })
  await user.clear(box)
  await user.type(box, text)
  await user.click(await screen.findByRole('option', { name: option }))
}

const roll = () => screen.getAllByRole('button', { name: 'Roll' })[0]

describe('Quick Weave page', () => {
  it('puts Roll and Weave first and folds everything else into Advanced options', async () => {
    fakeApi(routes([rolled()]))
    const user = userEvent.setup()
    renderApp('/weave/quick')

    const advanced = await screen.findByRole('region', { name: 'Advanced options' })
    const details = advanced.querySelector('details')!
    expect(details).not.toHaveAttribute('open')
    // Inside, General and Components start open; each slot stays folded, with a line saying what it decides.
    const fold = (name: RegExp) => within(advanced).getByRole('heading', { name }).closest('details')
    expect(fold(/^General/)).toHaveAttribute('open')
    expect(fold(/^Components/)).toHaveAttribute('open')
    for (const slot of [/^Needle/, /^Thread/, /^Coating/, /^Map/]) expect(fold(slot)).not.toHaveAttribute('open')
    expect(within(advanced).getByText('Sets the biome and element')).toBeInTheDocument()
    // Each fold's title says what's set, so a folded region hides nothing.
    expect(within(advanced).getByRole('heading', { name: 'General · any rarity' })).toBeInTheDocument()
    expect(within(advanced).getByRole('heading', { name: 'Components · all random' })).toBeInTheDocument()
    expect(within(advanced).getByRole('heading', { name: 'Map · New map · random size · settlements rolled' })).toBeInTheDocument()

    // A random roll needs nothing from Advanced options.
    await user.click(roll())
    expect(await screen.findByRole('region', { name: 'Rolled components' })).toBeInTheDocument()
  })

  it('rolls within the limits, re-rolls one slot and weaves exactly what was shown', async () => {
    const api = fakeApi(routes([rolled(moss), rolled(wheat)]))
    const user = userEvent.setup()
    renderApp('/weave/quick')

    await user.click(within(await screen.findByRole('group', { name: 'Rarity' })).getByRole('button', { name: 'Common' }))
    await user.click(within(screen.getByRole('group', { name: 'Biome' })).getByRole('button', { name: 'Forest' }))
    await user.type(screen.getByRole('spinbutton', { name: 'Highest tier' }), '3')
    expect(screen.getByRole('heading', { name: 'Needle · Random · tier 3 and below' })).toBeInTheDocument()
    // Picking the needle hides its tier limit, but the limit is kept (and ignored by the server for a picked slot).
    await pick(user, 'Needle', 'begin', /^Beginner's Needle/)
    expect(screen.getByRole('heading', { name: "Needle · Picked: Beginner's Needle" })).toBeInTheDocument()
    await user.click(roll())

    const result = await screen.findByRole('region', { name: 'Rolled components' })
    expect(within(result).getByText('Mossgreen Thread')).toBeInTheDocument()
    // Rarity and tier for the needle; its category ("Iron") isn't needed to tell it apart here.
    expect(within(result).getByText('Common · Tier 1')).toBeInTheDocument()
    expect(within(result).queryByText(/Iron/)).not.toBeInTheDocument()
    const first = api.callsTo('POST', '/api/gm/weave/preview')[0].body as QuickWeaveRequest
    expect(first).toMatchObject({ needleId: needle.id, threadId: null, limits: { rarities: ['common'], biomes: ['forest'], maxTier: 3 } })
    expect(within(result).queryByRole('button', { name: 'Re-roll needle' })).not.toBeInTheDocument()

    await user.click(within(result).getByRole('button', { name: 'Re-roll thread' }))
    expect(await within(result).findByText('Wheatgold Thread')).toBeInTheDocument()
    const second = api.callsTo('POST', '/api/gm/weave/preview')[1].body as QuickWeaveRequest
    expect(second).toMatchObject({ needleId: needle.id, threadId: null, coatingId: wax.id })

    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Weave' }))
    await waitFor(() => expect(api.callsTo('POST', '/api/gm/weave')[0]?.body).toMatchObject({ needleId: needle.id, threadId: wheat.id, coatingId: wax.id, mapId: null }))
  })

  it('sends the settlement rule and population, and drops the population when there are no settlements', async () => {
    const api = fakeApi(routes([rolled()]))
    const user = userEvent.setup()
    renderApp('/weave/quick')

    await user.click(await screen.findByRole('button', { name: 'Roll' }))
    await screen.findByRole('region', { name: 'Rolled components' })
    expect(api.callsTo('POST', '/api/gm/weave/preview')[0].body).toMatchObject({ population: null, settlements: 'random' })

    await user.selectOptions(screen.getByRole('combobox', { name: 'Population' }), 'bustling')

    // No settlements: nothing to populate, so the population isn't sent.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Settlements' }), 'none')
    expect(screen.queryByRole('combobox', { name: 'Population' })).not.toBeInTheDocument()
    // The roll at the end of Advanced options sends the same request.
    await user.click(screen.getByRole('button', { name: 'Roll with these options' }))
    await waitFor(() => expect(api.callsTo('POST', '/api/gm/weave/preview').at(-1)?.body).toMatchObject({ population: null, settlements: 'none' }))

    await user.selectOptions(screen.getByRole('combobox', { name: 'Settlements' }), 'onField')
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Weave' }))
    await waitFor(() => expect(api.callsTo('POST', '/api/gm/weave')[0]?.body).toMatchObject({ population: 'bustling', settlements: 'onField' }))
  })

  it('offers "on the field" by the chosen coating’s kind, not by the limits for a random one', async () => {
    const api = fakeApi(routes([rolled()]))
    const user = userEvent.setup()
    renderApp('/weave/quick')
    await screen.findByRole('region', { name: 'Advanced options' })
    const settlements = () => screen.getByRole('combobox', { name: 'Settlements' })
    const onField = () => within(settlements()).queryByRole('option', { name: /on the field/ })

    // Random coating limited to dungeons: no field, so "on the field" isn't offered.
    await user.click(within(screen.getByRole('group', { name: 'Realm kind' })).getByRole('button', { name: 'Dungeon' }))
    expect(onField()).not.toBeInTheDocument()

    // A hand-picked field coating has a field whatever the limits say, and the choice is sent as is.
    await pick(user, 'Coating', 'beastward', /^Beastward Wax/)
    await user.selectOptions(settlements(), 'onField')
    await user.click(roll())
    await waitFor(() => expect(api.callsTo('POST', '/api/gm/weave/preview').at(-1)?.body).toMatchObject({ coatingId: wax.id, settlements: 'onField' }))

    // A dungeon-only coating: shown and sent as "anywhere", but the choice comes back with a field coating.
    await pick(user, 'Coating', 'cave', /^Cave Pitch/)
    expect(onField()).not.toBeInTheDocument()
    expect(settlements()).toHaveValue('anywhere')
    await pick(user, 'Coating', 'beastward', /^Beastward Wax/)
    expect(settlements()).toHaveValue('onField')
  })

  it('hides a picked slot’s limits and brings them back, as they were, when the pick is cleared', async () => {
    fakeApi(routes([rolled()]))
    const user = userEvent.setup()
    renderApp('/weave/quick')
    const thread = await screen.findByRole('region', { name: 'Thread' })

    await user.click(within(thread).getByRole('button', { name: 'Forest' }))
    await pick(user, 'Thread', 'moss', /^Mossgreen Thread/)
    expect(within(thread).queryByRole('group', { name: 'Biome' })).not.toBeInTheDocument()
    expect(within(thread).getByText('Picked by hand, so the limits for this slot don’t apply.')).toBeInTheDocument()

    await user.click(within(thread).getByRole('button', { name: 'Clear thread' }))
    expect(within(thread).getByRole('combobox', { name: 'Thread' })).toHaveValue('')
    expect(within(thread).getByRole('button', { name: 'Forest' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('searches the catalog as you type, shows a summary for each match, and picks with the keyboard', async () => {
    const api = fakeApi(routes([rolled()]))
    const user = userEvent.setup()
    renderApp('/weave/quick')
    const box = await screen.findByRole('combobox', { name: 'Thread' })

    await user.type(box, 'wheat')
    const option = await screen.findByRole('option', { name: /^Wheatgold Thread/ })
    expect(option).toHaveTextContent('Common · Plains · Light')
    expect(screen.queryByRole('option', { name: /^Mossgreen/ })).not.toBeInTheDocument()
    expect(api.callsTo('GET', '/api/components').some((c) => c.query.get('type') === 'thread' && c.query.get('search') === 'wheat')).toBe(true)

    await user.keyboard('{ArrowDown}{Enter}')
    expect(box).toHaveValue('Wheatgold Thread')
    expect(box).toHaveAttribute('aria-expanded', 'false')
    await user.click(roll())
    await waitFor(() => expect(api.callsTo('POST', '/api/gm/weave/preview')[0]?.body).toMatchObject({ threadId: wheat.id }))
  })

  it('sends element and monster type limits, showing the types capitalized', async () => {
    const api = fakeApi(routes([rolled()]))
    const user = userEvent.setup()
    renderApp('/weave/quick')
    const monsters = within(await screen.findByRole('group', { name: 'Monster type' }))

    expect(monsters.getByText(/Monster type \(any of them\) · any/)).toBeInTheDocument()
    await user.click(monsters.getByRole('button', { name: 'Undead' }))
    await user.click(within(screen.getByRole('group', { name: 'Element' })).getByRole('button', { name: 'Fire' }))
    expect(screen.getByRole('heading', { name: 'Coating · Random · Undead' })).toBeInTheDocument()
    await user.click(roll())

    await waitFor(() => expect(api.callsTo('POST', '/api/gm/weave/preview')[0]?.body).toMatchObject({ limits: { mobTypes: ['undead'], elements: ['fire'] } }))
  })

  it('gives sizes in tiles with the generator’s limits', async () => {
    fakeApi(routes([rolled()]))
    renderApp('/weave/quick')

    const width = await screen.findByRole('spinbutton', { name: 'Width (tiles)' })
    await waitFor(() => expect(width).toHaveAttribute('placeholder', '15–100'))
    expect(width).toHaveAttribute('min', '15')
    expect(width).toHaveAttribute('max', '100')
    expect(screen.getByRole('spinbutton', { name: 'Events' })).toHaveAttribute('placeholder', '5–60')
  })

  it('lowers the size limits to the demo’s caps in the public demo', async () => {
    fakeApi({
      ...routes([rolled()]),
      'GET /api/demo': { enabled: true, paused: false, playerId: player.id, playerName: player.name, nextResetUtc: null, feedbackUrl: null, maxRealmSize: 60, maxEventCount: 30 },
    })
    renderApp('/weave/quick')

    const width = await screen.findByRole('spinbutton', { name: 'Width (tiles)' })
    await waitFor(() => expect(width).toHaveAttribute('max', '60'))
    expect(width).toHaveAttribute('placeholder', '15–60')
    expect(screen.getByRole('spinbutton', { name: 'Events' })).toHaveAttribute('placeholder', '5–30')
  })

  it('selects and unselects every option in a limit at once', async () => {
    const api = fakeApi(routes([rolled()]))
    const user = userEvent.setup()
    renderApp('/weave/quick')

    const biomeGroup = within(await screen.findByRole('group', { name: 'Biome' }))
    await user.click(biomeGroup.getByRole('button', { name: 'Forest' }))
    await user.click(biomeGroup.getByRole('button', { name: 'Select all' }))
    expect(biomeGroup.getAllByRole('button', { pressed: true })).toHaveLength(biomes.length)
    expect(within(screen.getByRole('group', { name: 'Realm kind' })).queryAllByRole('button', { pressed: true })).toHaveLength(0)

    await user.click(within(screen.getByRole('group', { name: 'Realm kind' })).getByRole('button', { name: 'Select all' }))
    await user.click(roll())
    await screen.findByRole('region', { name: 'Rolled components' })
    expect(api.callsTo('POST', '/api/gm/weave/preview')[0].body).toMatchObject({ limits: { biomes: [...biomes], kinds: [...realmKinds] } })

    await user.click(biomeGroup.getByRole('button', { name: 'Unselect all' }))
    expect(biomeGroup.queryAllByRole('button', { pressed: true })).toHaveLength(0)
    expect(biomeGroup.getByRole('button', { name: 'Select all' })).toBeInTheDocument()
  })

  it('opens the realm a chosen map already made instead of weaving a copy', async () => {
    const api = fakeApi(routes([onMap(moss, 'realm-1')]))
    const user = userEvent.setup()
    renderApp('/weave/quick')
    await screen.findByRole('region', { name: 'Advanced options' })

    // Choosing the map is enough: its own components show without a roll.
    await pick(user, 'Map', 'mossy', /^Mossy Hollow/)
    const result = await screen.findByRole('region', { name: 'Rolled components' })
    expect(within(result).getByRole('heading', { name: 'A realm already woven' })).toBeInTheDocument()
    expect(api.callsTo('POST', '/api/gm/weave/preview')[0].body).toMatchObject({ mapId: 'map-1', threadId: null, randomSlots: [] })

    await user.click(screen.getByRole('button', { name: 'Open this realm' }))
    await waitFor(() => expect(api.callsTo('GET', '/api/realms/realm-1')).not.toHaveLength(0))
    expect(api.callsTo('POST', '/api/gm/weave')).toHaveLength(0)
  })

  it('rolls and re-rolls the other slots on a chosen map, and goes back to its own components', async () => {
    const api = fakeApi(routes([onMap(moss, 'realm-1'), onMap(wheat)]))
    const user = userEvent.setup()
    renderApp('/weave/quick')
    await screen.findByRole('region', { name: 'Advanced options' })
    const last = () => api.callsTo('POST', '/api/gm/weave/preview').at(-1)?.body

    await pick(user, 'Map', 'mossy', /^Mossy Hollow/)
    await screen.findByRole('heading', { name: 'A realm already woven' })
    await user.click(roll())
    expect(await screen.findByRole('heading', { name: 'A new mirror from' })).toBeInTheDocument()
    expect(last()).toMatchObject({ mapId: 'map-1', needleId: null, threadId: null, coatingId: null, randomSlots: ['needle', 'thread', 'coating'] })
    expect(within(screen.getByRole('main')).getByRole('button', { name: 'Weave' })).toBeEnabled()

    // Re-roll keeps the rest of the card, and names the slot, so the map doesn't fill it back in.
    await user.click(screen.getByRole('button', { name: 'Re-roll thread' }))
    await waitFor(() => expect(last()).toMatchObject({ mapId: 'map-1', needleId: needle.id, threadId: null, coatingId: wax.id, randomSlots: ['thread'] }))

    // A component picked by hand shows at once, on top of what was rolled.
    await pick(user, 'Coating', 'cave', /^Cave Pitch/)
    await waitFor(() => expect(last()).toMatchObject({ mapId: 'map-1', threadId: wheat.id, coatingId: cavePitch.id, randomSlots: [] }))

    await user.click(screen.getByRole('button', { name: 'Use the map’s own components' }))
    await waitFor(() => expect(last()).toMatchObject({ mapId: 'map-1', needleId: null, threadId: null, coatingId: null, randomSlots: [] }))
    expect(screen.getByRole('combobox', { name: 'Coating' })).toHaveValue('')
    expect(screen.getByRole('combobox', { name: 'Map' })).toHaveValue('Mossy Hollow')
  })

  it('keeps the rolled components when a second change comes before the first one’s preview', async () => {
    const pending = new Promise<never>(() => {})
    const previews = [onMap(moss, 'realm-1'), onMap(wheat), pending]
    let call = 0
    const api = fakeApi({ ...routes([]), 'POST /api/gm/weave/preview': () => previews[Math.min(call++, previews.length - 1)] })
    const user = userEvent.setup()
    renderApp('/weave/quick')
    await screen.findByRole('region', { name: 'Advanced options' })
    const last = () => api.callsTo('POST', '/api/gm/weave/preview').at(-1)?.body

    await pick(user, 'Map', 'mossy', /^Mossy Hollow/)
    await screen.findByRole('heading', { name: 'A realm already woven' })
    await user.click(roll())
    await screen.findByRole('heading', { name: 'A new mirror from' })

    await pick(user, 'Coating', 'cave', /^Cave Pitch/)
    await pick(user, 'Needle', 'begin', /^Beginner's Needle/)
    await waitFor(() => expect(api.callsTo('POST', '/api/gm/weave/preview')).toHaveLength(4))
    expect(last()).toMatchObject({ mapId: 'map-1', needleId: needle.id, threadId: wheat.id, coatingId: cavePitch.id, randomSlots: [] })
  })

  it('keeps the rolled components after a preview fails', async () => {
    const previews = [onMap(moss, 'realm-1'), onMap(wheat), problem(500, 'Something broke'), onMap(wheat)]
    let call = 0
    const api = fakeApi({ ...routes([]), 'POST /api/gm/weave/preview': () => previews[Math.min(call++, previews.length - 1)] })
    const user = userEvent.setup()
    renderApp('/weave/quick')
    await screen.findByRole('region', { name: 'Advanced options' })

    await pick(user, 'Map', 'mossy', /^Mossy Hollow/)
    await screen.findByRole('heading', { name: 'A realm already woven' })
    await user.click(roll())
    await screen.findByRole('heading', { name: 'A new mirror from' })
    await pick(user, 'Coating', 'cave', /^Cave Pitch/)
    await screen.findByText(/Something broke/)

    await pick(user, 'Needle', 'begin', /^Beginner's Needle/)
    await waitFor(() => expect(api.callsTo('POST', '/api/gm/weave/preview')).toHaveLength(4))
    expect(api.callsTo('POST', '/api/gm/weave/preview')[3].body).toMatchObject({ needleId: needle.id, threadId: wheat.id, coatingId: cavePitch.id })
  })

  it('still rolls the other slots when one is picked before the roll returns', async () => {
    const pending = new Promise<never>(() => {})
    const previews = [onMap(moss, 'realm-1'), pending]
    let call = 0
    const api = fakeApi({ ...routes([]), 'POST /api/gm/weave/preview': () => previews[Math.min(call++, previews.length - 1)] })
    const user = userEvent.setup()
    renderApp('/weave/quick')
    await screen.findByRole('region', { name: 'Advanced options' })

    await pick(user, 'Map', 'mossy', /^Mossy Hollow/)
    await screen.findByRole('heading', { name: 'A realm already woven' })
    await user.click(roll())
    await pick(user, 'Coating', 'cave', /^Cave Pitch/)
    await waitFor(() => expect(api.callsTo('POST', '/api/gm/weave/preview')).toHaveLength(3))
    expect(api.callsTo('POST', '/api/gm/weave/preview')[2].body).toMatchObject({ mapId: 'map-1', coatingId: cavePitch.id, randomSlots: ['needle', 'thread'] })
  })

  it('shows why nothing can be woven', async () => {
    fakeApi(routes([{ ...rolled(), coating: null, canWeave: false, issues: [{ slot: 'coating', field: 'coatingId', code: 'no-candidates', message: 'No Coating in the catalog fits the limits.' }] }]))
    const user = userEvent.setup()
    renderApp('/weave/quick')

    await user.click(await screen.findByRole('button', { name: 'Roll' }))

    expect(await screen.findByText('No Coating in the catalog fits the limits.')).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('button', { name: 'Weave' })).toBeDisabled()
  })
})
