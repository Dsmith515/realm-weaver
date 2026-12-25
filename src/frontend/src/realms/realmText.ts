import type { RealmSummary } from '../api/types'
import { label } from '../api/types'

/** A realm goes by its map's name. One too old to have recorded its map goes by its biome and kind. */
export function realmTitle(realm: RealmSummary): string {
  return realm.components?.mapName ?? `${label(realm.biome)} ${label(realm.kind).toLowerCase()}`
}

/** What a realm was woven from, besides its map: "Beginner's Needle · Mossgreen Thread · Beastward Wax". */
export function componentsLine({ needle, thread, coating }: NonNullable<RealmSummary['components']>): string {
  return [needle.name, thread.name, coating.name].join(' · ')
}

/** An area as its tab names it: "Field" or "Floor 2". */
export function areaLabel(kind: string, floorNumber: number): string {
  return kind === 'field' ? 'Field' : `Floor ${floorNumber}`
}

/** Who opened the realm: "Quick Weave", or "Woven by" and the weaver's name as it was then. */
export function sourceOf(realm: RealmSummary): string {
  if (!realm.playerId) return 'Quick Weave'
  return realm.weaverName ? `Woven by ${realm.weaverName}` : 'Woven by a player'
}
