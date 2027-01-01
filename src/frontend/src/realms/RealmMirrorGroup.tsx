import { useId, useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router'
import type { RealmGroup, RealmSummary } from '../api/types'
import type { FromRealmList } from './realmListAddress'
import { componentsLine, realmTitle, sourceOf, whatItHolds } from './realmText'

interface RealmMirrorGroupProps {
  group: RealmGroup
  open: boolean
  onToggle: () => void
  from: FromRealmList
}

/**
 * The mirrors that match, folded into one bar on their original's card. The bar sticks below the header while the open list
 * scrolls, so it always says whose mirrors these are and can close them from anywhere (docs/learning/css-mirror-group.md).
 */
export function RealmMirrorGroup({ group, open, onToggle, from }: RealmMirrorGroupProps) {
  const { mirrorCount: total, matchingMirrorCount: matching, mirrors } = group
  const listId = useId()
  const box = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLButtonElement>(null)
  useBarHeight(box, bar)
  const holdPlace = useHeldPlace(bar, open)

  const name = realmTitle(group.realm)
  const all = matching === total
  const count = all ? `${total} ${total === 1 ? 'mirror' : 'mirrors'}` : `${matching} of ${total} mirrors ${matching === 1 ? 'matches' : 'match'}`
  return (
    <div ref={box} className="mirror-group">
      <button
        ref={bar}
        type="button"
        className="mirror-group__bar"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => {
          holdPlace()
          onToggle()
        }}
      >
        <span>
          {/* Folded, the name is right above. A screen reader hears it either way. */}
          {count}{' '}
          <span className={open ? 'mirror-group__of' : 'visually-hidden'}>
            {all ? 'of' : '·'} {name}
          </span>
        </span>
        <span className="mirror-group__chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <>
          <ul id={listId} className="mirror-group__list" aria-label={`Mirrors of ${name}`}>
            {mirrors.map((mirror) => (
              <MirrorRow key={mirror.id} mirror={mirror} from={from} />
            ))}
          </ul>
          {matching > mirrors.length && <p className="mirror-group__more">These are the newest {mirrors.length}. Search to narrow them down.</p>}
        </>
      )}
    </div>
  )
}

/** Every mirror carries its map's name, so a row goes by what changed. */
function MirrorRow({ mirror, from }: { mirror: RealmSummary; from: FromRealmList }) {
  const woven = [mirror.components && componentsLine(mirror.components), mirror.playerId && sourceOf(mirror)].filter(Boolean).join(' · ')
  return (
    <li>
      <Link className="mirror-group__row" to={`/realms/${mirror.id}`} state={from}>
        <span className="mirror-group__what">{whatItHolds(mirror) || 'Mirror'}</span> <span className="mirror-group__threat">Threat {mirror.threat}</span>{' '}
        <span className="mirror-group__with">{woven}</span>
      </Link>
    </li>
  )
}

/** Tells the CSS how tall the bar is (its text can wrap), so a row reached with Tab stops below it. */
function useBarHeight(box: React.RefObject<HTMLElement | null>, bar: React.RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    if (!bar.current || typeof ResizeObserver === 'undefined') return
    const measured = bar.current
    const observer = new ResizeObserver(() => box.current?.style.setProperty('--mirror-bar', `${measured.offsetHeight}px`))
    observer.observe(measured)
    return () => observer.disconnect()
  }, [box, bar])
}

/**
 * Keeps the bar where it was pressed when its list opens or closes, instead of letting the page close up around it.
 * Closing scrolls up, which brings a phone's header back, so the bar never ends up behind that.
 */
function useHeldPlace(bar: React.RefObject<HTMLElement | null>, open: boolean) {
  const pressedAt = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    if (pressedAt.current === undefined || !bar.current) return
    const header = document.querySelector<HTMLElement>('.app-header')?.offsetHeight ?? 0
    const moved = bar.current.getBoundingClientRect().top - Math.max(pressedAt.current, header)
    pressedAt.current = undefined
    if (Math.abs(moved) > 1) window.scrollBy(0, moved)
    // Open, the bar also names the original, so its text can wrap and grow down behind the pager.
    if (open) bar.current.scrollIntoView?.({ block: 'nearest' })
  }, [bar, open])
  return () => {
    pressedAt.current = bar.current?.getBoundingClientRect().top
  }
}
