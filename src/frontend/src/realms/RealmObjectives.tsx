import { useId, useState, type ReactNode } from 'react'
import { useCompletions } from '../api/queries'
import type { Realm, RealmObjective } from '../api/types'
import { HelpToggle } from '../components/HelpToggle'
import { CompleteRealmCard, PlayerCompletion } from './CompleteRealmCard'
import { ObjectivesPanel } from './ObjectivesPanel'

interface Props {
  realm: Realm
  onShow: (objective: RealmObjective) => void
  highlighted?: string
}

/**
 * Everything about a realm's objectives in one collapsible region: the list and the GM pin, completing an objective
 * (or just handing out the map), and who has completed it. Each part folds on its own. The region starts folded, so
 * the map is near the top of the page, and opens on the objective list.
 */
export function RealmObjectives({ realm, onShow, highlighted }: Props) {
  const counts = useCompletionCounts(realm.summary.id)
  return (
    <section className="card realm-objectives" aria-label="Objectives">
      <details className="fold fold--top">
        <summary>
          <h2>Objectives</h2>
        </summary>
        <div className="fold__body">
          <Fold title="Objective list" help="Any of these can be completed, by any party, as often as the realm is run." open>
            <ObjectivesPanel realm={realm} onShow={onShow} highlighted={highlighted} />
          </Fold>
          <Fold title="Complete an objective (GM)" help="Tick the players who ran the realm, then complete an objective for them, or just assign the map. Any party can complete this realm again later.">
            <CompleteRealmCard key={realm.summary.id} realm={realm} />
          </Fold>
          <Fold title="Player completion" note={counts}>
            <PlayerCompletion summary={realm.summary} />
          </Fold>
        </div>
      </details>
    </section>
  )
}

function Fold({ title, note, open, children, help }: { title: string; note?: string; open?: boolean; children: ReactNode; help?: string }) {
  const [helpOpen, setHelpOpen] = useState(false)
  const helpId = useId()
  return (
    <details open={open} className="fold">
      <summary>
        <h3>
          {title}
          {help && <HelpToggle topic={title} text={help} open={helpOpen} onToggle={() => {setHelpOpen((wasOpen) => !wasOpen)}} controls={helpId} />}
          {/* The space sits outside the span: an accessible name drops a span's leading space ("completion(2 players"). */}
          {note && ' '}
          {note && <span className="muted fold__note">({note})</span>}
        </h3>
      </summary>
      <div className="fold__body">
        {help && (
          <p id={helpId} className="fold__help" hidden={!helpOpen}>
            {help}
          </p>
        )}
        {children}
      </div>
    </details>
  )
}

/** "(2 players, 3 completions)" for the Player completion heading, once loaded. */
function useCompletionCounts(realmId: string) {
  const data = useCompletions(realmId).data?.pages[0]
  if (!data || data.totalCount === 0) return undefined
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  return `${plural(data.players.length, 'player')}, ${plural(data.totalCount, 'completion')}`
}
