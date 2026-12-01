import { useId, useState, type ReactNode } from 'react'

interface FilterBarProps {
  /** Always shown: usually the search box. */
  search: ReactNode
  /** The filters that fold away on a phone. */
  children: ReactNode
  /** How many of the folded filters are set, so a closed bar still says something is narrowing the list. */
  active?: number
  /** Always shown, after the filters (for example a "New component" button). */
  actions?: ReactNode
}

/**
 * A page's search and filters. On wide screens everything sits in one wrapping row. On a phone only the search and a
 * Filters button show; the button opens the rest, so the list below gets the room (pages.css).
 */
export function FilterBar({ search, children, active = 0, actions }: FilterBarProps) {
  const [open, setOpen] = useState(false)
  const id = useId()

  return (
    <div className={`filters${open ? ' filters--open' : ''}`} role="search">
      {search}
      <button type="button" className="filters__toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 6h16M7 12h10M10 18h4" />
        </svg>
        Filters{active > 0 && ` (${active})`}
      </button>
      <div id={id} className="filters__more">
        {children}
      </div>
      {actions}
    </div>
  )
}
