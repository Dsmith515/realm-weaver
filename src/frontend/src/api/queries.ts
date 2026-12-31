import { keepPreviousData, type QueryClient, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, errorMessage, fetchApiInfo, unwrap } from './client'
import type { Biome, CompleteRunInput, ComponentInput, Player, QuickWeaveRequest, Realm, RealmKind, RitualPreviewRequest, RitualSelection, Settings } from './types'

/** Query keys in one place, so mutations invalidate exactly what they change. */
export const keys = {
  demo: ['demo'] as const,
  players: ['players'] as const,
  player: (id: string) => ['player', id] as const,
  inventory: (playerId: string) => ['inventory', playerId] as const,
  components: (filters: ComponentFilters) => ['components', filters] as const,
  allComponents: ['components'] as const,
  settings: ['settings'] as const,
  realms: (filter: RealmFilter) => ['realms', filter] as const,
  realmGroups: (filter: RealmFilter) => ['realms', 'groups', filter] as const,
  allRealms: ['realms'] as const,
  realm: (id: string) => ['realm', id] as const,
  briefing: (realmId: string, playerId: string | undefined) => ['briefing', realmId, playerId ?? ''] as const,
  allBriefings: ['briefing'] as const,
  completions: (realmId: string) => ['completions', realmId] as const,
  roster: (realmId: string, filter: RosterFilter) => ['roster', realmId, filter] as const,
  allRosters: ['roster'] as const,
  preview: (request: RitualPreviewRequest) => ['ritual-preview', request] as const,
  allPreviews: ['ritual-preview'] as const,
}

export interface ComponentFilters {
  type?: string
  rarity?: string
  biome?: string
  search?: string
  assignable?: boolean
  includeArchived?: boolean
  page?: number
  pageSize?: number
  sort?: ComponentSort
  desc?: boolean
}

export type ComponentSort = 'name' | 'type' | 'rarity' | 'rank' | 'assignable' | 'created'

/**
 * Which realms to list. The GM's tabs are all, quick (Quick Weaves) and ritual (player-made). A player's are ritual
 * with their playerId (woven), assigned (maps they hold) and completed. The other fields narrow any of them.
 */
export type RealmScope = 'all' | 'quick' | 'ritual' | 'assigned' | 'completed'

/** A map rule flag to filter realms by: only realms whose map has it on now. */
export type RealmRule = 'mapRequired' | 'noMirrors' | 'unique'

export interface RealmFilter {
  scope?: RealmScope
  playerId?: string
  /** Any part of the map or component names, or the whole seed. */
  q?: string
  kind?: RealmKind
  biome?: Biome
  /** Only realms woven from this map. */
  mapId?: string
  mirror?: boolean
  rule?: RealmRule
  page?: number
  pageSize?: number
}

/**
 * Whether this is the public demo, and if so the visitor's player and the next reset. The first request starts the
 * visitor's session (a cookie) and creates their player. Any failure, a 404 from an older API included, leaves `data`
 * undefined, so callers check `data?.enabled` and treat everything else as "not a demo". It's refetched when the
 * window regains focus, so a visitor who comes back after the nightly reset gets a new player.
 */
export function useDemoStatus() {
  return useQuery({
    queryKey: keys.demo,
    queryFn: () => unwrap(api.GET('/api/demo')),
    staleTime: 5 * 60_000,
    retry: false,
  })
}

/** One player, by id. */
export function usePlayer(id: string | undefined) {
  return useQuery({
    queryKey: keys.player(id ?? ''),
    queryFn: () => unwrap(api.GET('/api/players/{id}', { params: { path: { id: id! } } })),
    enabled: !!id,
  })
}

/** Players by name; with a search, only those whose name contains it (the API does the matching, so this scales). */
export function usePlayers(search = '') {
  const text = search.trim()
  return useQuery({
    queryKey: [...keys.players, text],
    queryFn: () => unwrap(api.GET('/api/players', { params: { query: text ? { search: text } : {} } })),
    placeholderData: keepPreviousData,
  })
}

export function useCreatePlayer() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => unwrap(api.POST('/api/players', { body: { name } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.players }),
  })
}

