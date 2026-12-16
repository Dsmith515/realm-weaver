import { Link, useLocation } from 'react-router'
import { realmListPath } from './realmListAddress'

/** A realm page's link to the Realms page: the same tab, filters and page it was opened from. */
export function BackToRealms({ children }: { children: string }) {
  return <Link to={realmListPath(useLocation().state)}>{children}</Link>
}
