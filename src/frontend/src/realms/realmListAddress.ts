import type { RealmFilter, RealmRule, RealmScope } from '../api/queries'
import { biomes, realmKinds } from '../api/types'

export type RealmListFilters = Pick<RealmFilter, 'q' | 'kind' | 'biome' | 'mirror' | 'rule'>

/** What the Realms page shows, as kept in its address, so Back (or a bookmark) returns to the same list. */
export interface RealmListView extends RealmListFilters {
  tab: RealmScope
  page: number
}

const rules = ['unique', 'mapRequired', 'noMirrors'] as const satisfies readonly RealmRule[]
const mirrorValues = ['true', 'false'] as const

const oneOf = <T extends string>(values: readonly T[], value: string | null) => values.find((v) => v === value)

/** Reads the view from the address. Anyone can edit an address, so whatever isn't valid falls back to its default. */
export function readRealmList(params: URLSearchParams, tabs: readonly RealmScope[]): RealmListView {
  const mirror = oneOf(mirrorValues, params.get('mirror'))
  const page = params.get('page') ?? ''
  return {
    tab: oneOf(tabs, params.get('tab')) ?? tabs[0],
    q: params.get('q') || undefined,
    kind: oneOf(realmKinds, params.get('kind')),
    biome: oneOf(biomes, params.get('biome')),
    mirror: mirror && mirror === 'true',
    rule: oneOf(rules, params.get('rule')),
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  }
}

/** The address for a view. Defaults are left out, so the plain list stays at a plain /realms. */
export function writeRealmList(view: RealmListView, tabs: readonly RealmScope[]): URLSearchParams {
  const params = new URLSearchParams()
  if (view.tab !== tabs[0]) params.set('tab', view.tab)
  if (view.q) params.set('q', view.q)
  if (view.kind) params.set('kind', view.kind)
  if (view.biome) params.set('biome', view.biome)
  if (view.mirror !== undefined) params.set('mirror', String(view.mirror))
  if (view.rule) params.set('rule', view.rule)
  if (view.page > 1) params.set('page', String(view.page))
  return params
}

/** What a link to a realm carries along, so that page's "← Realms" link can return to the list it was opened from. */
export interface FromRealmList {
  realmList: string
  /** The groups of mirrors opened or closed by hand on that list. */
  toggledGroups?: readonly string[]
}

/** The groups toggled on the list this history entry shows, or was opened from. */
export function toggledGroups(state: unknown): readonly string[] {
  const ids = (state as Partial<FromRealmList> | null)?.toggledGroups
  return Array.isArray(ids) ? ids : []
}

/** The Realms page's address, with the list a realm was opened from when there was one. */
export function realmListPath(state: unknown): string {
  const search = (state as Partial<FromRealmList> | null)?.realmList
  return typeof search === 'string' && search.startsWith('?') ? `/realms${search}` : '/realms'
}
