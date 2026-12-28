import { useId, useState } from 'react'
import { errorMessage } from '../api/client'
import { useCompletions, useObjectiveCandidates, usePinObjective } from '../api/queries'
import type { RealmObjective, RealmSummary } from '../api/types'
import { HelpToggle } from '../components/HelpToggle'
import { useTakesFocus } from '../components/useTakesFocus'
import { CompleteRealmCard, PlayerCompletion } from './CompleteRealmCard'
import type { CompletionDraft } from './completionDraft'
import { PinTag } from './PinTag'
import { objectivePlace } from './realmText'

interface Props {
  summary: RealmSummary
  /** The GM's pin first, then the rolled ones. */
  objectives: RealmObjective[]
  draft: CompletionDraft
  /** The key of the objective whose form is open. */
  openKey: string | undefined
  onOpen: (objective: RealmObjective | undefined) => void
  /** Goes to the objective's event on the map, or shows the whole map for one about the whole realm. */
  onShow: (objective: RealmObjective) => void
  /** The key of the row a way back returns to: it takes the focus. */
  returnTo?: string
}

/**
 * GM: the realm's goals, each opening its completion form in place, with who has completed what at the foot. A GM can
 * pin any candidate objective; the pin lives on the realm, never on the map.
 */
export function ObjectivesPanel({ summary, objectives, draft, openKey, onOpen, onShow, returnTo }: Props) {
  const pinned = summary.pinnedObjective ?? undefined
  const [choosing, setChoosing] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const helpId = useId()
  const pin = usePinObjective(summary.id)
  const history = useCompletions(summary.id).data?.pages[0]

  return (
    <div className="objectives">
      {objectives.length === 0 ? (
        <p className="muted">This realm was woven before objectives existed (generator {summary.generatorVersion}). A GM can still pin one.</p>
      ) : (
        <div className="muted">
          Choose one to complete it for a party.
          <HelpToggle topic="Objectives" text={help} open={helpOpen} onToggle={() => setHelpOpen(!helpOpen)} controls={helpId} />
        </div>
      )}
      <p id={helpId} className="fold__help" hidden={!helpOpen}>
        {help}
      </p>
      {summary.isMirror && (
        <p className="objectives__mirror">This is a mirror, so its objectives were rolled for this weave and may differ from the recorded map's.</p>
      )}

      {objectives.length > 0 && (
        <ul className="pick-list" aria-label="Objectives">
          {objectives.map((o) => {
            const open = o.key === openKey
            return (
              <li key={o.key}>
                <ObjectiveRow
                  summary={summary}
                  objective={o}
                  pinned={o.key === pinned?.key}
                  completions={history && (history.objectiveCounts[o.key] ?? 0)}
                  open={open}
                  onToggle={() => onOpen(open ? undefined : o)}
                  takesFocus={o.key === returnTo}
                />
                {open && (
                  <div className="objectives__form">
                    <button type="button" className="link-button objectives__show" onClick={() => onShow(o)}>
                      <PlaceIcon whole={!o.eventId} />
                      {o.eventId ? 'Show on map' : 'Show the whole map'}
                    </button>
                    <CompleteRealmCard summary={summary} objective={o} draft={draft} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {choosing ? (
        <PinChooser
          realmId={summary.id}
          current={pinned?.key}
          busy={pin.isPending}
          onPin={(key) => pin.mutate(key, { onSuccess: () => setChoosing(false) })}
          onCancel={() => setChoosing(false)}
        />
      ) : (
        <div className="actions">
          <button type="button" className="button--quiet" onClick={() => setChoosing(true)}>
            {pinned ? 'Pin a different objective…' : 'Pin an objective (GM)…'}
          </button>
          {pinned && (
            <button type="button" className="button--quiet" onClick={() => pin.mutate(null)} disabled={pin.isPending}>
              Unpin
            </button>
          )}
        </div>
      )}
      {pin.isError && <p className="error-text">{errorMessage(pin.error)}</p>}

      <details className="fold objectives__history">
        <summary>
          <h3>
            Player completion
            {/* The space sits outside the span: an accessible name drops a span's leading space. */}
            {history && history.totalCount > 0 && ' '}
            {history && history.totalCount > 0 && (
              <span className="muted fold__note">
                ({counted(history.playerCount, 'player')}, {counted(history.totalCount, 'completion')})
              </span>
            )}
          </h3>
        </summary>
        <div className="fold__body">
          <PlayerCompletion summary={summary} />
        </div>
      </details>
    </div>
  )
}

const help =
  'Any of these can be completed, by any party, as often as the realm is run. Tick the players who ran it, then complete it for them, or just assign the map.'

const counted = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

interface RowProps {
  summary: RealmSummary
  objective: RealmObjective
  pinned: boolean
  /** Undefined while they load. */
  completions: number | undefined
  open: boolean
  onToggle: () => void
  takesFocus: boolean
}

function ObjectiveRow({ summary, objective, pinned, completions, open, onToggle, takesFocus }: RowProps) {
  const button = useTakesFocus(takesFocus)
  return (
    <button ref={button} type="button" className="pick pick--opens" aria-expanded={open} onClick={onToggle} title={objective.description}>
      <strong className="pick__id">{objective.eventId}</strong>{' '}
      <span>
        {objective.title} {pinned && <PinTag />}
      </span>{' '}
      <span className="pick__chevron" aria-hidden="true">
        ›
      </span>
      <small>{objectivePlace(objective, summary)}</small>{' '}
      {completions !== undefined && <small className="pick__state">{completions > 0 ? `Completed ×${completions}` : 'No completions yet'}</small>}
    </button>
  )
}

/** A location pin, or a frame for the whole map. */
function PlaceIcon({ whole }: { whole: boolean }) {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {whole ? (
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      ) : (
        <>
          <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
          <circle cx="12" cy="9.5" r="2.5" />
        </>
      )}
    </svg>
  )
}

function PinChooser({ realmId, current, busy, onPin, onCancel }: { realmId: string; current?: string; busy: boolean; onPin: (key: string) => void; onCancel: () => void }) {
  const candidates = useObjectiveCandidates(realmId, true)
  const [key, setKey] = useState(current ?? '')

  if (candidates.isPending) return <p className="muted">Loading objectives…</p>
  if (candidates.isError) return <p className="error-text">{errorMessage(candidates.error)}</p>

  return (
    <form
      className="objectives__chooser"
      aria-label="Pin an objective"
      onSubmit={(e) => {
        e.preventDefault()
        if (key) onPin(key)
      }}
    >
      <label className="field__label">
        <span>Objective to pin</span>
        <select value={key} onChange={(e) => setKey(e.target.value)}>
          <option value="">Choose…</option>
          {candidates.data.map((c) => (
            <option key={c.key} value={c.key}>
              {c.id !== 'P' ? `${c.id} · ` : ''}
              {c.title} ({c.eventId ? `${c.eventName}, ${c.location}` : 'Whole realm'})
            </option>
          ))}
        </select>
      </label>
      <div className="actions">
        <button type="submit" className="button--primary" disabled={!key || key === current || busy}>
          Pin
        </button>
        <button type="button" className="button--quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
