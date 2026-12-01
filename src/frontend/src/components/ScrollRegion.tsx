import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ToTopIcon } from './BackToTop'
import { scrollBehavior } from './scroll'

interface ScrollRegionProps {
  /** When this changes (a new page, filter or sort), the list starts again at its first row. */
  resetKey: string
  children: ReactNode
}

/**
 * The box a page's list scrolls in (.page-fill pages). A new page or filter starts it at the first row again, and once
 * it has scrolled more than its own height a button in its corner takes it back to the top. On a short screen the
 * list flows down the page instead, and the page's own back-to-top button takes over.
 */
export function ScrollRegion({ resetKey, children }: ScrollRegionProps) {
  const frame = useRef<HTMLDivElement>(null)
  const region = useRef<HTMLDivElement>(null)
  const [scrolled, setScrolled] = useState(false)

  // Scrolling is the DOM's state, not React's, so the reset is an effect on the elements (and the scroll event that
  // follows hides the button). On a short screen the box doesn't scroll and the page does (pages.css), so when the
  // list's top has scrolled off the screen the page goes back to it too.
  useEffect(() => {
    if (region.current) region.current.scrollTop = 0
    const top = frame.current?.getBoundingClientRect().top ?? 0
    if (top < 0) frame.current?.scrollIntoView?.({ block: 'start' })
  }, [resetKey])

  const onScroll = () => {
    const el = region.current
    if (el) setScrolled(el.scrollTop > el.clientHeight)
  }

  const toTop = () => {
    const el = region.current
    if (!el) return
    if (el.scrollTo) el.scrollTo({ top: 0, behavior: scrollBehavior() })
    else el.scrollTop = 0
  }

  return (
    <div ref={frame} className="scroll-frame">
      <div ref={region} className="scroll-region" onScroll={onScroll}>
        {children}
      </div>
      {scrolled && (
        <button type="button" className="icon-button scroll-frame__top" aria-label="Back to the top of the list" title="Back to the top of the list" onClick={toTop}>
          <ToTopIcon />
        </button>
      )}
    </div>
  )
}
