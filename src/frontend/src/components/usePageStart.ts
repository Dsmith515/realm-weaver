import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

/**
 * A page opened from a link starts at its top, as it would on a site without client-side routing. Back and Forward
 * ("POP") are left to the browser, which returns to where the page was. Only a new path counts: the Realms page keeps
 * its filters in the address, and changing those isn't a new page.
 */
export function usePageStart() {
  const { pathname } = useLocation()
  const navigation = useNavigationType()
  const shown = useRef(pathname)

  useLayoutEffect(() => {
    if (shown.current === pathname) return
    shown.current = pathname
    if (navigation !== 'POP') window.scrollTo(0, 0)
  }, [pathname, navigation])
}