/** Attunes one of the player's needles, or clears the attunement with null. */
export function useAttune(playerId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (needleId: string | null) =>
      needleId === null
        ? unwrap(api.DELETE('/api/players/{id}/attunement', { params: { path: { id: playerId } } }))
        : unwrap(api.PUT('/api/players/{id}/attunement', { params: { path: { id: playerId } }, body: { needleId } })),
    onSuccess: (player) => replacePlayer(queryClient, player),
  })
}

/** Puts the player the API returned into the cache, so the page updates without waiting for a refetch. */
function replacePlayer(queryClient: QueryClient, player: Player) {
  queryClient.setQueryData(keys.player(player.id), player)
  queryClient.setQueriesData<Player[]>({ queryKey: keys.players }, (old) => old?.map((p) => (p.id === player.id ? player : p)))
  void queryClient.invalidateQueries({ queryKey: keys.players })
}

export function useInventory(playerId: string | undefined) {
  return useQuery({
    queryKey: keys.inventory(playerId ?? ''),
    queryFn: () => unwrap(api.GET('/api/players/{id}/inventory', { params: { path: { id: playerId! } } })),
    enabled: !!playerId,
  })
}

export function useSelfAdd(playerId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { componentId: string; quantity: number }) =>
      unwrap(api.POST('/api/players/{id}/inventory', { params: { path: { id: playerId } }, body: input })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.inventory(playerId) }),
  })
}

/** Replaces the player's notes on an item they own. */
export function useSaveNotes(playerId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ componentId, notes }: { componentId: string; notes: string }) =>
      unwrap(api.PUT('/api/players/{id}/inventory/{componentId}/notes', { params: { path: { id: playerId, componentId } }, body: { notes } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.inventory(playerId) }),
  })
}

/**
 * Throws away some of a consumable the player holds. Afterwards (or after a 409, when another discard or a ritual
 * changed the stack first) the inventory is reloaded, so the modal shows how many are really left.
 */
export function useDiscard(playerId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ componentId, quantity }: { componentId: string; quantity: number }) =>
      unwrap(api.POST('/api/players/{id}/inventory/{componentId}/discard', { params: { path: { id: playerId, componentId } }, body: { quantity } })),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.inventory(playerId) }),
  })
}

/** A map with its components and a digest of its original realm, composed by the API from several modules. */
export function useMapDetails(mapId: string | undefined) {
  return useQuery({
    queryKey: ['map-details', mapId],
    queryFn: () => unwrap(api.GET('/api/maps/{id}/details', { params: { path: { id: mapId! } } })),
    enabled: !!mapId,
  })
}

export function useComponents(filters: ComponentFilters) {
  return useQuery({
    queryKey: keys.components(filters),
    queryFn: () => unwrap(api.GET('/api/components', { params: { query: clean(filters) } })),
    placeholderData: keepPreviousData,
  })
}

/** The API's info, including the generator's limits. Shares its cache with the header's API status. */
export function useApiInfo() {
  return useQuery({ queryKey: ['api-info'], queryFn: fetchApiInfo, retry: false, staleTime: Infinity })
}

/**
 * The sizes and event counts a realm may ask for: the generator's limits, lowered to the demo's caps in the public
 * demo (the API refuses anything past them there). Undefined until `/api/info` answers.
 */
export function useGeneratorLimits() {
  const generator = useApiInfo().data?.generator
  const demo = useDemoStatus().data
  if (!generator || !demo?.enabled) return generator
  return {
    ...generator,
    maxSize: Math.min(generator.maxSize, demo.maxRealmSize ?? generator.maxSize),
    maxEvents: Math.min(generator.maxEvents, demo.maxEventCount ?? generator.maxEvents),
  }
}

/** Every mob type tag the catalog's coatings use, sorted: lowercase ids, for the Monster type limit. */
export function useMobTypes() {
  return useQuery({ queryKey: ['mob-types'], queryFn: () => unwrap(api.GET('/api/components/mob-types')), staleTime: 60_000 })
}

/** The words a Needle, Thread or Coating name may end with. They never change while the app runs. */
export function useNameSuffixes() {
  return useQuery({ queryKey: ['name-suffixes'], queryFn: () => unwrap(api.GET('/api/components/name-suffixes')), staleTime: Infinity })
}

