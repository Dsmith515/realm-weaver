import type { RealmObjective, RealmSummary } from '../api/types'
import { mobTypes } from '../catalog/describe'
import { label } from '../api/types'

/** A realm goes by its map's name. One too old to have recorded its map goes by its biome and kind. */
export function realmTitle(realm: RealmSummary): string {
  return realm.components?.mapName ?? `${label(realm.biome)} ${label(realm.kind).toLowerCase()}`
}

/** The realm page's heading: the name without a trailing "Map", which maps named before generated names carry (DESIGN.md). */
export function realmHeading(realm: RealmSummary): string {
  return realmTitle(realm).replace(/\s+Map$/, '')
}

/** What a realm was woven from, besides its map: "Beginner's Needle · Mossgreen Thread · Beastward Wax". */
export function componentsLine({ needle, thread, coating }: NonNullable<RealmSummary['components']>): string {
  return [needle.name, thread.name, coating.name].join(' · ')
}

/** What a mirror changes: its element and monsters, "Fire · Elemental". A player without the map isn't told the monsters. */
export function whatItHolds({ element, mobTypes: tags }: Pick<RealmSummary, 'element' | 'mobTypes'>): string {
  return [element !== 'none' && label(element), mobTypes(tags)].filter(Boolean).join(' · ')
}

/** An area as its tab names it: "Field" or "Floor 2". */
export function areaLabel(kind: string, floorNumber: number | undefined): string {
  return kind === 'field' ? 'Field' : `Floor ${floorNumber}`
}

/** Who opened the realm: "Quick Weave", or "Woven by" and the weaver's name as it was then. */
export function sourceOf(realm: RealmSummary): string {
  if (!realm.playerId) return 'Quick Weave'
  return realm.weaverName ? `Woven by ${realm.weaverName}` : 'Woven by a player'
}

/** Where an objective is: "Guard post, Floor 1 · B2:C3", without the area in a realm that has only one. */
export function objectivePlace(objective: RealmObjective, { areas }: RealmSummary): string {
  if (!objective.eventId) return 'The whole realm'
  const area = areas.length > 1 ? areas.find((a) => a.id === objective.areaId) : undefined
  const event = [objective.eventName, area && areaLabel(area.kind, area.floorNumber)].filter(Boolean).join(', ')
  return [event, objective.location].filter(Boolean).join(' · ')
}
