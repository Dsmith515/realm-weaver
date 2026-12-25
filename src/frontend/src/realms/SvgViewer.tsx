import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'

interface SvgViewerProps {
  /** SVG markup from our own export endpoint (the exporter escapes every text value). */
  svg: string
  /** The id of an event (`E3`) or feature (`T1`) to highlight. The exporter tags them with data attributes. */
  highlight?: string
  /** An event or feature to bring to the middle of the frame, once per target object. */
  target?: { id: string }
  /** Controls laid over the map's top-left corner. */
  overlay?: ReactNode
  /** Extra controls at the right end of the zoom toolbar. */
  tools?: ReactNode
}

const minScale = 0.25
const maxScale = 6
/** At or below this zoom, a vertical swipe on the map scrolls the page instead of panning the map. */
const pageScrollScale = 0.65

interface View {
  scale: number
  x: number
  y: number
}

/**
 * Shows the server-rendered map with wheel or button zoom and drag to pan. Panning stops at the SVG's edges, so the
 * grid labels (A…, 1…) and the legend below the map are as far as it goes and the map can't be dragged off into empty
 * space. On a touch screen zoomed out to 65% or less, a vertical swipe scrolls the page and a sideways one pans the
 * map; any closer, every touch pans the map.
 */
export function SvgViewer({ svg, highlight, target, overlay, tools }: SvgViewerProps) {
  const frame = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointerX: number; pointerY: number; x: number; y: number } | undefined>(undefined)
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 })

  /**
   * Keeps the map inside the frame: its top-left can't move right of or below the frame's, and its bottom-right can't
   * move left of or above the frame's. A map smaller than the frame stays at the top left.
   */
  const clamp = (v: View): View => {
    const box = frame.current
    const map = content.current
    if (!box || !map) return v
    // offsetWidth/Height ignore the CSS transform, so they're the map's size at 100%.
    const minX = Math.min(0, box.clientWidth - map.offsetWidth * v.scale)
    const minY = Math.min(0, box.clientHeight - map.offsetHeight * v.scale)
    return { ...v, x: Math.min(0, Math.max(minX, v.x)), y: Math.min(0, Math.max(minY, v.y)) }
  }

  const zoom = (factor: number) =>
    setView((v) => clamp({ ...v, scale: Math.min(maxScale, Math.max(minScale, v.scale * factor)) }))

  // React's onWheel is passive, so preventDefault (to stop the page scrolling) needs a native listener.
  useEffect(() => {
    const element = frame.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15)
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])

  useEffect(() => {
    const root = content.current
    if (!root) return
    root.querySelectorAll('.rw-highlight').forEach((el) => el.classList.remove('rw-highlight'))
    if (highlight && /^[\w-]+$/.test(highlight)) {
      root.querySelector(`[data-event-id="${highlight}"], [data-feature-id="${highlight}"]`)?.classList.add('rw-highlight')
    }
  }, [svg, highlight])

  // Pans to a new target as soon as its area is drawn. Remembering the last one keeps a redraw from undoing a drag.
  const centred = useRef<{ id: string } | undefined>(undefined)
  useEffect(() => {
    const box = frame.current
    if (!box || !target || centred.current === target || !/^[\w-]+$/.test(target.id)) return
    const element = content.current?.querySelector(`[data-event-id="${target.id}"], [data-feature-id="${target.id}"]`)
    if (!element) return
    centred.current = target
    const from = box.getBoundingClientRect()
    const to = element.getBoundingClientRect()
    setView((v) =>
      clamp({ ...v, x: v.x + from.left + from.width / 2 - (to.left + to.width / 2), y: v.y + from.top + from.height / 2 - (to.top + to.height / 2) }),
    )
  }, [svg, target])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = { pointerX: event.clientX, pointerY: event.clientY, x: view.x, y: view.y }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current
    if (!start) return
    setView((v) => clamp({ ...v, x: start.x + event.clientX - start.pointerX, y: start.y + event.clientY - start.pointerY }))
  }
  const endDrag = () => {
    drag.current = undefined
  }

  return (
    <div className="svg-viewer">
      <div className="svg-viewer__tools">
        <button type="button" onClick={() => zoom(1.25)} aria-label="Zoom in">
          +
        </button>
        <button type="button" onClick={() => zoom(0.8)} aria-label="Zoom out">
          −
        </button>
        <button type="button" onClick={() => setView({ scale: 1, x: 0, y: 0 })}>
          Reset view
        </button>
        <span className="muted">{Math.round(view.scale * 100)}%</span>
        {tools && <span className="svg-viewer__extra">{tools}</span>}
      </div>
      <div className="svg-viewer__stage">
        {overlay}
        <div
          ref={frame}
          className={`svg-viewer__frame${view.scale > pageScrollScale ? ' svg-viewer__frame--grabs-touch' : ''}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <div
            ref={content}
            className="svg-viewer__content"
            data-testid="realm-svg"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      </div>
    </div>
  )
}
