import type { ReactNode } from 'react'
import type { RealmArea, RealmObjective, RealmSummary } from '../api/types'
import { label, tileLabel } from '../api/types'
import { useTakesFocus } from '../components/useTakesFocus'
import { FeatureSymbol } from './FeatureSymbol'
import { symbolKey, symbolName } from './featureSymbols'
import { PinTag } from './PinTag'
import { areaLabel, objectivePlace } from './realmText'

/** Somewhere the Key can go: an event or feature in the area shown, or one with an objective, wherever it is. */
export interface KeyPick {
  /** The row it came from, to return to. */
  row: string
  areaId?: string
  /** The event or feature. Undefined for the whole map. */
  id?: string
  name: string
}

interface KeyPanelProps {
  summary: RealmSummary
  objectives: RealmObjective[]
  area: RealmArea | undefined
  /** The event or feature highlighted on the map. */
  highlight: string | undefined
  onPick: (pick: KeyPick) => void
  /** The row a way back returns to: it takes the focus. */
  returnTo?: string
}

/** GM: finds things on the map. The realm's objectives first, then what's in the area shown. Choosing one goes to it. */
export function KeyPanel({ summary, objectives, area, highlight, onPick, returnTo }: KeyPanelProps) {
  return (
    <div className="key-panel">
      {objectives.length > 0 && (
        <>
          <h3>Objectives</h3>
          <ul className="pick-list" aria-label="Objectives">
            {objectives.map((o) => {
              const row = `objective/${o.key}`
              return (
                <li key={o.key}>
                  <PickRow
                    shown={!!o.eventId && o.areaId === area?.id && o.eventId === highlight}
                    takesFocus={row === returnTo}
                    onPick={() =>
                      onPick(o.eventId ? { row, areaId: o.areaId ?? undefined, id: o.eventId, name: `${o.eventId} ${o.eventName ?? o.title}` } : { row, name: 'the whole map' })
                    }
                  >
                    <strong className="pick__id">{o.eventId}</strong>{' '}
                    <span>
                      {o.title} {o.key === summary.pinnedObjective?.key && <PinTag />}
                    </span>{' '}
                    <small>{objectivePlace(o, summary)}</small>
                  </PickRow>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {area && (
        <>
          <h3>{areaLabel(area.kind, area.floorNumber)}</h3>
          <ul className="pick-list" aria-label={areaLabel(area.kind, area.floorNumber)}>
            {placementsOf(area, objectives).map((p) => {
              const row = `${area.id}/${p.id}`
              return (
                <li key={p.id}>
                  <PickRow
                    shown={p.id === highlight}
                    takesFocus={row === returnTo}
                    onPick={() => onPick({ row, areaId: area.id, id: p.id, name: p.symbol === 'spawn' ? p.name : `${p.id} ${p.name}` })}
                  >
                    {p.symbol ? <FeatureSymbol symbol={p.symbol} /> : <strong className="pick__id">{p.id}</strong>}{' '}
                    <span>
                      {p.name}{' '}
                      {p.objective && (
                        <span className="badge badge--ok" title={`Objective: ${p.objective}`}>
                          Objective
                        </span>
                      )}
                    </span>{' '}
                    <small>{p.symbol && p.symbol !== 'spawn' ? `${p.id} · ${p.location}` : p.location}</small>
                  </PickRow>
                  {p.detail && <p className="key-panel__detail">{p.detail}</p>}
                  {p.structures && p.structures.length > 0 && (
                    <ul className="key-panel__structures" aria-label={`Structures in ${p.id}`}>
                      {p.structures.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}

function PickRow({ shown, takesFocus, onPick, children }: { shown: boolean; takesFocus: boolean; onPick: () => void; children: ReactNode }) {
  const button = useTakesFocus(takesFocus)
  return (
    <button ref={button} type="button" className="pick" aria-current={shown || undefined} onClick={onPick}>
      {children}
    </button>
  )
}

interface Placement {
  id: string
  /** The picture the map marks it with, shown in place of the id. Events have none: the map labels them by id. */
  symbol?: string
  name: string
  location: string
  detail?: string
  /** Buildings inside a settlement, one line per kind: "Den mound ×3: B1 C3, B4 D5:E6, B7 F2". */
  structures?: string[]
  /** Where the party enters the area: the spawn, a dungeon entrance, the way up, or the host structure. */
  isEntry: boolean
  /** The objective this event carries, if any (GM only). */
  objective?: string
}

const entryFeatures = new Set(['dungeonEntrance', 'stairsUp'])

type PlacedStructure = NonNullable<RealmArea['events'][number]['structures']>[number]

/** One line per kind of building, in order of first appearance, with a count and where each one stands. */
function structureLines(structures: PlacedStructure[]): string[] {
  const groups = new Map<string, PlacedStructure[]>()
  for (const b of structures) {
    const name = `${b.name}${b.ruined ? ' (ruined)' : ''}`
    groups.set(name, [...(groups.get(name) ?? []), b])
  }
  return [...groups].map(([name, list]) => `${name}${list.length > 1 ? ` ×${list.length}` : ''}: ${list.map((b) => `${b.id} ${b.location ?? ''}`.trim()).join(', ')}`)
}

/** Events and features for the placements list, with the ways in first so they're easy to find. */
function placementsOf(area: RealmArea, objectives: RealmObjective[]): Placement[] {
  const spawn: Placement[] = area.spawn
    ? [{ id: 'S', symbol: 'spawn', name: symbolName('spawn'), location: tileLabel(area.spawn.x ?? 0, area.spawn.y ?? 0), isEntry: true }]
    : []
  const events: Placement[] = area.events.map((e) => {
    const mobs = e.mobs && e.mobs.length > 0 ? e.mobs.map((m) => `${m.count}× ${m.name}`).join(', ') : undefined
    const detail = [e.population ? label(e.population) : undefined, e.wealth ? label(e.wealth) : undefined, mobs].filter(Boolean).join(' · ')
    const objective = objectives.find((o) => o.eventId === e.id && o.areaId === area.id)
    return {
      id: e.id,
      name: e.name,
      location: e.location ?? '',
      detail: detail || undefined,
      structures: structureLines(e.structures ?? []),
      isEntry: e.category === 'structure',
      objective: objective?.title,
    }
  })
  const features: Placement[] = (area.features ?? []).map((f) => {
    const symbol = symbolKey(f.kind, area.kind)
    return {
      id: f.id,
      symbol,
      name: symbolName(symbol),
      location: f.location ?? '',
      detail: f.description,
      isEntry: entryFeatures.has(f.kind),
    }
  })
  const all = [...events, ...features]
  return [...spawn, ...all.filter((p) => p.isEntry), ...all.filter((p) => !p.isEntry)]
}
