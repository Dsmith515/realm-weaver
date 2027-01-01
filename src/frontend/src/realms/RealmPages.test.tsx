import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Realm, RealmArea, RealmGroup, RealmSummary } from '../api/types'
import { fakeApi, type ApiCall } from '../test/fakeApi'
import { component, player } from '../test/fixtures'
import { renderApp } from '../test/render'

const viewAsPlayer = () => localStorage.setItem('realm-weaver.role', 'player')

const summary: RealmSummary = {
  id: 'realm-1',
  playerId: player.id,
  mapComponentId: 'map-1',
  kind: 'fieldWithDungeon',
  biome: 'forest',
  element: 'earth',
  mobTypes: ['beast'],
  width: 24,
  height: 20,
  floorCount: 1,
  threat: 2,
  dangerModifier: 1,
  encounterVariant: 7,
  seed: '18446744073709551000',
  generatorVersion: '0.3.0',
  createdAt: '2026-11-12T12:00:00Z',
  completionCount: 0,
  areas: [
    { id: 'field', kind: 'field', name: 'Forest field', floorNumber: 0 },
    { id: 'floor-1', kind: 'dungeonFloor', name: 'Floor 1', floorNumber: 1 },
  ],
}

function area(id: string, eventId: string, eventName: string): RealmArea {
  return {
    id,
    kind: id === 'field' ? 'field' : 'dungeonFloor',
    name: id,
    floorNumber: id === 'field' ? 0 : 1,
    width: 24,
    height: 20,
    terrainRows: [],
    spawn: null,
    events: [
      {
        id: eventId,
        templateId: 'beast-lair',
        name: eventName,
        category: 'encounter',
        footprint: { x: 1, y: 1, width: 2, height: 2 },
        location: 'B2:C3',
        mobs: [{ archetypeId: 'grey-wolf', name: 'Grey wolf', role: 'minion', count: 3 }],
      },
    ],
    features: [{ id: 'T1', kind: 'trap', position: { x: 5, y: 5 }, description: 'Pit trap', location: 'F6' }],
    rooms: [],
  }
}

const digest = {
  mobs: [
    {
      archetypeId: 'wolf',
      name: 'Wolf',
      count: 4,
      placements: [
        { areaId: 'field', areaKind: 'field' as const, floorNumber: 0, eventId: 'E1', eventName: 'Wolf den', location: 'B2-C3', count: 3 },
        { areaId: 'floor-1', areaKind: 'dungeonFloor' as const, floorNumber: 1, eventId: 'E2', eventName: 'Guard post', location: 'D4', count: 1 },
      ],
    },
  ],
  loot: [
    { areaName: 'Field', id: 'F1', name: 'Chest', location: 'C4' },
    { areaName: 'Floor 1', id: 'F2', name: 'Chest', location: 'A2' },
    { areaName: 'Field', id: 'F3', name: 'Chest', location: 'D9' },
  ],
  resourceNodes: [],
  settlements: [
    { areaName: 'Field', id: 'E2', name: 'Village', location: 'D2-F5', population: 'bustling' as const, wealth: 'prosperous' as const },
    { areaName: 'Field', id: 'E4', name: 'Hamlet', location: 'J8-K9', population: 'sparse' as const, wealth: 'poor' as const },
  ],
}

const realm = {
  summary,
  document: {
    generatorVersion: '0.3.0',
    seed: summary.seed,
    threat: 2,
    request: { element: 'nature' },
    theme: null,
    areas: [area('field', 'E1', 'Wolf den'), area('floor-1', 'E2', 'Guard post')],
    objectives: [
      { id: 'O1', key: 'floor-1/E2/take-the-post', templateId: 'take-the-post', title: 'Take the post', description: 'Hold it.', scope: 'event', areaId: 'floor-1', eventId: 'E2', eventName: 'Guard post', location: 'B2:C3' },
      { id: 'O2', key: 'realm/clear-the-realm', templateId: 'clear-the-realm', title: 'Clear the realm', description: 'Every hostile group.', scope: 'realm' },
    ],
  },
  digest,
} as unknown as Realm

const candidates = [
  ...(realm.document.objectives ?? []),
  { id: 'P', key: 'field/E1/slay-the-beast', templateId: 'slay-the-beast', title: 'Slay or drive off the beast', description: 'For good.', scope: 'event', areaId: 'field', eventId: 'E1', eventName: 'Wolf den', location: 'B2:C3' },
]

const svgFor = (call: ApiCall) =>
  new Response(
    `<svg xmlns="http://www.w3.org/2000/svg"><g data-event-id="${call.query.get('area') === 'floor-1' ? 'E2' : 'E1'}"><rect/></g><g data-feature-id="T1"><rect/></g></svg>`,
    { headers: { 'content-type': 'image/svg+xml' } },
  )

const mirror: RealmSummary = {
  ...summary,
  id: 'realm-2',
  components: {
    mapName: "Beginner's Mossgreen Beastward Wax Forest Field and Dungeon Map",
    needle: { id: 'n', name: "Beginner's Needle" },
    thread: { id: 't', name: 'Wheatgold Thread' },
    coating: { id: 'c', name: 'Beastward Wax' },
  },
  isMirror: true,
  originalRealmId: 'realm-1',
}

/** A page of groups, as the Realms list asks for them. */
const alone = (realm: RealmSummary): RealmGroup => ({ realm, matches: true, mirrorCount: 0, matchingMirrorCount: 0, mirrors: [] })
const groupsOf = (...items: RealmGroup[]) => ({
  items,
  page: 1,
  pageSize: 25,
  totalCount: items.length,
  mirrorCount: items.reduce((sum, g) => sum + g.matchingMirrorCount, 0),
  mapFlags: {},
  heldMapIds: [],
})

const mapDetails = {
  map: component('map', 'Forest field + dungeon', { id: 'map-1', map: { seed: '42', needleId: 'n', threadId: 't', coatingId: 'c', width: 24, height: 20, eventCount: 6, generatorVersion: '0.5.0', createdByPlayerId: null, objectives: [], flags: { mapRequired: true, componentsMustMatch: false, unique: false } } }),
  needle: null,
  thread: null,
  coating: null,
  originalRealm: {
    realmId: 'realm-1',
    threat: 2,
    digest,
  },
}

const weaverRow = { id: player.id, name: player.name, completions: 0, holdsMap: false, isWeaver: true }

/** A roster page from rows, filtered by the search like the server would. */
function rosterOf(rows: typeof weaverRow[], weaver: typeof weaverRow | null = weaverRow) {
  return (call: ApiCall) => {
    const search = call.query.get('search')?.toLowerCase() ?? ''
    const items = rows.filter((r) => r.name.toLowerCase().includes(search))
    return { items, page: Number(call.query.get('page') ?? 1), pageSize: 10, totalCount: items.length, weaver }
  }
}

const noCompletions = { completions: [], players: [], playerCount: 0, page: 1, pageSize: 10, totalCount: 0, objectiveCounts: {} }

function routes() {
  return {
    'GET /api/realms/:id/roster': rosterOf([weaverRow]),
    'GET /api/info': { name: 'Realm Weaver', version: '1.0.0' },
    'GET /api/players': [player],
    'GET /api/realms': { items: [summary, mirror], page: 1, pageSize: 25, totalCount: 2, mapFlags: {}, heldMapIds: [] },
    'GET /api/realms/groups': groupsOf(alone(summary), alone({ ...mirror, originalRealmId: null })),
    'GET /api/realms/:id': realm,
    'GET /api/realms/:id/completions': noCompletions,
    'GET /api/maps/:id/details': mapDetails,
    'GET /api/realms/:id/export': svgFor,
  }
}

const phone = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.startsWith('(max-width'), addEventListener: () => {}, removeEventListener: () => {} }))

/** Opens Objectives or Key from the toolbar: the panel beside the map, or on a phone the sheet over it. */
async function openPanel(user: ReturnType<typeof userEvent.setup>, name: 'Objectives' | 'Key') {
  await user.click(await screen.findByRole('button', { name: name === 'Key' ? 'Key' : /^Objectives \(\d+\)$/ }))
  return screen.findByRole(window.matchMedia?.('(max-width: 860px)').matches ? 'dialog' : 'complementary', { name: new RegExp(`^${name}`) })
}

/** Opens an objective's form. */
async function openObjective(user: ReturnType<typeof userEvent.setup>, title: RegExp) {
  const panel = await openPanel(user, 'Objectives')
  await user.click(within(panel).getByRole('button', { name: title }))
  return within(panel).findByRole('region', { name: 'Completion' })
}

const openExport = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Export' }))
  return screen.findByRole('dialog', { name: 'Export' })
}

