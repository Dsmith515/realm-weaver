import { useState } from 'react'
import { useCompleteRun, useHandOutMap } from '../api/queries'
import type { RealmSummary, RosterPlayer } from '../api/types'

/**
 * A completion being filled in: who ran the realm, whether they get the map, and how the last one went. The realm page
 * holds it, not the form, so it outlives the form: the GM can go and look at the map (which closes a phone's sheet),
 * swap to the Key or open another objective, and find it as they left it.
 */
export function useCompletionDraft(summary: RealmSummary) {
  const [search, setSearch] = useState('')
  const [all, setAll] = useState(false)
  const [page, setPage] = useState(1)
  /** Undefined until the GM changes the selection: the form then starts from the weaver. */
  const [picked, setPicked] = useState<Map<string, RosterPlayer> | undefined>()
  const [giveMap, setGiveMap] = useState(true)
  const [keeper, setKeeper] = useState('')
  // Names of the players just submitted, for the result banners (the selection resets afterwards).
  const [submittedNames, setSubmittedNames] = useState(new Map<string, string>())
  const complete = useCompleteRun(summary.id)
  const handOut = useHandOutMap(summary.mapComponentId)
  const busy = complete.isPending || handOut.isPending

  /** Drops the last result, unless one is still on its way: forgetting that would let it be sent twice. */
  const clearResults = () => {
    if (busy) return
    complete.reset()
    handOut.reset()
  }

  return {
    search, setSearch, all, setAll, page, setPage, picked, setPicked, giveMap, setGiveMap, keeper, setKeeper,
    submittedNames, setSubmittedNames, complete, handOut, busy, clearResults,
  }
}

export type CompletionDraft = ReturnType<typeof useCompletionDraft>
