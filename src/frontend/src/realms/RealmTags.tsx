import type { MapFlags, RealmSummary } from '../api/types'
import { label } from '../api/types'
import { tagHelp } from '../maps/tagHelp'
import { sourceOf } from './realmText'

interface Tag {
  key: string
  text: string
  help: string
}

interface RealmTagsProps {
  realm: RealmSummary
  /** The map's current rule flags. Missing for an open map. */
  flags?: MapFlags
  /** The viewing player holds this realm's map. */
  holdsMap?: boolean
  /** The GM also sees their own pinned objective. */
  gm?: boolean
}

/**
 * Small tags that say at a glance what's special about a realm. Each explains itself on hover or keyboard focus, like
 * the map rule tags in Map details. Nothing at all for a plain realm.
 */
export function RealmTags({ realm, flags, holdsMap, gm }: RealmTagsProps) {
  const tags: Tag[] = [
    realm.isMirror && {
      key: 'mirror',
      text: 'Mirror',
      help: 'Mirror: woven from a recorded map with different components. Same layout, rerolled encounters.',
    },
    holdsMap && { key: 'held', text: 'Map held', help: 'You hold this realm’s map, so you can open it again.' },
    realm.completionCount > 0 && {
      key: 'completed',
      text: `Completed ×${realm.completionCount}`,
      help: 'Objectives completed on this realm’s map, across every run.',
    },
    flags?.mapRequired && { key: 'mapRequired', text: 'Map required', help: tagHelp.mapRequired },
    flags?.unique && { key: 'unique', text: 'Unique', help: tagHelp.unique },
    flags?.componentsMustMatch && { key: 'noMirrors', text: 'No mirrors', help: tagHelp.noMirrors },
    gm &&
      realm.pinnedObjective && {
        key: 'pinned',
        text: 'Pinned',
        help: `Pinned objective: you chose “${realm.pinnedObjective.title}” for this run.`,
      },
  ].filter((t): t is Tag => !!t)

  if (tags.length === 0) return null
  return (
    <ul className="realm-tags" aria-label="Tags">
      {tags.map((t) => (
        <li key={t.key} className={`map-tag map-tag--${t.key}`} tabIndex={0} data-tip={t.help} aria-label={t.help}>
          {t.text}
        </li>
      ))}
    </ul>
  )
}

/**
 * What a realm is, as outlined tags so the eye can pick them out while scrolling: kind, biome (in its own colour),
 * threat and who opened it. Biome is here because names can change; these are copied when the realm is woven.
 */
export function RealmMeta({ realm }: { realm: RealmSummary }) {
  const danger = realm.dangerModifier > 0 ? ` +${realm.dangerModifier}` : ''
  const tags = [
    { key: 'kind', className: 'meta-tag--kind', text: label(realm.kind), help: `Kind: ${label(realm.kind)}` },
    { key: 'biome', className: `meta-tag--biome biome--${realm.biome}`, text: label(realm.biome), help: `Biome: ${label(realm.biome)}` },
    {
      key: 'threat',
      className: 'meta-tag--threat',
      text: `Threat ${realm.threat}${danger}`,
      help: `Threat ${realm.threat}${danger ? `, including danger${danger} from mismatched components` : ''}`,
    },
    { key: 'creator', className: realm.playerId ? 'meta-tag--woven' : 'meta-tag--quick', text: sourceOf(realm), help: sourceOf(realm) },
  ]
  return (
    <ul className="realm-meta" aria-label="About this realm">
      {tags.map((t) => (
        <li key={t.key} className={`meta-tag ${t.className}`} title={t.help} aria-label={t.help}>
          {t.text}
        </li>
      ))}
    </ul>
  )
}
