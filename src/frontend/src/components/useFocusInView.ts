import { useEffect } from 'react'

/**
 * Keeps a list's keyboard focus clear of the bars stuck to the screen's edges. The scroll padding in pages.css tells
 * the browser how much they cover, and Chromium then scrolls a focused control fully into view. Firefox leaves one that
 * is already partly visible where it is, so a name on several lines could stay half under a bar. This finishes the
 * scroll, and does nothing when the control is already clear. A mouse click never moves the page.
 */
export function useFocusInView() {
  useEffect(() => {
    const onFocus = ({ target }: FocusEvent) => {
      if (!(target instanceof Element) || !target.closest('.realm-cards, .scroll-region')) return
      if (target.matches(':focus-visible')) target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }
    document.addEventListener('focusin', onFocus)
    return () => document.removeEventListener('focusin', onFocus)
  }, [])
}
