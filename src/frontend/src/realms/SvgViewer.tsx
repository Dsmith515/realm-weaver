import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'

interface SvgViewerProps {
  /** SVG markup from our own export endpoint (the exporter escapes every text value). Undefined while it loads. */
  svg: string | undefined
  /** Shown in the frame while there's no map: that it's being drawn, or why it couldn't be. */
  status?: ReactNode
  /** The id of an event (`E3`) or feature (`T1`) to highlight. The exporter tags them with data attributes. */
  highlight?: string
  /** An event or feature to zoom to and bring to the middle of the frame, once per target object. */
  target?: { id: string }
  /** Controls laid over the map's top-left corner. */
  overlay?: ReactNode
  /** Extra controls above the map, at the right end. */
  tools?: ReactNode
}

const minScale = 0.2
const maxScale = 6
/** How far (px) the map can be pulled past the frame's edge, so its border tiles aren't stuck against it. */
const slack = 48
/** A strip on the right that the fitted map leaves free, so the zoom buttons never cover a marker. */
const zoomStrip = 58
/** How far (px) a press may wander and still be a click. */
const clickWander = 6
const hintTime = 1600

interface Point {
  x: number
  y: number
}

interface View extends Point {
  scale: number
  /** The scale is the one that fits the frame's width, so it's fitted again when the frame or the map changes. */
  fitted: boolean
  /** Moved by hand since it was fitted, so fitting it again keeps the place. */
  panned?: boolean
  /** Move there smoothly (CSS turns this off with reduced motion). */
  glide?: boolean
}

/**
 * Shows the server-rendered map: fitted to the frame's width at first, then moved and zoomed by mouse, touch or keyboard.
 * Zooming keeps its point (the pointer, between the fingers, or the frame's middle). On a touch screen, one finger pans
 * a map that's zoomed in; at the frame's width or less one finger scrolls the page and two move the map.
 *
 * It stays mounted while another area is drawn (`svg` undefined), so a zoom the GM chose carries over.
 */
