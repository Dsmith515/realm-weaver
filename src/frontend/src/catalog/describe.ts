import type { Component } from '../api/types'
import { label } from '../api/types'

/** Mob type tags as shown to people: lowercase ids in the data ("beast"), capitalized here ("Beast"). */
export function mobTypes(tags: readonly string[]): string {
  return tags.map(label).join(', ')
}

function floors(count: number): string | undefined {
  return count ? `${count} floor${count > 1 ? 's' : ''}` : undefined
}

/** A one-line summary of a component's type-specific details. */
export function describe(c: Component): string {
  if (c.needle) return `Tier ${c.needle.difficultyTier} · ${c.needle.category}`
  if (c.thread) return `${label(c.thread.biome)} · ${label(c.thread.element)}`
  if (c.coating) return [mobTypes(c.coating.mobTypes), label(c.coating.realmKind), floors(c.coating.floorCount)].filter(Boolean).join(' · ')
  if (c.map) {
    const kind = c.map.recipe ? label(c.map.recipe.kind) : undefined
    const threat = c.map.threat != null ? `Threat ${c.map.threat}` : undefined
    return [kind, threat].filter(Boolean).join(' · ') || `${c.map.width}×${c.map.height}`
  }
  return ''
}

/**
 * A shorter summary for picking a component from a list: rarity first, then what tells components of the type apart.
 * "Rare · Volcanic · Fire", "Common · Tier 1", "Epic · Field + dungeon · 3 floors". A coating's mob types are left
 * out to keep the line short; the Monster type limit covers them.
 */
export function summarize(c: Component): string {
  const rarity = label(c.rarity)
  if (c.needle) return `${rarity} · Tier ${c.needle.difficultyTier}`
  if (c.thread) return `${rarity} · ${label(c.thread.biome)} · ${label(c.thread.element)}`
  if (c.coating) return [rarity, label(c.coating.realmKind), floors(c.coating.floorCount)].filter(Boolean).join(' · ')
  if (c.map) return [rarity, c.map.recipe ? label(c.map.recipe.kind) : undefined, c.map.threat != null ? `Threat ${c.map.threat}` : undefined].filter(Boolean).join(' · ')
  return rarity
}
