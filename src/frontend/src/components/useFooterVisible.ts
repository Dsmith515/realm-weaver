import { useEffect, type RefObject } from 'react'

/**
 * Keeps `--footer-visible` on the app element up to date: how many pixels of the footer are on screen. The rail's menu
 * is sticky and stops where the footer starts, so it shrinks by exactly that much and is never pushed up under the
 * header (nav.css). Set on the element directly, not through React state, so scrolling doesn't re-render the app.
 */
export function useFooterVisible(app: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const update = () => {
      const root = app.current
      const footer = root?.querySelector<HTMLElement>('.app-footer')
      if (!root) return
      const visible = footer ? Math.min(footer.offsetHeight, Math.max(0, window.innerHeight - footer.getBoundingClientRect().top)) : 0
      root.style.setProperty('--footer-visible', `${Math.round(visible)}px`)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    // A page that changes height (data loading, a fold opening) moves the footer without any scrolling.
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update)
    if (app.current) observer?.observe(app.current)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      observer?.disconnect()
    }
  }, [app])
}
