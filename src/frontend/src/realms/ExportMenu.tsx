import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { exportUrl } from '../api/queries'
import type { RealmSummary } from '../api/types'
import { areaLabel } from './realmText'

interface ExportMenuProps {
  summary: RealmSummary
  areaId: string | undefined
  /** The map's Show structures setting, shown here too. Undefined for a realm with none. */
  structures: { shown: boolean; onChange: (shown: boolean) => void } | undefined
  onPrompt: () => void
}

/**
 * Every download, the area on the map apart from the whole realm. While open it keeps the focus; Escape gives it back
 * to the button, and a click elsewhere closes it. Downloading leaves it open, for the next one.
 */
export function ExportMenu({ summary, areaId, structures, onPrompt }: ExportMenuProps) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const id = useId()
  const area = summary.areas.find((a) => a.id === areaId)
  const view = { structures: structures?.shown }

  useEffect(() => {
    if (!open) return
    menu.current?.querySelector('a')?.focus()
    const onPointerDown = (event: PointerEvent) => {
      const on = event.target as Node
      if (!menu.current?.contains(on) && !button.current?.contains(on)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const close = () => {
    button.current?.focus()
    setOpen(false)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      close()
    }
    if (event.key !== 'Tab') return
    const stops = [...menu.current!.querySelectorAll<HTMLElement>('a, button, input')]
    const [from, to] = event.shiftKey ? [stops[0], stops.at(-1)] : [stops.at(-1), stops[0]]
    if (document.activeElement !== from) return
    event.preventDefault()
    to?.focus()
  }

  return (
    <>
      <button ref={button} type="button" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        Export <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div ref={menu} id={id} role="dialog" aria-label="Export" className="export-menu" onKeyDown={onKeyDown}>
          <div role="group" aria-labelledby={`${id}-area`}>
            <p id={`${id}-area`} className="export-menu__group">
              This area{area && ` (${areaLabel(area.kind, area.floorNumber)})`}
            </p>
            <a href={exportUrl(summary.id, 'svg', areaId, view)} download>
              Download SVG
            </a>
            <button
              type="button"
              onClick={() => {
                // First, so the prompt's window gives the focus back to the Export button when it closes.
                close()
                onPrompt()
              }}
            >
              Image prompt
            </button>
          </div>
          <div role="group" aria-labelledby={`${id}-realm`}>
            <p id={`${id}-realm`} className="export-menu__group">
              Whole realm
            </p>
            {summary.areas.length > 1 && (
              <a href={exportUrl(summary.id, 'zip', undefined, view)} download>
                All maps (zip)
              </a>
            )}
            <a href={exportUrl(summary.id, 'md', undefined, view)} download>
              Placement sheet (Markdown)
            </a>
            <a href={exportUrl(summary.id, 'json', undefined, view)} download>
              JSON
            </a>
          </div>
          {structures && (
            <div className="export-menu__foot">
              <label className="checkbox switch">
                Include structures
                <input
                  type="checkbox"
                  role="switch"
                  aria-describedby={`${id}-note`}
                  checked={structures.shown}
                  onChange={(e) => structures.onChange(e.target.checked)}
                />
              </label>
              <small id={`${id}-note`}>The same switch as on the map: exports match what you see.</small>
            </div>
          )}
        </div>
      )}
    </>
  )
}
