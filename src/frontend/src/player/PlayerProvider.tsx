import { useState, type ReactNode } from 'react'
import { useDemoStatus, usePlayers } from '../api/queries'
import { loadPlayerId, PlayerContext, savePlayerId } from './playerContext'

/**
 * Remembers the chosen player, and falls back to the first player when there's no (valid) choice. In the public demo
 * the player is always the visitor's own (ADR 0015): there's no choosing, and the API would refuse any other.
 */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState<string | undefined>(loadPlayerId)
  const demo = useDemoStatus()
  const players = usePlayers()

  const setPlayerId = (id: string | undefined) => {
    savePlayerId(id)
    setChosen(id)
  }

  if (demo.data?.enabled) {
    return <PlayerContext.Provider value={{ playerId: demo.data.playerId ?? undefined, setPlayerId: () => undefined }}>{children}</PlayerContext.Provider>
  }

  // Until the demo question is answered there's no player, so a visitor's first requests can't name someone else's.
  // Answered once is enough: a failed answer is refetched when another component asks, and going back to no player
  // then would unmount that component and start the loop again.
  const list = players.data
  const remembered = list && list.length > 0 && !list.some((p) => p.id === chosen) ? list[0].id : chosen
  const playerId = demo.isFetched ? remembered : undefined

  return <PlayerContext.Provider value={{ playerId, setPlayerId }}>{children}</PlayerContext.Provider>
}