export function SvgViewer({ svg, status, highlight, target, overlay, tools }: SvgViewerProps) {
  const frame = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const help = useId()
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0, fitted: true })
  // The same view, readable by listeners between renders.
  const current = useRef(view)
  const [zoomedOut, setZoomedOut] = useState(true)
  const [hint, setHint] = useState(false)
  const drag = useRef<{ from: Point; view: View } | undefined>(undefined)
  /** How far the press in progress has moved, so that ending a drag or a pinch isn't taken for a click. */
  const wander = useRef(0)

  /** Applies a change to the view, kept within the frame. Does nothing until there's a map with a size. */
  const move = (change: (v: View, size: Sizes) => View) => {
    const size = measure(frame.current, content.current)
    if (!size) return
    current.current = clamp(change(current.current, size), size)
    setView(current.current)
    setZoomedOut(isZoomedOut(current.current.scale, size))
  }

  const fit = (glide = false) => move((_, size) => ({ scale: fitScale(size), x: 0, y: 8, fitted: true, glide }))
  const zoomBy = (factor: number) => move((v, size) => zoomAt(v, size, { x: size.frameWidth / 2, y: size.frameHeight / 2 }, v.scale * factor))

  // Lays the map out when it's drawn and when the frame's width changes (the side panel, a turned phone).
  useLayoutEffect(() => {
    const box = frame.current
    if (!box || svg === undefined) return
    const layOut = () => {
      const size = measure(box, content.current)
      if (!size) return
      // The frame shrinks to the fitted map, so there's no empty band under a small one. CSS holds the limits. Set here
      // rather than in state, because fitting needs the new height at once.
      box.style.height = `${Math.ceil(size.mapHeight * fitScale(size)) + 18}px`
      const { fitted, panned } = current.current
      if (fitted && !panned) fit()
      else move((v) => ({ ...v, scale: fitted ? fitScale(size) : v.scale, glide: false }))
    }
    layOut()
    if (typeof ResizeObserver === 'undefined') return
    let width = box.clientWidth
    const observer = new ResizeObserver(() => {
      if (box.clientWidth === width) return
      width = box.clientWidth
      layOut()
    })
    observer.observe(box)
    return () => observer.disconnect()
  }, [svg])

  // Native listeners, because React's wheel and touch ones are passive: they can't stop the page scrolling or zooming.
  useEffect(() => {
    const box = frame.current
    if (!box) return
    const at = (p: { clientX: number; clientY: number }): Point => {
      const edge = box.getBoundingClientRect()
      return { x: p.clientX - edge.left - box.clientLeft, y: p.clientY - edge.top - box.clientTop }
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      move((v, size) => zoomAt(v, size, at(event), v.scale * (event.deltaY < 0 ? 1.15 : 1 / 1.15)))
    }

    // What the fingers on the map are doing: two pinch and pan, one pans, or one scrolls the page (and earns the hint).
    let touch: { kind: 'pinch' | 'pan' | 'scroll'; at: Point; spread: number; view: View } | undefined
    let hiding: ReturnType<typeof setTimeout> | undefined
    const fingers = (event: TouchEvent) => {
      const [a, b] = [...event.touches].slice(0, 2).map(at)
      return b ? { at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, spread: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) } : { at: a, spread: 0 }
    }
    // Also runs when a finger lifts, so the ones left carry on from where the map is now.
    const start = (event: TouchEvent) => {
      const size = measure(box, content.current)
      if (event.touches.length === 0 || !size) {
        touch = undefined
        return
      }
      const kind = event.touches.length > 1 ? 'pinch' : isZoomedOut(current.current.scale, size) ? 'scroll' : 'pan'
      touch = { kind, ...fingers(event), view: current.current }
      if (kind !== 'pinch') return
      wander.current = Infinity
      if (event.type === 'touchstart') event.preventDefault()
    }
    const onTouchMove = (event: TouchEvent) => {
      if (!touch) return
      const { kind, at: from, spread: fromSpread, view: v } = touch
      const { at: to, spread } = fingers(event)
      const travelled = Math.abs(to.x - from.x) + Math.abs(to.y - from.y)
      if (kind === 'scroll') {
        if (travelled <= 12) return
        touch = undefined
        setHint(true)
        clearTimeout(hiding)
        hiding = setTimeout(() => setHint(false), hintTime)
        return
      }
      event.preventDefault()
      wander.current = Math.max(wander.current, travelled)
      move((_, size) => {
        const zoomed = kind === 'pinch' ? zoomAt(v, size, from, (v.scale * spread) / fromSpread) : v
        return { ...zoomed, x: zoomed.x + to.x - from.x, y: zoomed.y + to.y - from.y, panned: true, glide: false }
      })
    }
    const onTouchCancel = () => {
      touch = undefined
    }

    box.addEventListener('wheel', onWheel, { passive: false })
    box.addEventListener('touchstart', start, { passive: false })
    box.addEventListener('touchmove', onTouchMove, { passive: false })
    box.addEventListener('touchend', start)
    box.addEventListener('touchcancel', onTouchCancel)
    return () => {
      clearTimeout(hiding)
      box.removeEventListener('wheel', onWheel)
      box.removeEventListener('touchstart', start)
      box.removeEventListener('touchmove', onTouchMove)
      box.removeEventListener('touchend', start)
      box.removeEventListener('touchcancel', onTouchCancel)
    }
  }, [])

  useEffect(() => {
    const root = content.current
    if (!root) return
    root.querySelectorAll('.rw-highlight').forEach((el) => el.classList.remove('rw-highlight'))
    if (highlight) find(root, highlight)?.classList.add('rw-highlight')
  }, [svg, highlight])

  // Goes to a new target as soon as its area is drawn. Remembering the last one keeps a redraw from undoing a drag.
  const shown = useRef<{ id: string } | undefined>(undefined)
  useEffect(() => {
    const map = content.current
    if (!map || !target || shown.current === target) return
    const element = find(map, target.id)
    if (!element) return
    shown.current = target
    const from = map.getBoundingClientRect()
    const to = element.getBoundingClientRect()
    move((v, size) => {
      // Where it is on the map at 100%. The drawn scale is measured, since a glide may still be on its way.
      const drawn = from.width / size.mapWidth || 1
      const x = (to.left + to.width / 2 - from.left) / drawn
      const y = (to.top + to.height / 2 - from.top) / drawn
      const scale = Math.max(v.scale, Math.min(1.4, fitScale(size) * 2.6))
      return { scale, x: size.frameWidth / 2 - x * scale, y: size.frameHeight / 2 - y * scale, fitted: false, glide: true }
    })
  }, [svg, target])

  // Touches are handled above, where they can tell one finger from two.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.isPrimary !== false) wander.current = 0
    if (event.pointerType === 'touch' || event.button > 0) return
    drag.current = { from: { x: event.clientX, y: event.clientY }, view: current.current }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current
    if (!start) return
    const by = { x: event.clientX - start.from.x, y: event.clientY - start.from.y }
    wander.current = Math.max(wander.current, Math.abs(by.x) + Math.abs(by.y))
    // A click's own small wobble doesn't move the map.
    if (wander.current <= clickWander) return
    move((v) => ({ ...v, x: start.view.x + by.x, y: start.view.y + by.y, panned: true, glide: false }))
  }
  const endDrag = () => {
    drag.current = undefined
  }

  // Panning without dragging: a click or tap brings that spot to the middle.
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    if (wander.current > clickWander || event.detail > 1 || zoomedOut) return
    const edge = event.currentTarget.getBoundingClientRect()
    move((v, size) => ({
      ...v,
      x: v.x + size.frameWidth / 2 - (event.clientX - edge.left),
      y: v.y + size.frameHeight / 2 - (event.clientY - edge.top),
      panned: true,
      glide: true,
    }))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return
    const step = event.shiftKey ? 180 : 60
    const pans: Record<string, Point> = { ArrowLeft: { x: step, y: 0 }, ArrowRight: { x: -step, y: 0 }, ArrowUp: { x: 0, y: step }, ArrowDown: { x: 0, y: -step } }
    const pan = pans[event.key]
    if (pan) {
      const before = current.current
      move((v) => ({ ...v, x: v.x + pan.x, y: v.y + pan.y, panned: true, glide: false }))
      const after = current.current
      // With nowhere left to go, the key scrolls the page as usual.
      if (after.x === before.x && after.y === before.y) return
    } else if (event.key === '+' || event.key === '=') zoomBy(1.25)
    else if (event.key === '-') zoomBy(0.8)
    else if (event.key === '0') fit(true)
    else return
    event.preventDefault()
  }

  return (
    <div className="svg-viewer">
      {tools && <div className="svg-viewer__tools">{tools}</div>}
      <div className="svg-viewer__stage">
        {overlay}
        <div
          ref={frame}
          className={`svg-viewer__frame${zoomedOut ? '' : ' svg-viewer__frame--grabs-touch'}`}
          role="group"
          // Focusable, so the arrow keys can pan it.
          tabIndex={0}
          aria-label="Map"
          aria-describedby={help}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onClick={onClick}
          onKeyDown={onKeyDown}
        >
          <div
            ref={content}
            className={`svg-viewer__content${view.glide ? ' svg-viewer__content--glides' : ''}`}
            data-testid="realm-svg"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
            dangerouslySetInnerHTML={{ __html: svg ?? '' }}
          />
          {svg === undefined && status && <div className="svg-viewer__status">{status}</div>}
        </div>
        <p id={help} hidden>
          Arrow keys move the map, plus and minus zoom, and 0 resets it. When zoomed in, click or tap a spot to bring it to the centre.
        </p>
        <p className={`svg-viewer__hint${hint ? ' svg-viewer__hint--shown' : ''}`} aria-hidden="true">
          Zoom in, or use two fingers, to move the map
        </p>
        <div className="svg-viewer__zoom">
          <div className="svg-viewer__buttons">
            <button type="button" onClick={() => zoomBy(1.25)} aria-label="Zoom in">
              +
            </button>
            <button type="button" onClick={() => zoomBy(0.8)} aria-label="Zoom out">
              −
            </button>
            <button type="button" onClick={() => fit(true)} aria-label="Reset view" title="Reset view">
              <ResetIcon />
            </button>
          </div>
          <span className="svg-viewer__scale" aria-live="polite">
            {Math.round(view.scale * 100)}%
          </span>
        </div>
      </div>
    </div>
  )
}

