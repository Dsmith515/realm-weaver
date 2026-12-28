import { useEffect, useRef } from 'react'

/** A ref for a button that takes the focus when `takes` turns true: the row a way back returns to. */
export function useTakesFocus(takes: boolean) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (takes) button.current?.focus()
  }, [takes])
  return button
}
