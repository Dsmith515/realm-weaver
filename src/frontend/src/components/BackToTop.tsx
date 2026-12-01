import { useEffect, useState } from 'react'
import { scrollBehavior } from './scroll'

/**
 * A floating button back to the top of the page. It only appears once the page has scrolled about one screen, so it
 * never covers anything on short pages. On a phone it sits above the tab bar and drops down when the bars hide (nav.css).
 */
export function BackToTop() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > window.innerHeight)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  if (!visible) return null

  const toTop = () => {
    window.scrollTo({ top: 0, behavior: scrollBehavior() })
  }

  return (
    <button type="button" className="icon-button back-to-top" aria-label="Back to top" title="Back to top" onClick={toTop}>
      <ToTopIcon />
    </button>
  )
}

/** An arrow up to a bar: "to the top", not just "up". */
export function ToTopIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 4h14" />
      <path d="M12 20V9" />
      <path d="M7 13l5-5 5 5" />
    </svg>
  )
}
