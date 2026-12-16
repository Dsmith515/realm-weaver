import type { MapFlags, RealmSummary } from '../api/types'
import { tagHelp } from '../maps/tagHelp'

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

  return <TagList name="Tags" tags={tags} />
}

/** How often the realm's map has been completed. On its own, because it sits in the card's other corner. */
export function CompletedTag({ count }: { count: number }) {
  if (count === 0) return null
  return <TagList name="Completions" tags={[{ key: 'completed', text: `Completed ×${count}`, help: 'Objectives completed on this realm’s map, across every run.' }]} />
}

function TagList({ name, tags }: { name: string; tags: Tag[] }) {
  if (tags.length === 0) return null
  return (
    <ul className="realm-tags" aria-label={name}>
      {tags.map((t) => (
        <li key={t.key} className={`map-tag map-tag--${t.key}`} tabIndex={0} data-tip={t.help} aria-label={t.help}>
          {t.text}
        </li>
      ))}
    </ul>
  )
}