export function useSaveComponent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ComponentInput }) =>
      id
        ? unwrap(api.PUT('/api/components/{id}', { params: { path: { id } }, body: input }))
        : unwrap(api.POST('/api/components', { body: input })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.allComponents }),
  })
}

export function useArchiveComponent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE('/api/components/{id}', { params: { path: { id } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.allComponents }),
  })
}

export function useAssignComponent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ componentId, playerId, quantity }: { componentId: string; playerId: string; quantity: number }) =>
      unwrap(api.POST('/api/components/{id}/assign', { params: { path: { id: componentId } }, body: { playerId, quantity } })),
    onSuccess: (_, { playerId }) => {
      void queryClient.invalidateQueries({ queryKey: keys.inventory(playerId) })
      void queryClient.invalidateQueries({ queryKey: keys.allBriefings }) // a map changes what its holder is briefed on
    },
  })
}

export function useSettings() {
  return useQuery({ queryKey: keys.settings, queryFn: () => unwrap(api.GET('/api/settings')) })
}

/** Changes some settings, keeping the rest as they are (the API replaces the whole settings row). */
export function useUpdateSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (change: Partial<Settings>) => {
      const current = queryClient.getQueryData<Settings>(keys.settings) ?? (await unwrap(api.GET('/api/settings')))
      return unwrap(api.PUT('/api/settings', { body: { ...current, ...change } }))
    },
    onSuccess: (settings) => queryClient.setQueryData(keys.settings, settings),
  })
}

/** How many mirror realms have been woven from each of these maps. Maps with none are left out. */
export function useMirrorCounts(mapIds: string[]) {
  return useQuery({
    queryKey: ['mirror-counts', mapIds] as const,
    queryFn: () => unwrap(api.GET('/api/realms/mirror-counts', { params: { query: { mapId: mapIds } } })),
    enabled: mapIds.length > 0,
    placeholderData: keepPreviousData,
  })
}

export interface PlayerCatalogFilter {
  type?: string
  rarity?: string
  biome?: string
  search?: string
  sort?: ComponentSort
  desc?: boolean
  page: number
  pageSize: number
}

/** The read-only catalog a player can browse, as the GM's setting allows. A 403 means the GM has hidden it. */
export function usePlayerCatalog(playerId: string | undefined, filter: PlayerCatalogFilter) {
  return useQuery({
    queryKey: ['player-catalog', playerId, filter] as const,
    queryFn: () => unwrap(api.GET('/api/players/{playerId}/catalog', { params: { path: { playerId: playerId! }, query: clean(filter) } })),
    enabled: !!playerId,
    placeholderData: keepPreviousData,
  })
}

/** Realms one by one, newest first: for example every mirror of a map. */
export function useRealms(filter: RealmFilter, enabled = true) {
  return useQuery({
    queryKey: keys.realms(filter),
    queryFn: () => unwrap(api.GET('/api/realms', { params: { query: clean(filter) } })),
    enabled,
  })
}

/**
 * A page of realms with their mirrors under them, each map's rule flags, and the maps the named player holds. The page
 * before stays up while the next one loads, but never another player's, or another of a player's tabs: those are lists
 * of what someone else can see.
 */
export function useRealmGroups(filter: RealmFilter, enabled = true) {
  const sameViewer = (shown: RealmFilter) => shown.playerId === filter.playerId && (!filter.playerId || shown.scope === filter.scope)
  return useQuery({
    queryKey: keys.realmGroups(filter),
    queryFn: () => unwrap(api.GET('/api/realms/groups', { params: { query: clean(filter) } })),
    enabled,
    // Kept longer than the default 5 minutes, so Back from a realm read for a while still draws the list at once. The
    // browser can only return to its old place on a page that's already tall enough.
    gcTime: 30 * 60_000,
    placeholderData: (previous, query) => (enabled && query && sameViewer(query.queryKey[2]) ? previous : undefined),
  })
}

/** Resolves a Quick Weave (random picks included) without saving anything. */
export function useQuickWeavePreview() {
  return useMutation({
    mutationFn: (request: QuickWeaveRequest) => unwrap(api.POST('/api/gm/weave/preview', { body: request })),
  })
}

