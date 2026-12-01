import { useSyncExternalStore } from 'react'

/**
 * Whether a CSS media query matches now, kept up to date as the window changes. False where matchMedia is missing
 * (the test environment), which is the wide layout.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia?.(query)
      list?.addEventListener('change', onChange)
      return () => list?.removeEventListener('change', onChange)
    },
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  )
}
