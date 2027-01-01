import { useLayoutEffect, useRef } from 'react'

interface PagerProps {
  page: number
  pageSize: number
  totalCount: number
  /** What's being counted, plural: "components", "realms". */
  noun: string
  onPage: (page: number) => void
}

/** Previous / Next with "Page 2 of 5 · 112 components". Sits under a scrolling table, so it's always in view. */
export function Pager({ page, pageSize, totalCount, noun, onPage }: PagerProps) {
  const pages = Math.max(1, Math.ceil(totalCount / pageSize))
  const pager = useRef<HTMLDivElement>(null)
  useCoveredBottom(pager)
  return (
    <div ref={pager} className="pager">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </button>
      <span>
        Page {page} of {pages} · {totalCount} {noun}
      </span>
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </button>
    </div>
  )
}

/**
 * Tells the CSS how much of the screen a pager stuck to its bottom covers (its text can wrap), so whatever the browser
 * scrolls to stops above it. A pager inside a window or a card covers nothing.
 */
function useCoveredBottom(pager: React.RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const measured = pager.current
    if (!measured?.closest('.page-flow') || typeof ResizeObserver === 'undefined') return
    const root = document.documentElement.style
    const observer = new ResizeObserver(() => root.setProperty('--pager-covers', `${measured.offsetHeight}px`))
    observer.observe(measured)
    return () => {
      observer.disconnect()
      root.removeProperty('--pager-covers')
    }
  }, [pager])
}