export function useQuickWeave() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: QuickWeaveRequest) => unwrap(api.POST('/api/gm/weave', { body: request })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.allRealms })
      void queryClient.invalidateQueries({ queryKey: keys.allComponents })
    },
  })
}

export function useRealm(id: string) {
  return useQuery({
    queryKey: keys.realm(id),
    queryFn: () => unwrap(api.GET('/api/realms/{id}', { params: { path: { id } } })),
    staleTime: Infinity, // the document never changes; a pin updates the cache below
  })
}

/**
 * The realm as a player sees it: no map, no locations, no GM detail. With a player who holds the realm's map, it adds
 * the kinds of creatures, loot and resource nodes. Refetched on each visit, since a hand-out or a pin changes it.
 */
export function useRealmBriefing(realmId: string, playerId: string | undefined) {
  return useQuery({
    queryKey: keys.briefing(realmId, playerId),
    queryFn: () => unwrap(api.GET('/api/realms/{id}/briefing', { params: { path: { id: realmId }, query: { playerId } } })),
  })
}

/** Every objective a GM can pin on a realm, rolled ones first. */
export function useObjectiveCandidates(realmId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['objective-candidates', realmId],
    queryFn: () => unwrap(api.GET('/api/realms/{id}/objectives/candidates', { params: { path: { id: realmId } } })),
    enabled,
    staleTime: Infinity,
  })
}

export const completionsPageSize = 10

/**
 * The completion history of the realm's map, newest first, a page at a time ("Show more" fetches the next), and the first
 * players who completed something there (the same on every page; `playerCount` counts everyone).
 */
export function useCompletions(realmId: string) {
  return useInfiniteQuery({
    queryKey: keys.completions(realmId),
    queryFn: ({ pageParam }) =>
      unwrap(api.GET('/api/realms/{id}/completions', { params: { path: { id: realmId }, query: { page: pageParam, pageSize: completionsPageSize } } })),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.pageSize < last.totalCount ? last.page + 1 : undefined),
  })
}

export interface RosterFilter {
  search: string
  /** Include players who completed an objective here and already hold the map. */
  all: boolean
  page: number
}

export const rosterPageSize = 10

/** GM: players for the completion table, a page at a time, with their completions here and whether they hold the map. */
export function useRealmRoster(realmId: string, filter: RosterFilter) {
  return useQuery({
    queryKey: keys.roster(realmId, filter),
    queryFn: () =>
      unwrap(
        api.GET('/api/realms/{id}/roster', {
          params: { path: { id: realmId }, query: { search: filter.search || undefined, all: filter.all || undefined, page: filter.page, pageSize: rosterPageSize } },
        }),
      ),
    placeholderData: keepPreviousData,
  })
}

export interface HandOutResult {
  given: string[]
  failed: { playerId: string; message: string }[]
}

/**
 * GM: gives the map to each player without recording a completion. One assign per player, so one refusal (a Unique
 * map someone else holds) doesn't stop the rest.
 */
export function useHandOutMap(mapId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (playerIds: string[]): Promise<HandOutResult> => {
      const result: HandOutResult = { given: [], failed: [] }
      for (const playerId of playerIds) {
        try {
          await unwrap(api.POST('/api/components/{id}/assign', { params: { path: { id: mapId } }, body: { playerId, quantity: 1 } }))
          result.given.push(playerId)
        } catch (error) {
          result.failed.push({ playerId, message: errorMessage(error) })
        }
      }
      return result
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: keys.allRosters })
      void queryClient.invalidateQueries({ queryKey: keys.allBriefings })
      void queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
  })
}

/** GM: records that a party completed an objective and hands the map to those who don't have it. Repeatable. */
export function useCompleteRun(realmId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CompleteRunInput) => unwrap(api.POST('/api/realms/{id}/completion', { params: { path: { id: realmId } }, body })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.realm(realmId) })
      void queryClient.invalidateQueries({ queryKey: ['completions'] })
      void queryClient.invalidateQueries({ queryKey: keys.allRosters })
      void queryClient.invalidateQueries({ queryKey: keys.allRealms })
      void queryClient.invalidateQueries({ queryKey: keys.allBriefings })
      void queryClient.invalidateQueries({ queryKey: ['inventory'] })
      void queryClient.invalidateQueries({ queryKey: keys.allPreviews })
    },
  })
}

