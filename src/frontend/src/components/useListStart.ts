import { useEffect, useRef, type RefObject } from 'react'

/**
 * For a list that flows down the page: when `resetKey` changes (a new page or filter) and the list's top has scrolled
 * off the screen, goes back to it. Never on the first render, when Back may have just returned to a place further down.
 */
export function useListStart(list: RefObject<HTMLElement | null>, resetKey: string) {
  const shown = useRef(resetKey)

  useEffect(() => {
    if (shown.current === resetKey) return
    shown.current = resetKey
    const top = list.current?.getBoundingClientRect().top ?? 0
    if (top < 0) list.current?.scrollIntoView?.({ block: 'start' })
  }, [list, resetKey])
}
