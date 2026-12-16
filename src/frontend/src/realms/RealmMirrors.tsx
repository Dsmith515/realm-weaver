import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useRealms } from '../api/queries'
import type { RealmSummary } from '../api/types'
import { Modal } from '../components/Modal'
import { sourceOf } from './realmText'

/** The most the API lists at once. */
const listSize = 100

/**
 * GM, on an original realm: a button that counts its mirrors and opens a list of them. Nothing at all when there are
 * none. A mirror is woven from the same map, so the realms list already finds them by map.
 */
export function RealmMirrors({ original, name }: { original: RealmSummary; name: string }) {
  const [open, setOpen] = useState(false)
  const mirrors = useRealms({ mapId: original.mapComponentId, mirror: true, pageSize: listSize }).data
  if (!mirrors || mirrors.totalCount === 0) return null

  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Mirrors ({mirrors.totalCount})
      </button>
      {open && (
        <Modal title={`Mirrors of ${name}`} heading="Mirrors" onClose={() => setOpen(false)}>
          <p className="muted mirrors__intro">This map woven with other components: the same layout, with different encounters.</p>
          <ul className="mirrors">
            {mirrors.items.map((mirror) => (
              <MirrorRow key={mirror.id} mirror={mirror} original={original} />
            ))}
          </ul>
          {mirrors.totalCount > mirrors.items.length && <p className="muted">These are the newest {mirrors.items.length}.</p>}
        </Modal>
      )}
    </>
  )
}

/** Every mirror carries its map's name, so a row goes by what was swapped in: that's what tells them apart. */
function MirrorRow({ mirror, original }: { mirror: RealmSummary; original: RealmSummary }) {
  // Carried along, so the mirror's page still links back to the list this realm was opened from.
  const { state } = useLocation()
  const swaps = swapsBetween(original, mirror)
  const date = new Date(mirror.createdAt).toLocaleDateString()
  return (
    <li className="mirrors__row">
      <div>
        <Link className="mirrors__link" to={`/realms/${mirror.id}`} state={state}>
          {swaps.length > 0 ? swaps.map((s) => s.to).join(' and ') : `Woven ${date}`}
        </Link>
        {swaps.length > 0 && <p className="mirrors__from">in place of {swaps.map((s) => s.from).join(' and ')}</p>}
        <p className="muted mirrors__source">
          {sourceOf(mirror)} · {date}
        </p>
      </div>
      <span className="mirrors__threat">
        Threat {mirror.threat}
        {mirror.dangerModifier > 0 && <span className="muted"> +{mirror.dangerModifier}</span>}
      </span>
    </li>
  )
}

/** The components that differ between two realms. Empty when either is too old to have recorded its components. */
function swapsBetween(original: RealmSummary, mirror: RealmSummary): { from: string; to: string }[] {
  const from = original.components
  const to = mirror.components
  if (!from || !to) return []
  return (['needle', 'thread', 'coating'] as const).filter((slot) => from[slot].id !== to[slot].id).map((slot) => ({ from: from[slot].name, to: to[slot].name }))
}
