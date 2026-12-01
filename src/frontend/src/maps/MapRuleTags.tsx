import type { MapFlags } from '../api/types'
import { tagHelp } from './tagHelp'

/**
 * A map's rule flags as small tags (Map required, Unique, No mirrors), each explained on hover or keyboard focus, like
 * the tags on realm cards, and how many mirrors have been woven from it. Nothing for a plain map, or for anything that
 * isn't a map.
 */
export function MapRuleTags({ flags, mirrors = 0 }: { flags: MapFlags | null | undefined; mirrors?: number }) {
  const tags = [
    mirrors > 0 && {
      key: 'mirror',
      text: `Mirrored ×${mirrors}`,
      help: `${mirrors} mirror ${mirrors === 1 ? 'realm has' : 'realms have'} been woven from this map with different components: same layout, rerolled encounters.`,
    },
    flags?.mapRequired && { key: 'mapRequired', text: 'Map required', help: tagHelp.mapRequired },
    flags?.unique && { key: 'unique', text: 'Unique', help: tagHelp.unique },
    flags?.componentsMustMatch && { key: 'noMirrors', text: 'No mirrors', help: tagHelp.noMirrors },
  ].filter((t): t is { key: string; text: string; help: string } => !!t)

  if (tags.length === 0) return null
  return (
    <ul className="realm-tags" aria-label="Map tags">
      {tags.map((t) => (
        <li key={t.key} className={`map-tag map-tag--${t.key}`} tabIndex={0} data-tip={t.help} aria-label={t.help}>
          {t.text}
        </li>
      ))}
    </ul>
  )
}
