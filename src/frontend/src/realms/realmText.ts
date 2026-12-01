import type { RealmSummary } from '../api/types'

/** Who opened the realm: "Quick Weave", or "Woven by" and the weaver's name as it was then. */
export function sourceOf(realm: RealmSummary): string {
  if (!realm.playerId) return 'Quick Weave'
  return realm.weaverName ? `Woven by ${realm.weaverName}` : 'Woven by a player'
}