interface Sizes {
  frameWidth: number
  frameHeight: number
  /** The map's size at 100%: offsetWidth and offsetHeight ignore the CSS transform. */
  mapWidth: number
  mapHeight: number
}

function measure(frame: HTMLElement | null, map: HTMLElement | null): Sizes | undefined {
  if (!frame?.clientWidth || !map?.offsetWidth) return undefined
  return { frameWidth: frame.clientWidth, frameHeight: frame.clientHeight, mapWidth: map.offsetWidth, mapHeight: map.offsetHeight }
}

/** The zoom that shows the map's whole width beside the zoom buttons; never enlarged past 100%. */
function fitScale({ frameWidth, mapWidth }: Sizes): number {
  return Math.min(1, (frameWidth - zoomStrip) / mapWidth)
}

/** The map is no wider than when fitted (give or take rounding), so there's nothing to pan sideways to. */
function isZoomedOut(scale: number, { frameWidth, mapWidth }: Sizes): boolean {
  return mapWidth * scale <= (frameWidth - zoomStrip) * 1.02
}

/** Zooms while the map's spot under `point` (in the frame) stays there. */
function zoomAt(v: View, size: Sizes, point: Point, wanted: number): View {
  // A big map on a phone fits below the usual minimum, so zooming out may always go as far as the fit.
  const scale = Math.min(maxScale, Math.max(Math.min(minScale, fitScale(size)), wanted))
  const ratio = scale / v.scale
  return { scale, x: point.x - (point.x - v.x) * ratio, y: point.y - (point.y - v.y) * ratio, fitted: false }
}

function clamp(v: View, size: Sizes): View {
  return { ...v, x: clampAxis(v.x, size.frameWidth, size.mapWidth * v.scale, zoomStrip), y: clampAxis(v.y, size.frameHeight, size.mapHeight * v.scale, 0) }
}

/** Centres a map that fits along this axis (clear of the strip); a bigger one stops `slack` past the frame's edges. */
function clampAxis(at: number, frame: number, map: number, strip: number): number {
  const room = frame - strip - map
  return room >= -0.5 ? Math.max(0, room / 2) : Math.min(slack, Math.max(frame - map - slack, at))
}

/** An event or feature the exporter tagged. */
function find(map: HTMLElement, id: string): Element | null {
  return /^[\w-]+$/.test(id) ? map.querySelector(`[data-event-id="${id}"], [data-feature-id="${id}"]`) : null
}

function ResetIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 9V4h5" />
      <path d="M4.6 14a8 8 0 1 0 1.9-8.3L4 9" />
    </svg>
  )
}
