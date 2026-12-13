import type { CSSProperties } from 'react'
import type { ComponentType } from '../api/types'
import coating from '../assets/icons/kinds/coating.svg'
import map from '../assets/icons/kinds/map.svg'
import needle from '../assets/icons/kinds/needle.svg'
import thimble from '../assets/icons/kinds/thimble.svg'
import thread from '../assets/icons/kinds/thread.svg'

/** A component's kind. Thimbles aren't a component type yet, but their icon and colour are ready for when they are. */
export type Kind = ComponentType | 'thimble'

const icons: Record<Kind, string> = { needle, thread, coating, map, thimble }

/**
 * A component kind's icon, in that kind's colour (--kind-*). It's decoration: the kind is always named nearby (a
 * heading, a slot title), so it's hidden from screen readers. Like the nav icons, the SVG is a mask over a single colour.
 */
export function KindIcon({ kind, size = 16 }: { kind: Kind; size?: number }) {
  const style = { '--icon': `url("${icons[kind]}")`, width: size, height: size } as CSSProperties
  return <span aria-hidden="true" className={`nav-icon kind-icon kind-icon--${kind}`} style={style} />
}
