import { label } from '../api/types'
import { KindIcon, type Kind } from './KindIcon'

/** A component's kind: its icon, then its word, on one line. */
export function KindLabel({ kind }: { kind: Kind }) {
  return (
    <span className="kind">
      <KindIcon kind={kind} /> {label(kind)}
    </span>
  )
}