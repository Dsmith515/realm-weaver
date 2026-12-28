import { useEffect } from 'react'

/** The long lists, and the realm page's controls with the panels and sheets they open. */
const watched = '.realm-cards, .scroll-region, .realm__actions, .realm__toolbar, .realm__panel, .app-sheet__body'

/**
 * Keeps keyboard focus clear of the bars stuck to the screen's edges. The scroll padding in pages.css tells
 * the browser how much they cover, and Chromium then scrolls a focused control fully into view. Firefox leaves one that
 * is already partly visible where it is, so a name on several lines could stay half under a bar. This finishes the
 * scroll, and does nothing when the control is already clear. A mouse click never moves the page.
 */
export function useFocusInView() {
  useEffect(() => {
    const onFocus = ({ target }: FocusEvent) => {
      if (!(target instanceof Element) || !target.closest(watched)) return
      if (target.matches(':focus-visible')) target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }
    document.addEventListener('focusin', onFocus)
    return () => document.removeEventListener('focusin', onFocus)
  }, [])
}