describe('Realm pages', () => {
  it('lists every realm for the GM, with a link to each', async () => {
    const api = fakeApi(routes())
    renderApp('/realms')

    expect(await screen.findByRole('link', { name: 'Forest field + dungeon' })).toHaveAttribute('href', '/realms/realm-1')
    expect(screen.getAllByText('danger from mismatched components')).toHaveLength(2)
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['All', 'Quick Weave', 'Player-made'])
    const query = api.callsTo('GET', '/api/realms/groups')[0].query
    expect(query.get('scope')).toBe('all')
    expect(query.get('playerId')).toBeNull()
  })

  it('lists GM Quick Weaves on their own tab', async () => {
    const api = fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/realms')

    await user.click(await screen.findByRole('tab', { name: 'Quick Weave' }))

    await waitFor(() => expect(api.callsTo('GET', '/api/realms/groups').some((c) => c.query.get('scope') === 'quick')).toBe(true))
    expect(screen.getByRole('tab', { name: 'Quick Weave' })).toHaveAttribute('aria-selected', 'true')
  })

  it('starts a player’s list at page 1 after the GM paged through Quick Weaves', async () => {
    const api = fakeApi({
      ...routes(),
      'GET /api/realms/groups': (call: ApiCall) => ({ ...groupsOf(alone(summary)), page: Number(call.query.get('page')), totalCount: 60 }),
    })
    const user = userEvent.setup()
    renderApp('/realms')

    await user.click(await screen.findByRole('tab', { name: 'Quick Weave' }))
    await user.click(await screen.findByRole('button', { name: 'Next' }))
    await waitFor(() => expect(api.callsTo('GET', '/api/realms/groups').at(-1)?.query.get('page')).toBe('2'))
    await user.click(within(screen.getByRole('group', { name: 'Viewing as' })).getByRole('button', { name: 'Player' }))

    await waitFor(() => expect(api.callsTo('GET', '/api/realms/groups').at(-1)?.query.get('playerId')).toBe(player.id))
    expect(api.callsTo('GET', '/api/realms/groups').at(-1)?.query.get('page')).toBe('1')
  })

  describe('tags and filters', () => {
    const pinned = { id: 'O1', key: 'free-captive:E3', templateId: 'free-captive', title: 'Free the captive', description: '', scope: 'event' as const }
    const tagged: RealmSummary = { ...summary, completionCount: 3, pinnedObjective: pinned, weaverName: 'Wanderer' }
    const quick: RealmSummary = { ...summary, id: 'realm-q', playerId: null, mapComponentId: 'map-q', kind: 'field', biome: 'plains', dangerModifier: 0 }
    const page = {
      ...groupsOf(alone(tagged), alone(quick)),
      mapFlags: { 'map-1': { mapRequired: true, unique: true, componentsMustMatch: false } },
      heldMapIds: ['map-1'],
    }
    const cardOf = (realmName: string) => screen.getByRole('link', { name: realmName }).closest('li')!
    const tagsOf = (realmName: string) =>
      within(within(cardOf(realmName)).getByRole('list', { name: 'Tags' }))
        .getAllByRole('listitem')
        .map((t) => t.textContent)
    const completionsOf = (realmName: string) => within(cardOf(realmName)).queryByRole('list', { name: 'Completions' })

    it('tags a card with its map rules, completions and the GM’s pin, each explained', async () => {
      fakeApi({ ...routes(), 'GET /api/realms/groups': page })
      renderApp('/realms')

      await screen.findByRole('link', { name: 'Forest field + dungeon' })
      expect(tagsOf('Forest field + dungeon')).toEqual(['Map required', 'Unique', 'Pinned'])
      // Completed has a corner of its own.
      expect(completionsOf('Forest field + dungeon')).toHaveTextContent('Completed ×3')
      const unique = within(cardOf('Forest field + dungeon')).getByText('Unique')
      expect(unique).toHaveAttribute('aria-label', expect.stringContaining('only one player'))
      expect(unique).toHaveAttribute('tabindex', '0')
      // A plain realm has no tag list at all.
      expect(within(screen.getByRole('link', { name: 'Plains field' }).closest('li')!).queryByRole('list', { name: 'Tags' })).not.toBeInTheDocument()
      expect(completionsOf('Plains field')).not.toBeInTheDocument()
    })

    it('shows a player the maps they hold, but not the GM’s pin', async () => {
      viewAsPlayer()
      fakeApi({ ...routes(), 'GET /api/realms/groups': page })
      renderApp('/realms')

      await screen.findByRole('link', { name: 'Forest field + dungeon' })
      expect(tagsOf('Forest field + dungeon')).toEqual(['Map held', 'Map required', 'Unique'])
    })

    it('says what each realm is: kind, biome, threat and who opened it', async () => {
      fakeApi({ ...routes(), 'GET /api/realms/groups': page })
      renderApp('/realms')

      await screen.findByRole('link', { name: 'Forest field + dungeon' })
      expect(cardOf('Forest field + dungeon')).toHaveTextContent('Forest · Field + Dungeon')
      expect(cardOf('Forest field + dungeon')).toHaveTextContent('Threat 2 +1 danger from mismatched components · Woven by Wanderer')
      expect(cardOf('Plains field')).toHaveTextContent('Plains · Field')
      expect(cardOf('Plains field')).toHaveTextContent('Threat 2 · Quick Weave')
    })

    it('gives a mirror with no original in the list its own card, saying what it holds', async () => {
      fakeApi(routes())
      renderApp('/realms')

      const mirrorCard = (await screen.findByRole('link', { name: "Beginner's Mossgreen Beastward Wax Forest Field and Dungeon Map" })).closest('li')!
      expect(within(mirrorCard).getByText('Earth · Beast')).toBeInTheDocument()
      // One link, to itself: the original isn't named.
      expect(within(mirrorCard).getAllByRole('link')).toHaveLength(1)
      expect(within(cardOf('Forest field + dungeon')).queryByText('Earth · Beast')).not.toBeInTheDocument()
    })

    it('heads the realm page with only its name, components and warnings, and has the rest in Map details', async () => {
      fakeApi({ ...routes(), 'GET /api/realms/:id': { ...realm, summary: { ...mirror, weaverName: 'Wanderer' } } })
      const user = userEvent.setup()
      renderApp('/realms/realm-2')

      // Without the trailing "Map" (DESIGN.md).
      expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/^Beginner's Mossgreen Beastward Wax Forest Field and Dungeon$/)
      await waitFor(() => expect(screen.getByText('Mirror').closest('p')).toHaveTextContent('Earth · BeastSame map as the original (Earth · Beast)'))
      expect(screen.getByText("Beginner's Needle · Wheatgold Thread · Beastward Wax")).toBeInTheDocument()
      expect(screen.getByText('Mismatched components: danger +1.')).toBeInTheDocument()
      expect(screen.queryByText(/Woven by|Seed|generator/)).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Map details' }))
      const facts = await screen.findByRole('region', { name: 'This realm' })
      expect(within(facts).getByText('Opened').nextElementSibling).toHaveTextContent(`Woven by Wanderer, ${new Date(summary.createdAt).toLocaleString()}`)
    })

    it('lists an original realm’s mirrors by the components swapped in', async () => {
      const original: RealmSummary = {
        ...summary,
        components: { mapName: 'Forest map', needle: { id: 'n', name: "Beginner's Needle" }, thread: { id: 'moss', name: 'Mossgreen Thread' }, coating: { id: 'c', name: 'Beastward Wax' } },
      }
      const api = fakeApi({
        ...routes(),
        'GET /api/realms': { items: [mirror], page: 1, pageSize: 100, totalCount: 1, mapFlags: {}, heldMapIds: [] },
        'GET /api/realms/:id': (call: ApiCall) => ({ ...realm, summary: call.path.endsWith('realm-2') ? mirror : original }),
      })
      const user = userEvent.setup()
      renderApp('/realms/realm-1')

      await user.click(await screen.findByRole('button', { name: 'Mirrors (1)' }))
      const query = api.callsTo('GET', '/api/realms')[0].query
      expect([query.get('mapId'), query.get('mirror')]).toEqual(['map-1', 'true'])
      const dialog = screen.getByRole('dialog', { name: 'Mirrors of Forest map' })
      expect(within(dialog).getByText('in place of Mossgreen Thread')).toBeInTheDocument()

      // Following one opens that realm, closes the list, and doesn't offer mirrors of a mirror.
      await user.click(within(dialog).getByRole('link', { name: 'Wheatgold Thread' }))
      expect(await screen.findByRole('link', { name: 'the original' })).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^Mirrors/ })).not.toBeInTheDocument()
    })

    it('shows no Mirrors button on a realm without any', async () => {
      const api = fakeApi({ ...routes(), 'GET /api/realms': { items: [], page: 1, pageSize: 100, totalCount: 0, mapFlags: {}, heldMapIds: [] } })
      renderApp('/realms/realm-1')

      await waitFor(() => expect(api.callsTo('GET', '/api/realms')).toHaveLength(1))
      expect(await screen.findByRole('button', { name: 'Map details' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^Mirrors/ })).not.toBeInTheDocument()
    })

    it('links a mirror’s realm page to the original', async () => {
      fakeApi({ ...routes(), 'GET /api/realms/:id': { ...realm, summary: { ...realm.summary, id: 'realm-2', isMirror: true, originalRealmId: 'realm-1' } } })
      renderApp('/realms/realm-2')

      expect(await screen.findByRole('link', { name: 'the original' })).toHaveAttribute('href', '/realms/realm-1')
    })

    it('says what the original holds, however many realms its map has', async () => {
      const original = { ...summary, element: 'water' as const, mobTypes: ['undead'] }
      const api = fakeApi({
        ...routes(),
        'GET /api/realms': { items: [], page: 1, pageSize: 100, totalCount: 101, mapFlags: {}, heldMapIds: [] },
        'GET /api/realms/:id': (call: ApiCall) => ({ ...realm, summary: call.path.endsWith('/realm-1') ? original : mirror }),
      })
      renderApp('/realms/realm-2')

      await waitFor(() => expect(screen.getByText('Mirror').closest('p')).toHaveTextContent('Same map as the original (Water · Undead)'))
      expect(api.callsTo('GET', '/api/realms/realm-1')).toHaveLength(1)
    })

    it('sends search and filters to the API and starts again at page 1', async () => {
      const api = fakeApi({
        ...routes(),
        'GET /api/realms/groups': (call: ApiCall) => ({ ...page, page: Number(call.query.get('page')), totalCount: 60 }),
      })
      const user = userEvent.setup()
      renderApp('/realms')
      const last = () => api.callsTo('GET', '/api/realms/groups').at(-1)!.query

      await user.click(await screen.findByRole('button', { name: 'Next' }))
      await waitFor(() => expect(last().get('page')).toBe('2'))

      await user.type(screen.getByRole('textbox', { name: 'Search realms' }), 'moss')
      await user.selectOptions(screen.getByRole('combobox', { name: 'Kind' }), 'dungeon')
      await user.selectOptions(screen.getByRole('combobox', { name: 'Biome' }), 'forest')
      await user.selectOptions(screen.getByRole('combobox', { name: 'Mirrors' }), 'true')
      await user.selectOptions(screen.getByRole('combobox', { name: 'Map rules' }), 'unique')

      await waitFor(() => expect(last().get('rule')).toBe('unique'))
      expect(last().get('mirror')).toBe('true')
      expect(last().get('q')).toBe('moss')
      expect(last().get('kind')).toBe('dungeon')
      expect(last().get('biome')).toBe('forest')
      expect(last().get('page')).toBe('1')
    })

    it('keeps the tab, filters and page in the address, and the realm’s page links back to them', async () => {
      const api = fakeApi({
        ...routes(),
        'GET /api/realms/groups': (call: ApiCall) => ({ ...page, page: Number(call.query.get('page') ?? 1), totalCount: 60 }),
      })
      const user = userEvent.setup()
      renderApp('/realms?tab=quick&q=moss&biome=forest&mirror=false&page=2')

      await user.click(await screen.findByRole('link', { name: 'Forest field + dungeon' }))
      const first = api.callsTo('GET', '/api/realms/groups')[0].query
      expect(['scope', 'q', 'biome', 'mirror', 'page'].map((k) => first.get(k))).toEqual(['quick', 'moss', 'forest', 'false', '2'])
      expect(await screen.findByRole('link', { name: '← Realms' })).toHaveAttribute('href', '/realms?tab=quick&q=moss&biome=forest&mirror=false&page=2')

      await user.click(screen.getByRole('link', { name: '← Realms' }))
      expect(await screen.findByRole('textbox', { name: 'Search realms' })).toHaveValue('moss')
      expect(screen.getByRole('tab', { name: 'Quick Weave' })).toHaveAttribute('aria-selected', 'true')

      // The menu's own link is a fresh visit: the plain list, with an empty search box.
      await user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Realms' }))
      await waitFor(() => expect(screen.getByRole('textbox', { name: 'Search realms' })).toHaveValue(''))
      expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true')
    })

    it('goes back to page 1 when the address asks for a page past the end', async () => {
      const api = fakeApi({
        ...routes(),
        'GET /api/realms/groups': (call: ApiCall) => {
          const asked = Number(call.query.get('page'))
          return { ...page, items: asked > 1 ? [] : page.items, page: asked }
        },
      })
      renderApp('/realms?page=9')

      expect(await screen.findByRole('link', { name: 'Forest field + dungeon' })).toBeInTheDocument()
      expect(api.callsTo('GET', '/api/realms/groups').map((c) => c.query.get('page'))).toEqual(['9', '1'])
    })

    it('gives a player Woven, Assigned and Completed lists of their own', async () => {
      viewAsPlayer()
      const api = fakeApi({ ...routes(), 'GET /api/realms/groups': page })
      const user = userEvent.setup()
      renderApp('/realms')

      await user.click(await screen.findByRole('tab', { name: 'Assigned' }))
      await waitFor(() => expect(api.callsTo('GET', '/api/realms/groups').at(-1)!.query.get('scope')).toBe('assigned'))
      expect(api.callsTo('GET', '/api/realms/groups').at(-1)!.query.get('playerId')).toBe(player.id)

      await user.click(screen.getByRole('tab', { name: 'Completed' }))
      await waitFor(() => expect(api.callsTo('GET', '/api/realms/groups').at(-1)!.query.get('scope')).toBe('completed'))
    })
  })

  describe('mirrors under their original', () => {
    const fire: RealmSummary = { ...mirror, id: 'realm-3', element: 'fire', mobTypes: ['elemental'], playerId: null, components: { ...mirror.components!, thread: { id: 'e', name: 'Emberwire Thread' } } }
    const original: RealmSummary = { ...summary, components: { ...mirror.components!, mapName: 'Trailing Warren' } }
    const group: RealmGroup = { realm: original, matches: true, mirrorCount: 2, matchingMirrorCount: 2, mirrors: [fire, mirror] }
    const onlyMirrors: RealmGroup = { ...group, matches: false, matchingMirrorCount: 1, mirrors: [fire] }
    const withGroups = (...groups: RealmGroup[]) => ({ ...routes(), 'GET /api/realms/groups': groupsOf(...groups), 'GET /api/realms/:id': { ...realm, summary: fire } })

    it('folds them into one bar, and opens and closes it from the keyboard', async () => {
      fakeApi(withGroups(group))
      const user = userEvent.setup()
      renderApp('/realms')

      const bar = await screen.findByRole('button', { name: '2 mirrors of Trailing Warren' })
      expect(bar).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('list', { name: 'Mirrors of Trailing Warren' })).not.toBeInTheDocument()
      expect(screen.getByText('Page 1 of 1 · 1 realm, with 2 mirrors')).toBeInTheDocument()

      bar.focus()
      await user.keyboard('{Enter}')
      const list = await screen.findByRole('list', { name: 'Mirrors of Trailing Warren' })
      expect(bar).toHaveAttribute('aria-expanded', 'true')
      expect(bar).toHaveAttribute('aria-controls', list.id)
      expect(bar).toHaveFocus()
      // Each link says everything that tells it from the next, and none repeats the Mirror tag.
      expect(within(list).getAllByRole('link').map((l) => l.textContent)).toEqual([
        "Fire · Elemental Threat 2 Beginner's Needle · Emberwire Thread · Beastward Wax",
        "Earth · Beast Threat 2 Beginner's Needle · Wheatgold Thread · Beastward Wax · Woven by a player",
      ])
      expect(within(list).queryByText('Mirror')).not.toBeInTheDocument()

      await user.keyboard(' ')
      await waitFor(() => expect(screen.queryByRole('list', { name: 'Mirrors of Trailing Warren' })).not.toBeInTheDocument())
    })

    it('opens by itself when only mirrors match, and can still be folded', async () => {
      fakeApi(withGroups(onlyMirrors))
      const user = userEvent.setup()
      renderApp('/realms?q=ember')

      const bar = await screen.findByRole('button', { name: '1 of 2 mirrors matches · Trailing Warren' })
      expect(bar).toHaveAttribute('aria-expanded', 'true')
      await user.click(bar)
      await waitFor(() => expect(bar).toHaveAttribute('aria-expanded', 'false'))
    })

    it('has no bar when no mirror matches, and says when it holds only the newest', async () => {
      fakeApi(withGroups({ ...group, matchingMirrorCount: 0, mirrors: [] }, { ...onlyMirrors, realm: { ...original, id: 'realm-9' }, mirrorCount: 51, matchingMirrorCount: 51 }))
      renderApp('/realms')

      expect(await screen.findByText('These are the newest 1. Search to narrow them down.')).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: /mirrors/ })).toHaveLength(1)
    })

    it('keeps a group open on the way back from one of its mirrors, and folds it again for another filter', async () => {
      fakeApi(withGroups(group))
      const user = userEvent.setup()
      renderApp('/realms')

      await user.click(await screen.findByRole('button', { name: '2 mirrors of Trailing Warren' }))
      await user.click(await screen.findByRole('link', { name: /^Fire/ }))
      await user.click(await screen.findByRole('link', { name: '← Realms' }))
      expect(await screen.findByRole('list', { name: 'Mirrors of Trailing Warren' })).toBeInTheDocument()

      await user.selectOptions(screen.getByRole('combobox', { name: 'Biome' }), 'forest')
      expect(await screen.findByRole('button', { name: '2 mirrors of Trailing Warren' })).toHaveAttribute('aria-expanded', 'false')
    })

    it('never shows the GM’s list in a player’s view with no player chosen', async () => {
      fakeApi({ ...withGroups(group), 'GET /api/players': [] })
      const user = userEvent.setup()
      renderApp('/realms')

      await user.click(await screen.findByRole('tab', { name: 'Player-made' }))
      await screen.findByRole('link', { name: 'Trailing Warren' })
      await user.click(within(screen.getByRole('group', { name: 'Viewing as' })).getByRole('button', { name: 'Player' }))

      expect(await screen.findByText('Choose a player in the header.')).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Trailing Warren' })).not.toBeInTheDocument()
      expect(screen.queryByText(/^Page 1 of/)).not.toBeInTheDocument()
    })

    it('never shows one player’s list while another’s loads', async () => {
      viewAsPlayer()
      const other = { ...player, id: 'player-2', name: 'Second' }
      fakeApi({
        ...withGroups(group),
        'GET /api/players': [player, other],
        'GET /api/realms/groups': (call: ApiCall) => (call.query.get('playerId') === other.id ? new Promise(() => {}) : groupsOf(group)),
      })
      const user = userEvent.setup()
      renderApp('/realms')

      await screen.findByRole('link', { name: 'Trailing Warren' })
      await user.selectOptions(screen.getByRole('combobox', { name: 'Player' }), other.id)
      await waitFor(() => expect(screen.queryByRole('link', { name: 'Trailing Warren' })).not.toBeInTheDocument())
      expect(screen.queryByRole('button', { name: /mirrors/ })).not.toBeInTheDocument()
    })
  })

  it('names a realm after its map, lists its components and flags mirrors', async () => {
    fakeApi(routes())
    renderApp('/realms')

    const link = await screen.findByRole('link', { name: "Beginner's Mossgreen Beastward Wax Forest Field and Dungeon Map" })
    const item = link.closest('li')!
    expect(within(item).getByText("Beginner's Needle · Wheatgold Thread · Beastward Wax")).toBeInTheDocument()
    expect(within(item).getByText('Mirror')).toBeInTheDocument()
    expect(item).toHaveTextContent('Forest · Field + Dungeon')
    expect(within(screen.getByRole('link', { name: 'Forest field + dungeon' }).closest('li')!).queryByText('Mirror')).not.toBeInTheDocument()
  })

  it('lists the spawn point first and highlights it on the map', async () => {
    const withSpawn = {
      ...realm,
      document: { ...realm.document, areas: [{ ...area('field', 'E1', 'Wolf den'), spawn: { x: 2, y: 11 } }, area('floor-1', 'E2', 'Guard post')] },
    } as unknown as Realm
    fakeApi({
      ...routes(),
      'GET /api/realms/:id': withSpawn,
      'GET /api/realms/:id/export': () => new Response('<svg xmlns="http://www.w3.org/2000/svg"><g id="spawn" data-feature-id="S"><circle/></g></svg>'),
    })
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const key = await openPanel(user, 'Key')
    const buttons = within(within(key).getByRole('list', { name: 'Field' })).getAllByRole('button')
    expect(buttons[0]).toHaveAccessibleName('Spawn point C12')

    const svg = await screen.findByTestId('realm-svg')
    await waitFor(() => expect(svg.querySelector('[data-feature-id="S"]')).not.toBeNull())
    await user.click(buttons[0])
    expect(svg.querySelector('[data-feature-id="S"]')).toHaveClass('rw-highlight')
  })

  it('goes to an event or feature chosen in the Key, and marks its row', async () => {
    fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const svg = await screen.findByTestId('realm-svg')
    await waitFor(() => expect(svg.querySelector('[data-event-id="E1"]')).not.toBeNull())
    const key = await openPanel(user, 'Key')
    const den = within(key).getByRole('button', { name: /E1 Wolf den/ })
    await user.click(den)

    expect(svg.querySelector('[data-event-id="E1"]')).toHaveClass('rw-highlight')
    expect(den).toHaveAttribute('aria-current', 'true')
    expect(den).toHaveFocus() // beside the map, the list stays where it is
    expect(screen.queryByRole('button', { name: /^Back to/ })).not.toBeInTheDocument()
    expect(screen.getByText('Showing E1 Wolf den, Field, on the map.')).toHaveAttribute('role', 'status')
    expect(within(key).getByText('3× Grey wolf')).toBeInTheDocument()

    await user.click(within(key).getByRole('button', { name: 'Trap T1 · F6' }))
    expect(svg.querySelector('[data-feature-id="T1"]')).toHaveClass('rw-highlight')
    expect(svg.querySelector('[data-event-id="E1"]')).not.toHaveClass('rw-highlight')
    expect(den).not.toHaveAttribute('aria-current')
  })

  it('shows a settlement’s population and its structures by kind, and shows them on the map only when asked', async () => {
    const village = area('field', 'E1', 'Village')
    village.events[0] = {
      ...village.events[0],
      templateId: 'village',
      category: 'settlement',
      population: 'bustling',
      structures: [
        { id: 'B1', templateId: 'hut-cluster', name: 'Hut cluster', footprint: { x: 1, y: 1, width: 2, height: 2 }, location: 'B2:C3' },
        { id: 'B2', templateId: 'training-pit', name: 'Training pit', footprint: { x: 4, y: 1, width: 3, height: 3 }, location: 'E2:G4', ruined: true },
        { id: 'B3', templateId: 'hut-cluster', name: 'Hut cluster', footprint: { x: 1, y: 5, width: 2, height: 2 }, location: 'B6:C7' },
      ],
    }
    const api = fakeApi({ ...routes(), 'GET /api/realms/:id': { ...realm, document: { ...realm.document, areas: [village, realm.document.areas[1]] } } })
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    await openPanel(user, 'Key')
    expect(screen.getByText('Bustling · 3× Grey wolf')).toBeInTheDocument()
    const structures = screen.getByRole('list', { name: 'Structures in E1' })
    expect(within(structures).getByText('Hut cluster ×2: B1 B2:C3, B3 B6:C7')).toBeInTheDocument()
    expect(within(structures).getByText('Training pit (ruined): B2 E2:G4')).toBeInTheDocument()

    // Hidden from the map and every export until the GM asks for them.
    await waitFor(() => expect(api.callsTo('GET', '/api/realms/realm-1/export')).not.toHaveLength(0))
    expect(api.callsTo('GET', '/api/realms/realm-1/export').at(-1)!.query.get('structures')).toBeNull()
    await user.click(screen.getByRole('switch', { name: 'Show structures' }))
    await waitFor(() => expect(api.callsTo('GET', '/api/realms/realm-1/export').at(-1)!.query.get('structures')).toBe('show'))
    const menu = await openExport(user)
    expect(screen.getByRole('link', { name: 'Download SVG' })).toHaveAttribute('href', '/api/realms/realm-1/export?format=svg&area=field&structures=show')
    expect(screen.getByRole('link', { name: 'Placement sheet (Markdown)' })).toHaveAttribute('href', '/api/realms/realm-1/export?format=md&structures=show')
    expect(screen.getByRole('link', { name: 'JSON' })).toHaveAttribute('href', '/api/realms/realm-1/export?format=json&structures=show')

    // One setting, shown in both places.
    const include = within(menu).getByRole('switch', { name: 'Include structures' })
    expect(include).toBeChecked()
    await user.click(include)
    expect(screen.getByRole('switch', { name: 'Show structures' })).not.toBeChecked()
    expect(screen.getByRole('link', { name: 'JSON' })).toHaveAttribute('href', '/api/realms/realm-1/export?format=json')
  })

  it('has no structures switch on a realm without structures', async () => {
    fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    await openExport(user)
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })

  it('switches floors and offers exports for the shown area', async () => {
    const api = fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const key = await openPanel(user, 'Key')
    await user.click(screen.getByRole('tab', { name: 'Floor 1' }))

    expect(screen.getByRole('tab', { name: 'Floor 1' })).toHaveAttribute('aria-selected', 'true')
    expect(within(within(key).getByRole('list', { name: 'Floor 1' })).getByRole('button', { name: /E2 Guard post/ })).toBeInTheDocument()
    await waitFor(() => expect(api.callsTo('GET', '/api/realms/realm-1/export').at(-1)!.query.get('area')).toBe('floor-1'))
    const menu = await openExport(user)
    expect(within(within(menu).getByRole('group', { name: 'This area (Floor 1)' })).getByRole('link', { name: 'Download SVG' })).toHaveAttribute('href', '/api/realms/realm-1/export?format=svg&area=floor-1')
    const whole = within(menu).getByRole('group', { name: 'Whole realm' })
    expect(within(whole).getByRole('link', { name: 'All maps (zip)' })).toHaveAttribute('href', '/api/realms/realm-1/export?format=zip')
    expect(within(whole).getByRole('link', { name: 'JSON' })).toHaveAttribute('href', '/api/realms/realm-1/export?format=json')
  })

  it('moves between the area tabs with the arrow keys, as one tab stop for the map', async () => {
    fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const [field, floor] = await screen.findAllByRole('tab')
    expect(screen.getByRole('tabpanel', { name: 'Field' })).toContainElement(screen.getByRole('group', { name: 'Map' }))
    expect(field).toHaveAttribute('aria-controls', screen.getByRole('tabpanel').id)
    expect([field, floor].map((t) => t.tabIndex)).toEqual([0, -1])

    field.focus()
    await user.keyboard('{ArrowRight}')
    expect(floor).toHaveFocus()
    expect(floor).toHaveAttribute('aria-selected', 'true')
    expect([field, floor].map((t) => t.tabIndex)).toEqual([-1, 0])
    expect(screen.getByRole('tabpanel', { name: 'Floor 1' })).toBeInTheDocument()
    await user.keyboard('{ArrowRight}') // round to the first
    expect(field).toHaveFocus()
    await user.keyboard('{End}')
    expect(floor).toHaveFocus()
  })

  it('has no tabs or zip for a realm with one area', async () => {
    fakeApi({ ...routes(), 'GET /api/realms/:id': { ...realm, summary: { ...summary, areas: [summary.areas[0]] }, document: { ...realm.document, areas: [realm.document.areas[0]] } } })
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const menu = await openExport(user)
    expect(within(menu).queryByRole('link', { name: /All maps/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Map' })).toBeInTheDocument()
  })

  it('keeps the focus in the Export menu until Escape gives it back to the button', async () => {
    fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const menu = await openExport(user)
    const button = screen.getByRole('button', { name: 'Export' })
    expect(within(menu).getByRole('link', { name: 'Download SVG' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(within(menu).getByRole('link', { name: 'JSON' })).toHaveFocus()
    await user.tab()
    expect(within(menu).getByRole('link', { name: 'Download SVG' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(menu).not.toBeInTheDocument()
    expect(button).toHaveFocus()

    await openExport(user)
    await user.click(screen.getByRole('heading', { level: 1 }))
    expect(screen.queryByRole('dialog', { name: 'Export' })).not.toBeInTheDocument()
  })

  it('shows the image prompt in a window that copies and downloads it', async () => {
    const api = fakeApi({
      ...routes(),
      'GET /api/realms/:id/export': (call: ApiCall) =>
        call.query.get('format') === 'prompt'
          ? new Response(`Top-down battle map of ${call.query.get('area')}.`, { headers: { 'content-type': 'text/plain' } })
          : svgFor(call),
    })
    const user = userEvent.setup() // installs its own clipboard stub, so ours goes on afterwards
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderApp('/realms/realm-1')

    await user.click(within(await openExport(user)).getByRole('button', { name: 'Image prompt' }))

    const dialog = await screen.findByRole('dialog', { name: 'Image prompt' })
    expect(await within(dialog).findByText('Top-down battle map of field.')).toBeInTheDocument()
    expect(api.callsTo('GET', '/api/realms/realm-1/export').some((c) => c.query.get('format') === 'prompt')).toBe(true)
    expect(within(dialog).getByRole('link', { name: 'Download prompt' })).toHaveAttribute(
      'href',
      '/api/realms/realm-1/export?format=prompt&area=field',
    )

    await user.click(within(dialog).getByRole('button', { name: 'Copy to clipboard' }))
    expect(writeText).toHaveBeenCalledWith('Top-down battle map of field.')
    expect(within(dialog).getByRole('status')).toHaveTextContent('Copied to the clipboard.')

    expect(screen.queryByRole('dialog', { name: 'Export' })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Image prompt' })).not.toBeInTheDocument()
  })

  it('says so when the prompt cannot be copied', async () => {
    fakeApi({
      ...routes(),
      'GET /api/realms/:id/export': (call: ApiCall) =>
        call.query.get('format') === 'prompt' ? new Response('A prompt.') : svgFor(call),
    })
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      configurable: true,
    })
    renderApp('/realms/realm-1')

    await user.click(within(await openExport(user)).getByRole('button', { name: 'Image prompt' }))
    const dialog = await screen.findByRole('dialog', { name: 'Image prompt' })
    await within(dialog).findByText('A prompt.')
    await user.click(within(dialog).getByRole('button', { name: 'Copy to clipboard' }))

    expect(within(dialog).getByRole('status')).toHaveTextContent("Couldn't copy")
  })

  it('opens an objective in place, with the map beside it following along', async () => {
    const api = fakeApi({ ...routes(), 'GET /api/realms/:id/completions': { ...noCompletions, objectiveCounts: { 'realm/clear-the-realm': 2 } } })
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const panel = await openPanel(user, 'Objectives')
    expect(await within(panel).findByRole('button', { name: /Clear the realm.* The whole realm Completed ×2$/ })).toBeInTheDocument()
    const post = within(panel).getByRole('button', { name: /^E2 Take the post.* Guard post, Floor 1 · B2:C3 No completions yet$/ })
    await user.click(post)

    expect(post).toHaveAttribute('aria-expanded', 'true')
    expect(post).toHaveFocus()
    expect(within(panel).getByRole('form', { name: 'Complete Take the post' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Floor 1' })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(api.callsTo('GET', '/api/realms/realm-1/export').at(-1)!.query.get('area')).toBe('floor-1'))
    const svg = screen.getByTestId('realm-svg')
    await waitFor(() => expect(svg.querySelector('[data-event-id="E2"]')).toHaveClass('rw-highlight'))

    // One about the whole realm shows the area's whole map, with nothing highlighted.
    await user.click(within(panel).getByRole('button', { name: /^Clear the realm/ }))
    expect(within(panel).queryByRole('form', { name: 'Complete Take the post' })).not.toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Show the whole map' })).toBeInTheDocument()
    expect(svg.querySelector('.rw-highlight')).toBeNull()
    expect(screen.getByText('Showing the whole map, Floor 1.')).toHaveAttribute('role', 'status')
  })

  it('shows and hides the objectives’ help', async () => {
    fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const panel = await openPanel(user, 'Objectives')
    const help = within(panel).getByRole('button', { name: 'Help: Objectives' })
    const text = within(panel).getByText(/^Any of these can be completed, by any party, as often as the realm is run\./)
    expect(help).toHaveAttribute('title', text.textContent)
    expect(help).toHaveAttribute('aria-controls', text.id)
    expect(text).not.toBeVisible()

    await user.click(help)
    expect(help).toHaveAttribute('aria-expanded', 'true')
    expect(help).not.toHaveAttribute('title')
    expect(text).toBeVisible()

    await user.click(help)
    expect(help).toHaveAttribute('aria-expanded', 'false')
    expect(text).not.toBeVisible()
  })

  it('tags the events that carry an objective in the Key, matching the area as well as the event', async () => {
    // The fixture's "Take the post" is on Floor 1's E2. A decoy with the field's event id (E1) but Floor 1's area
    // checks that an objective only tags the event in its own area.
    const decoy = { id: 'O3', key: 'floor-1/E1/decoy', templateId: 't', title: 'Somewhere else', description: '', scope: 'event' as const, areaId: 'floor-1', eventId: 'E1' }
    const withObjectives = { ...realm, document: { ...realm.document, objectives: [...(realm.document.objectives ?? []), decoy] } } as Realm
    fakeApi({ ...routes(), 'GET /api/realms/:id': withObjectives })
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    // The field (the first area): its E1 carries no objective, and the decoy doesn't count here.
    const key = await openPanel(user, 'Key')
    expect(within(within(key).getByRole('list', { name: 'Field' })).getByRole('button', { name: /^E1 / })).not.toHaveTextContent('Objective')

    // Floor 1: E2 carries "Take the post", named in the tag's tooltip.
    await user.click(screen.getByRole('tab', { name: 'Floor 1' }))
    const e2 = within(within(key).getByRole('list', { name: 'Floor 1' })).getByRole('button', { name: /^E2 / })
    expect(within(e2).getByText('Objective')).toHaveAttribute('title', 'Objective: Take the post')
  })

  it('lets a GM pin a candidate objective and unpin it', async () => {
    const pinned = { ...summary, pinnedObjective: candidates[2] }
    const api = fakeApi({
      ...routes(),
      'GET /api/realms/:id/objectives/candidates': candidates,
      'PUT /api/realms/:id/pinned-objective': pinned,
      'DELETE /api/realms/:id/pinned-objective': summary,
    })
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const objectives = await openPanel(user, 'Objectives')
    await user.click(within(objectives).getByRole('button', { name: 'Pin an objective (GM)…' }))
    const chooser = await within(objectives).findByRole('form', { name: 'Pin an objective' })
    await user.selectOptions(within(chooser).getByLabelText('Objective to pin'), 'field/E1/slay-the-beast')
    await user.click(within(chooser).getByRole('button', { name: 'Pin' }))

    expect(api.callsTo('PUT', '/api/realms/realm-1/pinned-objective')[0].body).toEqual({ key: 'field/E1/slay-the-beast' })
    // The pin comes first, tagged, here and in the Key.
    expect(await within(objectives).findByText('GM pin')).toBeInTheDocument()
    const first = (panel: HTMLElement) => within(within(panel).getByRole('list', { name: 'Objectives' })).getAllByRole('button')[0]
    expect(first(objectives)).toHaveAccessibleName(/^E1 Slay or drive off the beast GM pin/)
    const key = await openPanel(user, 'Key')
    expect(first(key)).toHaveAccessibleName(/^E1 Slay or drive off the beast GM pin/)
    // It tags its event too, like a rolled one.
    const e1 = within(within(key).getByRole('list', { name: 'Field' })).getByRole('button', { name: /^E1 / })
    expect(within(e1).getByText('Objective')).toHaveAttribute('title', 'Objective: Slay or drive off the beast')

    await user.click(within(await openPanel(user, 'Objectives')).getByRole('button', { name: 'Unpin' }))
    await waitFor(() => expect(screen.queryByText('GM pin')).not.toBeInTheDocument())
    expect(api.callsTo('DELETE', '/api/realms/realm-1/pinned-objective')).toHaveLength(1)
  })

  it('notes that a mirror’s objectives may differ and explains realms without objectives', async () => {
    fakeApi({ ...routes(), 'GET /api/realms/:id': { ...realm, summary: mirror, document: { ...realm.document, objectives: [] } } })
    const user = userEvent.setup()
    renderApp('/realms/realm-2')

    const objectives = await openPanel(user, 'Objectives')
    expect(within(objectives).getByText(/This is a mirror/)).toBeInTheDocument()
    expect(within(objectives).getByText(/woven before objectives existed/)).toBeInTheDocument()
  })

  it('lets the GM complete an objective for a party, again and again, and shows who completed it', async () => {
    const objective = realm.document.objectives![1]
    const friend = { id: 'p2', name: 'Friend', completions: 0, holdsMap: false, isWeaver: false }
    const history = {
      completions: [
        {
          id: 'c1',
          realmId: summary.id,
          objective,
          completedAt: '2026-11-15T12:00:00Z',
          players: [
            { id: player.id, name: player.name, mapGiven: false },
            { id: friend.id, name: 'Friend', mapGiven: true },
          ],
          isFirst: true,
        },
      ],
      players: [
        { id: player.id, name: player.name, completions: 1, firstCompletedAt: '2026-11-15T12:00:00Z', inFirstCompletion: true },
        { id: friend.id, name: 'Friend', completions: 1, firstCompletedAt: '2026-11-15T12:00:00Z', inFirstCompletion: true },
      ],
      playerCount: 2,
      page: 1,
      pageSize: 10,
      totalCount: 1,
      objectiveCounts: { [objective.key]: 1 },
    }
    let completed = false
    const api = fakeApi({
      ...routes(),
      'GET /api/realms/:id/roster': rosterOf([friend, weaverRow]),
      'GET /api/realms/:id/completions': () => (completed ? history : noCompletions),
      'POST /api/realms/:id/completion': () => {
        completed = true
        return {
          completionId: 'c1',
          realmId: summary.id,
          objective,
          completedAt: '2026-11-15T12:00:00Z',
          isFirst: true,
          mapId: 'map-1',
          playerIds: [player.id, friend.id],
          mapGivenTo: [friend.id],
          skipped: [],
        }
      },
    })
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    // Objectives are rows named with their event, so two with the same title can be told apart.
    const card = await openObjective(user, /^Clear the realm/)
    const objectives = screen.getByRole('complementary', { name: 'Objectives (2)' })
    expect(await within(objectives).findByText('No one has completed an objective here yet.')).not.toBeVisible() // Player completion starts folded
    // The weaver is ticked by default; the table shows who has completed it and who holds the map.
    const table = within(card).getByRole('table', { name: 'Players' })
    expect(await within(table).findByRole('checkbox', { name: /Wanderer/ })).toBeChecked()
    expect(within(table).getAllByRole('img', { name: 'Not yet' })).toHaveLength(2)
    expect(within(table).getAllByRole('img', { name: 'No map' })).toHaveLength(2)
    await user.type(within(card).getByRole('searchbox', { name: 'Search players' }), 'Fri')
    await waitFor(() => expect(api.callsTo('GET', '/api/realms/realm-1/roster').some((c) => c.query.get('search') === 'Fri')).toBe(true))
    // The weaver is off this page but still selected, so they stay in view at the top.
    await user.click(await within(table).findByRole('checkbox', { name: 'Friend' }))
    expect(within(table).getByRole('checkbox', { name: /Wanderer/ })).toBeChecked()
    expect(within(card).getByText('2 selected, 2 without the map.')).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: 'Complete objective' }))

    expect(api.callsTo('POST', '/api/realms/realm-1/completion')[0].body).toEqual({
      objectiveKey: 'realm/clear-the-realm',
      playerIds: [player.id, friend.id],
      mapRecipientIds: null,
    })
    const status = await within(card).findByRole('status')
    expect(status).toHaveTextContent('Clear the realm completed, and they’re the first to complete this realm.')
    expect(status).toHaveTextContent('Map handed to Friend.')

    // The form stays: another party can complete the realm later. Who completed it is in its own fold.
    expect(within(card).getByRole('button', { name: 'Complete objective' })).toBeInTheDocument()
    await user.click(await within(objectives).findByText(/Player completion/))
    expect(within(objectives).getByText('(2 players, 1 completion)')).toBeInTheDocument()
    const completers = within(objectives).getByRole('list', { name: 'Players who completed an objective' })
    expect(within(completers).getAllByText('First to complete')).toHaveLength(2)
    expect(within(objectives).getByRole('list', { name: 'Completion history' })).toHaveTextContent('Friend (got the map)')
  })

  it('can complete without handing out the map', async () => {
    const api = fakeApi({
      ...routes(),
      'POST /api/realms/:id/completion': {
        completionId: 'c1',
        realmId: summary.id,
        objective: realm.document.objectives![0],
        completedAt: '2026-11-15T12:00:00Z',
        isFirst: false,
        mapId: 'map-1',
        playerIds: [player.id],
        mapGivenTo: [],
        skipped: [],
      },
    })
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const card = await openObjective(user, /Take the post/)
    await within(card).findByRole('checkbox', { name: /Wanderer/ })
    await user.click(within(card).getByRole('switch', { name: 'When completing, hand the map to selected players who don’t have it yet' }))
    await user.click(within(card).getByRole('button', { name: 'Complete objective' }))

    expect(api.callsTo('POST', '/api/realms/realm-1/completion')[0].body).toMatchObject({ playerIds: [player.id], mapRecipientIds: [] })
    expect(await within(card).findByRole('status')).toHaveTextContent('No one new received the map.')
  })

  it('assigns the map to selected players who don’t hold it, without recording a completion', async () => {
    const holder = { id: 'p3', name: 'Holder', completions: 1, holdsMap: true, isWeaver: false }
    const finisher = { id: 'p4', name: 'Finisher', completions: 2, holdsMap: false, isWeaver: false }
    const api = fakeApi({
      ...routes(),
      'GET /api/realms/:id/roster': (call: ApiCall) =>
        rosterOf(call.query.get('all') === 'true' ? [finisher, holder, weaverRow] : [finisher, weaverRow])(call),
      'POST /api/components/:id/assign': {},
    })
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const card = await openObjective(user, /Take the post/)
    const table = within(card).getByRole('table', { name: 'Players' })
    expect(await within(table).findByRole('checkbox', { name: 'Finisher' })).toBeInTheDocument()
    expect(within(table).getByText('2×')).toBeInTheDocument()
    // Players who completed it and hold the map are hidden until asked for.
    expect(within(table).queryByText('Holder')).not.toBeInTheDocument()
    await user.click(within(card).getByRole('switch', { name: 'Include players who completed it and hold the map' }))
    expect(await within(table).findByRole('img', { name: 'Has map' })).toBeInTheDocument()

    await user.click(within(table).getByRole('checkbox', { name: 'Select everyone on this page' }))
    expect(within(card).getByText('3 selected, 2 without the map.')).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: 'Assign map (2)' }))

    await waitFor(() => expect(api.callsTo('POST', '/api/components/map-1/assign').map((c) => c.body)).toEqual([
      { playerId: player.id, quantity: 1 },
      { playerId: finisher.id, quantity: 1 },
    ]))
    expect(await within(card).findByRole('status')).toHaveTextContent('Map assigned to Wanderer, Finisher. No completion was recorded.')
    expect(api.callsTo('POST', '/api/realms/realm-1/completion')).toHaveLength(0)
  })

  it('swaps Objectives and Key in one panel beside the map, and hides it', async () => {
    fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    // The map starts with the whole page.
    const button = await screen.findByRole('button', { name: 'Objectives (2)' })
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(document.querySelector('.realm')).toHaveClass('realm--with-panel')

    await user.click(screen.getByRole('button', { name: 'Key' }))
    expect(screen.getByRole('complementary')).toHaveAccessibleName('Key')
    expect(button).toHaveAttribute('aria-expanded', 'false')

    await user.click(screen.getByRole('button', { name: 'Hide the panel' }))
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Key' })).toHaveFocus()

    await user.click(button)
    await user.click(button)
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('keeps a completion’s draft while the GM looks elsewhere', async () => {
    const friend = { id: 'p2', name: 'Friend', completions: 0, holdsMap: false, isWeaver: false }
    fakeApi({ ...routes(), 'GET /api/realms/:id/roster': rosterOf([friend, weaverRow]) })
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const card = await openObjective(user, /Take the post/)
    await user.click(await within(card).findByRole('checkbox', { name: 'Friend' }))
    await user.click(within(card).getByRole('switch', { name: /^When completing/ }))
    await openPanel(user, 'Key')
    await openPanel(user, 'Objectives')

    const again = await screen.findByRole('region', { name: 'Completion' })
    expect(await within(again).findByRole('checkbox', { name: 'Friend' })).toBeChecked()
    expect(within(again).getByRole('switch', { name: /^When completing/ })).not.toBeChecked()
  })

  describe('on a phone', () => {
    it('goes from the Key’s sheet to the map, and back to the same row', async () => {
      phone()
      fakeApi(routes())
      const user = userEvent.setup()
      renderApp('/realms/realm-1')

      const sheet = await openPanel(user, 'Key')
      expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
      await user.click(within(sheet).getByRole('button', { name: 'Trap T1 · F6' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      const back = screen.getByRole('button', { name: 'Back to Key T1 Trap' })
      expect(back).toHaveFocus()
      expect(screen.getByText('Showing T1 Trap, Field, on the map.')).toHaveAttribute('role', 'status')

      await user.click(back)
      expect(within(await screen.findByRole('dialog', { name: 'Key' })).getByRole('button', { name: 'Trap T1 · F6' })).toHaveFocus()
      expect(screen.queryByRole('button', { name: /^Back to/ })).not.toBeInTheDocument()
    })

    it('keeps the whole completion draft through Show on map and back', async () => {
      phone()
      const friend = { id: 'p2', name: 'Friend', completions: 0, holdsMap: false, isWeaver: false }
      const unique = component('map', 'Forest field + dungeon', { ...mapDetails.map, map: { ...mapDetails.map.map!, flags: { mapRequired: false, componentsMustMatch: false, unique: true } } })
      const api = fakeApi({
        ...routes(),
        'GET /api/realms/:id/roster': rosterOf([friend, weaverRow]),
        'GET /api/maps/:id/details': { ...mapDetails, map: unique },
        'POST /api/realms/:id/completion': () => new Response(null, { status: 500 }),
      })
      const user = userEvent.setup()
      renderApp('/realms/realm-1')

      // Opening an objective stays in the sheet: the map is behind it.
      const card = await openObjective(user, /Take the post/)
      expect(screen.getByRole('tab', { name: 'Field', hidden: true })).toHaveAttribute('aria-selected', 'true')
      await user.click(await within(card).findByRole('checkbox', { name: 'Friend' }))
      await user.selectOptions(await within(card).findByRole('combobox', { name: /Who keeps it/ }), 'Friend')
      await user.click(screen.getByRole('button', { name: 'Show on map' }))

      expect(screen.getByRole('tab', { name: 'Floor 1' })).toHaveAttribute('aria-selected', 'true')
      await user.click(screen.getByRole('button', { name: 'Back to Objectives E2 Guard post' }))

      const sheet = await screen.findByRole('dialog', { name: 'Objectives (2)' })
      expect(within(sheet).getByRole('button', { name: /^E2 Take the post/ })).toHaveFocus()
      const again = within(sheet).getByRole('region', { name: 'Completion' })
      expect(within(again).getByRole('checkbox', { name: 'Friend' })).toBeChecked()
      expect(within(again).getByRole('checkbox', { name: /Wanderer/ })).toBeChecked()
      expect(within(again).getByRole('combobox', { name: /Who keeps it/ })).toHaveDisplayValue('Friend')
      await user.click(within(again).getByRole('button', { name: 'Complete objective' }))
      expect(api.callsTo('POST', '/api/realms/realm-1/completion')[0].body).toEqual({
        objectiveKey: 'floor-1/E2/take-the-post',
        playerIds: [player.id, 'p2'],
        mapRecipientIds: ['p2'],
      })
    })
  })

  describe('completion history', () => {
    const objective = { id: 'O1', key: 'k', templateId: 't', title: 'Clear the den', description: '', scope: 'event' as const }
    const entry = (n: number, realmId = summary.id) => ({
      id: `c${n}`,
      realmId,
      objective,
      completedAt: new Date(Date.UTC(2026, 10, 1, 12, n)).toISOString(),
      players: [{ id: player.id, name: player.name, mapGiven: false, attunedNeedle: { id: 'n1', name: 'Scout Needle', abilities: ['Keen Eye'], boon: 'trapSense' } }],
      isFirst: n === 1,
    })
    const all = Array.from({ length: 12 }, (_, i) => entry(12 - i, i === 0 ? 'realm-2' : summary.id))
    const completions = (call: ApiCall) => {
      const page = Number(call.query.get('page') ?? 1)
      const pageSize = Number(call.query.get('pageSize') ?? 10)
      return {
        completions: all.slice((page - 1) * pageSize, page * pageSize),
        players: [{ id: player.id, name: player.name, completions: 12, firstCompletedAt: all[11].completedAt, inFirstCompletion: true }],
        playerCount: 1,
        page,
        pageSize,
        totalCount: all.length,
        objectiveCounts: { k: all.length },
      }
    }

    it('counts the completers the API leaves out of the list', async () => {
      fakeApi({ ...routes(), 'GET /api/realms/:id/completions': (call: ApiCall) => ({ ...completions(call), playerCount: 63 }) })
      const user = userEvent.setup()
      renderApp('/realms/realm-1')

      await user.click(within(await openPanel(user, 'Objectives')).getByText('Player completion', { exact: false }))
      const players = await screen.findByRole('list', { name: 'Players who completed an objective' })
      expect(within(players).getByText('and 62 more')).toBeInTheDocument()
      expect(screen.getByText(/63 players, 12 completions/)).toBeInTheDocument()
    })

    it('shows ten at a time, newest first, with Show more for the older ones', async () => {
      const api = fakeApi({ ...routes(), 'GET /api/realms/:id/completions': completions })
      const user = userEvent.setup()
      renderApp('/realms/realm-1')

      await user.click(within(await openPanel(user, 'Objectives')).getByText('Player completion', { exact: false }))
      const history = await screen.findByRole('list', { name: 'Completion history' })
      expect(within(history).getAllByRole('listitem').filter((li) => li.parentElement === history)).toHaveLength(10)

      await user.click(screen.getByRole('button', { name: 'Show more (2 older)' }))

      await waitFor(() => expect(within(history).getAllByRole('listitem').filter((li) => li.parentElement === history)).toHaveLength(12))
      expect(api.callsTo('GET', '/api/realms/realm-1/completions').at(-1)?.query.get('page')).toBe('2')
      expect(screen.queryByRole('button', { name: /Show more/ })).not.toBeInTheDocument()
    })

    it('links an entry from another run of the map, and names each player’s attuned needle', async () => {
      fakeApi({ ...routes(), 'GET /api/realms/:id/completions': completions })
      const user = userEvent.setup()
      renderApp('/realms/realm-1')

      await user.click(within(await openPanel(user, 'Objectives')).getByText('Player completion', { exact: false }))
      const history = await screen.findByRole('list', { name: 'Completion history' })
      expect(within(history).getByRole('link', { name: 'On a mirror ↗' })).toHaveAttribute('href', '/realms/realm-2')
      const needle = within(history).getAllByText(/Scout Needle/)[0]
      expect(needle).toHaveAttribute('title', 'Attuned needle: Scout Needle (Keen Eye, Trap sense)')
    })
  })

  it('opens the map details for the GM', async () => {
    fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    await user.click(await screen.findByRole('button', { name: 'Map details' }))
    const dialog = await screen.findByRole('dialog', { name: 'Forest field + dungeon details' })
    const mobs = await within(dialog).findByRole('list', { name: 'Mobs' })
    const wolf = within(mobs).getByText('Wolf').closest('details')!
    expect(wolf.querySelector('summary')).toHaveTextContent('4× Wolf')
    expect(wolf).not.toHaveAttribute('open')
    expect(within(dialog).getByRole('region', { name: 'This realm' })).toHaveTextContent(`${summary.width} × ${summary.height}`)
    expect(within(dialog).getByRole('region', { name: 'This realm' })).toHaveTextContent(summary.generatorVersion)
    expect(within(dialog).getByText('Map required')).toHaveAttribute('data-tip', expect.stringMatching(/only players holding this map/))

    // Each part folds on its own. The long lists start closed, with a count in the title.
    const part = (name: string) => within(dialog).getByRole('heading', { name }).closest('details')!
    expect(part('Mobs (4)')).toHaveAttribute('open')
    for (const name of ['Potential loot (3)', 'Resource nodes (0)', 'Settlements (2)']) {
      expect(part(name)).not.toHaveAttribute('open')
      await user.click(within(dialog).getByRole('heading', { name }))
      expect(part(name)).toHaveAttribute('open')
    }

    // The same find in the same area is one row with every tile it's on.
    const loot = within(dialog).getByRole('list', { name: 'Potential loot' })
    expect(within(loot).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Chest ×2 Field: C4, D9', 'Chest Floor 1: A2'])

    // Each settlement with its population and wealth; nothing about how settlements were set up.
    const settlements = within(dialog).getByRole('list', { name: 'Settlements' })
    expect(within(dialog).getByRole('heading', { name: 'Settlements (2)' })).toBeInTheDocument()
    expect(within(settlements).getByText('Bustling · Prosperous')).toBeInTheDocument()
    expect(within(settlements).getByText('Sparse · Poor')).toBeInTheDocument()
    expect(within(dialog).queryByText(/Random population|structures/)).not.toBeInTheDocument()

    // This is the original realm, so there's no link back to itself.
    expect(within(dialog).queryByRole('link', { name: /Open the/ })).not.toBeInTheDocument()

    // The × closes it, like the Close button.
    await user.click(within(dialog).getByRole('button', { name: 'Close dialog' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows a mob’s placement on the map, and goes back to its row in Map details', async () => {
    fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    const opener = await screen.findByRole('button', { name: 'Map details' })
    await user.click(opener)
    const row = { name: 'Show E2 Guard post, Floor 1, on the map' }
    await user.click(within(await screen.findByRole('list', { name: 'Mobs' })).getByText('Wolf'))
    expect(within(screen.getByRole('list', { name: 'Mobs' })).getByRole('heading', { name: 'Floor 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', row)).toHaveAccessibleDescription('1× D4')
    await user.click(screen.getByRole('button', row))

    // The details close, the map changes area and highlights the event, and the change is announced.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Floor 1' })).toHaveAttribute('aria-selected', 'true')
    const back = await screen.findByRole('button', { name: 'Back to Map details E2 Guard post' })
    expect(back).toHaveFocus()
    expect(screen.getByTestId('realm-svg').querySelector('[data-event-id="E2"]')).toHaveClass('rw-highlight')
    expect(screen.getByText('Showing E2 Guard post, Floor 1, on the map.')).toHaveAttribute('role', 'status')

    // Back reopens the details with the mob open and the focus on the row. The opener, which gets the focus when they
    // close, is allowed to scroll into view.
    const focusOpener = vi.spyOn(opener, 'focus')
    await user.click(back)
    expect(focusOpener).toHaveBeenCalledWith()
    expect(await screen.findByRole('button', row)).toHaveFocus()
    expect(screen.getByRole('button', row).closest('details')).toHaveAttribute('open')
    expect(screen.queryByRole('button', { name: /^Back to Map details/ })).not.toBeInTheDocument()
  })

  it('drops the way back once the GM moves on', async () => {
    fakeApi(routes())
    const user = userEvent.setup()
    renderApp('/realms/realm-1')

    await user.click(await screen.findByRole('button', { name: 'Map details' }))
    await user.click(within(await screen.findByRole('list', { name: 'Mobs' })).getByText('Wolf'))
    await user.click(screen.getByRole('button', { name: 'Show E1 Wolf den, Field, on the map' }))
    expect(await screen.findByRole('button', { name: /^Back to Map details/ })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Floor 1' }))
    expect(screen.queryByRole('button', { name: /^Back to Map details/ })).not.toBeInTheDocument()
  })

  it('describes a mirror by its own contents, and links to the realm it mirrors', async () => {
    const own = {
      ...realm,
      summary: { ...mirror, threat: 7 },
      document: { ...realm.document, request: { ...realm.document.request, element: 'fire' as const }, objectives: [{ ...realm.document.objectives![1], title: 'Rout the bandits' }] },
      digest: {
        mobs: [{ archetypeId: 'bandit', name: 'Bandit', count: 2, placements: [{ areaId: 'floor-1', areaKind: 'dungeonFloor' as const, floorNumber: 1, eventId: 'E2', eventName: 'Bandit camp', location: 'D4', count: 2 }] }],
        loot: [],
        resourceNodes: [],
        settlements: [],
      },
    }
    fakeApi({ ...routes(), 'GET /api/realms/:id': own })
    const user = userEvent.setup()
    renderApp(`/realms/${mirror.id}`)

    await user.click(await screen.findByRole('button', { name: 'Map details' }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByRole('link', { name: 'Open the realm this mirrors' })).toHaveAttribute('href', '/realms/realm-1')
    expect(within(dialog).getByText("Beginner's Needle · Wheatgold Thread · Beastward Wax")).toBeInTheDocument()
    expect(within(dialog).getByText('Threat').nextElementSibling).toHaveTextContent('7')
    expect(within(within(dialog).getByRole('list', { name: 'Objectives' })).getByText('Rout the bandits')).toBeInTheDocument()

    // The biome shapes the shared layout, so it's the original's; the element is the mirror's own.
    const facts = within(dialog).getByRole('region', { name: 'This realm' })
    expect(within(facts).getByText('Biome').nextElementSibling).toHaveTextContent('Forest (kept from the original)')
    expect(within(facts).getByText('Element').nextElementSibling).toHaveTextContent('Fire')

    // Its own mobs, not the original's wolves, and they can be shown on its map.
    const mobs = within(dialog).getByRole('list', { name: 'Mobs' })
    expect(within(mobs).queryByText('Wolf')).not.toBeInTheDocument()
    await user.click(within(mobs).getByText('Bandit'))
    await user.click(within(mobs).getByRole('button', { name: 'Show E2 Bandit camp, Floor 1, on the map' }))
    expect(await screen.findByRole('button', { name: 'Back to Map details E2 Bandit camp' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'Floor 1' })).toHaveAttribute('aria-selected', 'true')
  })
})
