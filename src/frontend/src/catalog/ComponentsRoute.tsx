import { useRole } from '../player/roleContext'
import { ComponentsPage } from './ComponentsPage'
import { PlayerComponentsPage } from './PlayerComponentsPage'

/** The GM gets the full catalog to manage; a player gets a read-only view of what the GM shares (ADR 0012). */
export function ComponentsRoute() {
  const { role } = useRole()
  return role === 'gm' ? <ComponentsPage /> : <PlayerComponentsPage />
}