/** Pins an objective by key, or clears the pin with null. */
export function usePinObjective(realmId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (key: string | null) =>
      key === null
        ? unwrap(api.DELETE('/api/realms/{id}/pinned-objective', { params: { path: { id: realmId } } }))
        : unwrap(api.PUT('/api/realms/{id}/pinned-objective', { params: { path: { id: realmId } }, body: { key } })),
    onSuccess: (summary) => {
      queryClient.setQueryData<Realm>(keys.realm(realmId), (old) => (old ? { ...old, summary } : old))
      void queryClient.invalidateQueries({ queryKey: keys.allRealms })
      void queryClient.invalidateQueries({ queryKey: keys.allBriefings })
    },
  })
}

/** The rendered SVG for one area. Fetched as text so the page can highlight placements inside it. */
export function useRealmSvg(id: string, area: string | undefined, view: ExportView = {}) {
  return useQuery({
    queryKey: ['realm-svg', id, area, view.structures ?? false, view.player ?? false],
    queryFn: async () => {
      const response = await fetch(exportUrl(id, 'svg', area, view))
      if (!response.ok) throw new Error(`The map couldn't be loaded (${response.status}).`)
      return response.text()
    },
    enabled: !!area,
    staleTime: Infinity,
  })
}

/** The image prompt for one area, as plain text. Fetched only while the prompt window is open. */
export function useRealmPrompt(id: string, area: string | undefined, enabled: boolean, view: ExportView = {}) {
  return useQuery({
    queryKey: ['realm-prompt', id, area, view.structures ?? false],
    queryFn: async () => {
      const response = await fetch(exportUrl(id, 'prompt', area, view))
      if (!response.ok) throw new Error(`The image prompt couldn't be loaded (${response.status}).`)
      return response.text()
    },
    enabled: enabled && !!area,
    staleTime: Infinity,
  })
}

/**
 * How an export presents the realm. Settlement buildings are left out unless `structures` is on, in every format, so
 * an image generator isn't handed buildings to draw. `player` (SVG only) draws the terrain without the GM's markers.
 */
export interface ExportView {
  structures?: boolean
  player?: boolean
}

export function exportUrl(realmId: string, format: 'svg' | 'prompt' | 'json' | 'md' | 'zip', area?: string, view: ExportView = {}) {
  const query = new URLSearchParams({ format })
  if (area) query.set('area', area)
  if (view.structures) query.set('structures', 'show')
  if (view.player) query.set('view', 'player')
  return `/api/realms/${realmId}/export?${query}`
}

export function useRitualPreview(request: RitualPreviewRequest | undefined) {
  return useQuery({
    queryKey: keys.preview(request ?? ({} as RitualPreviewRequest)),
    queryFn: () => unwrap(api.POST('/api/rituals/preview', { body: request! })),
    enabled: !!request,
    placeholderData: keepPreviousData,
  })
}

export function useRandomFill() {
  return useMutation({
    mutationFn: (request: RitualPreviewRequest) => unwrap(api.POST('/api/rituals/preview', { body: { ...request, randomize: true } })),
  })
}

export function usePerformRitual() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ selection, idempotencyKey }: { selection: RitualSelection; idempotencyKey: string }) =>
      unwrap(api.POST('/api/rituals', { body: selection, params: { header: { 'Idempotency-Key': idempotencyKey } } })),
    onSettled: (_, __, { selection }) => {
      // Success spends items and adds a map and a realm; a 409 means our view of the inventory is stale.
      void queryClient.invalidateQueries({ queryKey: keys.inventory(selection.playerId) })
      void queryClient.invalidateQueries({ queryKey: keys.allPreviews })
      void queryClient.invalidateQueries({ queryKey: keys.allRealms })
      void queryClient.invalidateQueries({ queryKey: keys.allComponents })
    },
  })
}

function clean<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== '')) as T
}
