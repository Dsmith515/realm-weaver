import type { ReactNode } from 'react'
import { MirrorBadge } from './MirrorBadge'

/** Under a mirror's name: what it holds, so it never looks like a copy of its original. */
export function MirrorLine({ holds, children }: { holds: string; children?: ReactNode }) {
  return (
    <p className="realm__mirror">
      <MirrorBadge />
      {holds && <strong>{holds}</strong>}
      {children && <span>{children}</span>}
    </p>
  )
}
