import { Link, useLocation } from 'react-router'
import { realmListPath, toggledGroups } from './realmListAddress'

/** A realm page's link to the Realms page: the same tab, filters, page and open mirrors it was opened from. */
export function BackToRealms({ children }: { children: string }) {
  const { state } = useLocation()
  return (
    <Link to={realmListPath(state)} state={{ toggledGroups: toggledGroups(state) }}>
      {children}
    </Link>
  )
}
