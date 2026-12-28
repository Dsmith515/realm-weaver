import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import type { RealmSummary } from '../api/types'
import { areaLabel } from './realmText'

type Area = Pick<RealmSummary['areas'][number], 'id' | 'kind' | 'floorNumber'>

interface AreaTabsProps {
  areas: Area[]
  selected: string | undefined
  onSelect: (areaId: string) => void
  /** The map: the tabs' panel. */
  children: ReactNode
}

/**
 * Folder tabs on the map's top edge, one per area. They're one tab stop: the arrow keys, Home and End move between
 * them and open the area they reach. A realm with one area gets just its map.
 */
export function AreaTabs({ areas, selected, onSelect, children }: AreaTabsProps) {
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  if (areas.length < 2) return children

  const onKeyDown = (event: KeyboardEvent) => {
    const at = areas.findIndex((a) => a.id === selected)
    const to = { ArrowRight: (at + 1) % areas.length, ArrowLeft: (at - 1 + areas.length) % areas.length, Home: 0, End: areas.length - 1 }[event.key]
    if (to === undefined || event.ctrlKey || event.metaKey || event.altKey) return
    event.preventDefault()
    onSelect(areas[to].id)
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus()
  }

  return (
    <>
      <div ref={list} role="tablist" aria-label="Areas" className="area-tabs" onKeyDown={onKeyDown}>
        {areas.map((a) => (
          <button
            key={a.id}
            id={`${id}-${a.id}`}
            role="tab"
            type="button"
            aria-selected={a.id === selected}
            aria-controls={`${id}-map`}
            tabIndex={a.id === selected ? 0 : -1}
            onClick={() => onSelect(a.id)}
          >
            {areaLabel(a.kind, a.floorNumber)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-map`} aria-labelledby={`${id}-${selected}`}>
        {children}
      </div>
    </>
  )
}
