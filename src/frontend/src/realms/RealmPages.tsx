import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { errorMessage } from '../api/client'
import { exportUrl, useRealm, useRealms, useRealmSvg, type RealmRule, type RealmScope } from '../api/queries'
import type { Biome, Realm, RealmArea, RealmKind, RealmObjective } from '../api/types'
import { biomes, label, realmKinds, tileLabel } from '../api/types'
import { BottomSheet } from '../components/BottomSheet'
import { FilterBar } from '../components/FilterBar'
import { Pager } from '../components/Pager'
import { useListStart } from '../components/useListStart'
import { useMediaQuery } from '../components/useMediaQuery'
import { MapDetailsModal, type MobSpot } from '../maps/MapDetailsView'
import { usePlayerSelection } from '../player/playerContext'
import { useRole } from '../player/roleContext'
import { BackToRealms } from './BackToRealms'
import { MirrorBadge } from './MirrorBadge'
import { PromptDialog } from './PromptDialog'
import { RealmCard } from './RealmCard'
import { RealmBriefing } from './RealmBriefing'
import { RealmMirrors } from './RealmMirrors'
import { RealmObjectives } from './RealmObjectives'
import { readRealmList, writeRealmList, type RealmListFilters, type RealmListView } from './realmListAddress'
import { FeatureSymbol } from './FeatureSymbol'
import { symbolKey, symbolName } from './featureSymbols'
import { areaLabel, componentsLine, realmTitle, sourceOf } from './realmText'
import { SvgViewer } from './SvgViewer'

const realmsPageSize = 25

type Tab = { scope: RealmScope; label: string; empty: string }

/** The GM sees every realm, split by who opened it. A player sees their own: woven, held and completed (ADR 0012). */
const gmTabs: Tab[] = [
  { scope: 'all', label: 'All', empty: 'No realms yet.' },
  { scope: 'quick', label: 'Quick Weave', empty: 'No Quick Weaves yet.' },
  { scope: 'ritual', label: 'Player-made', empty: 'No player has woven a realm yet.' },
]
const playerTabs: Tab[] = [
  { scope: 'ritual', label: 'Woven', empty: 'You haven’t woven a realm yet.' },
  { scope: 'assigned', label: 'Assigned', empty: 'The GM hasn’t handed you a map yet.' },
  { scope: 'completed', label: 'Completed', empty: 'You haven’t completed an objective yet.' },
]

export function RealmsPage() {
  const { playerId } = usePlayerSelection()
  const { role } = useRole()
  const gm = role === 'gm'
  const tabs = gm ? gmTabs : playerTabs
  const scopes = tabs.map((t) => t.scope)

  // The tab, filters and page live in the address, not in state, so Back from a realm returns to the same list.
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const view = readRealmList(params, scopes)
  const { tab: scope, page, ...filters } = view
  const tab = tabs.find((t) => t.scope === scope) ?? tabs[0]

  // One visit to the page, however often its address changes. A new visit (the Realms link in the menu) starts the
  // search box afresh.
  const visit = (location.state as { visit?: string } | null)?.visit ?? location.key
  // Replaces the address instead of adding to the history, so Back leaves the list in one press.
  const show = (next: RealmListView) => setParams(writeRealmList(next, scopes), { replace: true, state: { visit } })
  // Another tab or filter shows another list, which starts at page 1.
  const filter = (change: RealmListFilters) => show({ ...view, ...change, page: 1 })

  const query = { scope, playerId: gm ? undefined : playerId, ...filters, q: filters.q?.trim() || undefined }
  const realms = useRealms({ ...query, page, pageSize: realmsPageSize }, gm || !!playerId)
  const result = realms.data
  const held = new Set(result?.heldMapIds)
  const filtered = Object.values(filters).some((v) => v !== undefined)

  // The page number belongs to one viewer's list: switching role or player starts theirs at page 1. So does a page
  // past the end, from an old address or a list that has shrunk.
  const viewer = gm ? 'gm' : playerId
  const lastViewer = useRef(viewer)
  const pastTheEnd = !!result && !realms.isPlaceholderData && page > 1 && result.items.length === 0
  useEffect(() => {
    const switched = lastViewer.current !== undefined && viewer !== undefined && lastViewer.current !== viewer
    if (viewer !== undefined) lastViewer.current = viewer
    if ((switched && page > 1) || pastTheEnd) show({ ...view, page: 1 })
  })

  const list = useRef<HTMLUListElement>(null)
  useListStart(list, JSON.stringify([query, page]))

  return (
    <section className="page-flow">
      <h1>Realms</h1>
      <div role="tablist" aria-label={gm ? 'Who opened them' : 'Your realms'} className="tabs">
        {tabs.map((t) => (
          <button key={t.scope} type="button" role="tab" aria-selected={t === tab} onClick={() => show({ ...view, tab: t.scope, page: 1 })}>
            {t.label}
          </button>
        ))}
      </div>
      <FilterBar
        active={[filters.kind, filters.biome, filters.mirror, filters.rule].filter((v) => v !== undefined).length}
        // Uncontrolled: the address updates a moment after a key press, and a controlled box would lose fast typing.
        search={<input key={visit} aria-label="Search realms" placeholder="Search map, components or seed" defaultValue={filters.q ?? ''} onChange={(e) => filter({ q: e.target.value })} />}
      >
        <select aria-label="Kind" value={filters.kind ?? ''} onChange={(e) => filter({ kind: (e.target.value || undefined) as RealmKind | undefined })}>
          <option value="">Any kind</option>
          {realmKinds.map((k) => (
            <option key={k} value={k}>
              {label(k)}
            </option>
          ))}
        </select>
        <select aria-label="Biome" value={filters.biome ?? ''} onChange={(e) => filter({ biome: (e.target.value || undefined) as Biome | undefined })}>
          <option value="">Any biome</option>
          {biomes.map((b) => (
            <option key={b} value={b}>
              {label(b)}
            </option>
          ))}
        </select>
        <select
          aria-label="Mirrors"
          value={filters.mirror === undefined ? '' : String(filters.mirror)}
          onChange={(e) => filter({ mirror: e.target.value === '' ? undefined : e.target.value === 'true' })}
        >
          <option value="">Mirrors and originals</option>
          <option value="true">Mirrors only</option>
          <option value="false">No mirrors</option>
        </select>
        <select aria-label="Map rules" value={filters.rule ?? ''} onChange={(e) => filter({ rule: (e.target.value || undefined) as RealmRule | undefined })}>
          <option value="">Any map rules</option>
          <option value="unique">Unique</option>
          <option value="mapRequired">Map required</option>
          <option value="noMirrors">No mirrors allowed</option>
        </select>
      </FilterBar>
      {!gm && !playerId && <p>Choose a player in the header.</p>}
      {realms.isError && <p className="error-text">{errorMessage(realms.error)}</p>}
      {result?.totalCount === 0 &&
        (filtered ? (
          <p>No realms match these filters.</p>
        ) : (
          <p>
            {tab.empty}{' '}
            {tab.scope === 'quick' || (gm && tab.scope === 'all') ? (
              <Link to="/weave/quick">Quick Weave</Link>
            ) : tab.scope === 'ritual' && !gm ? (
              <Link to="/weave/ritual">Perform a ritual</Link>
            ) : null}
          </p>
        ))}
      <ul ref={list} className="realm-cards">
        {result?.items.map((realm) => (
          <RealmCard
            key={realm.id}
            realm={realm}
            flags={result.mapFlags[realm.mapComponentId]}
            holdsMap={!gm && held.has(realm.mapComponentId)}
            gm={gm}
            from={{ realmList: location.search }}
          />
        ))}
      </ul>
      {result && result.totalCount > 0 && (
        <Pager page={result.page} pageSize={result.pageSize} totalCount={result.totalCount} noun="realms" onPage={(next) => show({ ...view, page: next })} />
      )}
    </section>
  )
}

/** The GM sees the whole realm; a player gets a briefing without the map's secrets (Milestone 8i, ADR 0012). */
export function RealmPage() {
  const { id = '' } = useParams()
  const { role } = useRole()
  return role === 'gm' ? <GmRealmPage id={id} /> : <RealmBriefing realmId={id} />
}

function GmRealmPage({ id }: { id: string }) {
  const realm = useRealm(id)

  if (realm.isPending) return <p className="muted">Loading realm…</p>
  if (realm.isError) {
    return (
      <section>
        <h1>Realm</h1>
        <p className="error-text">{errorMessage(realm.error)}</p>
        <BackToRealms>Back to realms</BackToRealms>
      </section>
    )
  }
  // Keyed, so following a link to another realm (a mirror, or its original) starts that page afresh.
  return <RealmView key={id} realm={realm.data} />
}

function RealmView({ realm }: { realm: Realm }) {
  const { summary, document } = realm
  const location = useLocation()
  const [areaId, setAreaId] = useState(summary.areas[0]?.id)
  const [highlight, setHighlight] = useState<string>()
  const [promptOpen, setPromptOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  // A mob placement chosen in Map details and shown on the map, until the GM goes back to it or moves on.
  const [jump, setJump] = useState<MobJump>()
  const [returnTo, setReturnTo] = useState<MobSpot>()
  const focusedJump = useRef<MobJump>(undefined)
  const detailsButton = useRef<HTMLButtonElement>(null)
  const [placementsOpen, setPlacementsOpen] = useState(true)
  const [sheetOpen, setSheetOpen] = useState(false)
  // Off by default: image generators add buildings on their own, and a GM may prefer to place them by hand. The switch
  // applies to the map and every export, so the prompt and downloads always match what the map shows.
  const [showStructures, setShowStructures] = useState(false)
  const hasStructures = document.areas.some((a) => a.events.some((e) => (e.structures?.length ?? 0) > 0))
  const view = { structures: showStructures }
  // On a phone the placements open in a bottom sheet over the map, which then gets the full width.
  const phone = useMediaQuery('(max-width: 767px)')
  const svg = useRealmSvg(summary.id, areaId, view)
  const area = document.areas.find((a) => a.id === areaId)
  const objectives = [...(summary.pinnedObjective ? [summary.pinnedObjective] : []), ...(document.objectives ?? []).filter((o) => o.key !== summary.pinnedObjective?.key)]
  const placements = area ? placementsOf(area, objectives) : []

  const selectArea = (id: string) => {
    setAreaId(id)
    setHighlight(undefined)
    setJump(undefined)
  }
  const pick = (id: string) => {
    setHighlight(highlight === id ? undefined : id)
    setJump(undefined)
  }
  const openDetails = (spot?: MobSpot) => {
    setJump(undefined)
    setReturnTo(spot)
    setDetailsOpen(true)
  }
  const showMob = (spot: MobSpot) => {
    setDetailsOpen(false)
    setAreaId(spot.placement.areaId)
    setHighlight(spot.placement.eventId)
    setJump({ id: spot.placement.eventId, spot })
  }

  return (
    <section>
      <p>
        <BackToRealms>← Realms</BackToRealms>
      </p>
      <h1 className="realm-heading">
        {realmTitle(summary)}
        {summary.isMirror && <MirrorBadge />}
      </h1>
      {summary.originalRealmId && (
        <p className="realm__original">
          A mirror of <Link to={`/realms/${summary.originalRealmId}`} state={location.state}>the original realm</Link>: same layout, rerolled encounters.
        </p>
      )}
      {summary.components && <p>{componentsLine(summary.components)}</p>}
      <div className="actions">
        <button ref={detailsButton} type="button" onClick={() => openDetails()}>
          Map details
        </button>
        {!summary.isMirror && <RealmMirrors original={summary} name={realmTitle(summary)} />}
      </div>
      {detailsOpen && (
        <MapDetailsModal
          mapId={summary.mapComponentId}
          name={summary.components?.mapName ?? realmTitle(summary)}
          fromRealm={realm}
          onShowMob={showMob}
          returnTo={returnTo}
          onClose={() => setDetailsOpen(false)}
        />
      )}
      <p className="visually-hidden" role="status">
        {jump && `Showing ${spotName(jump.spot)}, ${areaLabel(jump.spot.placement.areaKind, jump.spot.placement.floorNumber)}, on the map.`}
      </p>
      <p className="muted">
        {label(summary.kind)} · Seed {summary.seed} · {summary.width}×{summary.height} · threat {summary.threat}
        {summary.dangerModifier > 0 && ` (mismatch danger +${summary.dangerModifier})`} · generator {summary.generatorVersion}
      </p>
      <p className="muted">
        {sourceOf(summary)} · {new Date(summary.createdAt).toLocaleString()}
      </p>

      <RealmObjectives
        realm={realm}
        highlighted={highlight ? `${areaId}/${highlight}` : undefined}
        onShow={(objective) => {
          if (!objective.eventId) return
          if (objective.areaId) setAreaId(objective.areaId)
          setHighlight(objective.eventId)
          setJump(undefined)
        }}
      />

      {summary.areas.length > 1 && (
        <div role="tablist" aria-label="Areas" className="tabs">
          {summary.areas.map((a) => (
            <button key={a.id} role="tab" type="button" aria-selected={a.id === areaId} onClick={() => selectArea(a.id)}>
              {areaLabel(a.kind, a.floorNumber)}
            </button>
          ))}
        </div>
      )}

      <div className={placementsOpen && !phone ? 'realm' : 'realm realm--wide'}>
        <div className="realm__map">
          {svg.isPending && <p className="muted">Drawing the map…</p>}
          {svg.isError && <p className="error-text">{errorMessage(svg.error)}</p>}
          {svg.data && (
            <SvgViewer
              svg={svg.data}
              highlight={highlight}
              target={jump}
              overlay={
                jump && (
                  <BackToDetails
                    jump={jump}
                    focusedRef={focusedJump}
                    onBack={() => {
                      // Closing the details later returns focus to what had it when they opened, and this button is about to go.
                      // It scrolls into view too, behind the details, so the focus can be seen once they close.
                      detailsButton.current?.focus()
                      openDetails(jump.spot)
                    }}
                  />
                )
              }
              tools={
                phone ? (
                  <button type="button" aria-haspopup="dialog" aria-expanded={sheetOpen} onClick={() => setSheetOpen(true)}>
                    Placements
                  </button>
                ) : (
                  !placementsOpen && (
                    <button type="button" aria-expanded={false} aria-controls="placements" onClick={() => setPlacementsOpen(true)} title="Show placements">
                      <PanelIcon open={false} />
                      Placements
                    </button>
                  )
                )
              }
            />
          )}
          <div className="actions">
            {hasStructures && (
              <label className="checkbox switch" title="Settlement buildings on the map and in the downloads, image prompt, placement sheet and JSON">
                Show structures
                <input type="checkbox" role="switch" checked={showStructures} onChange={(e) => setShowStructures(e.target.checked)} />
              </label>
            )}
            <a className="button" href={exportUrl(summary.id, 'svg', areaId, view)} download>
              Download SVG
            </a>
            <button type="button" onClick={() => setPromptOpen(true)}>
              Image prompt
            </button>
            <a className="button" href={exportUrl(summary.id, 'md', undefined, view)} download>
              Placement sheet (Markdown)
            </a>
            <a className="button" href={exportUrl(summary.id, 'json', undefined, view)} download>
              JSON
            </a>
          </div>
          {promptOpen && <PromptDialog realmId={summary.id} areaId={areaId} structures={showStructures} onClose={() => setPromptOpen(false)} />}
        </div>

        {phone ? (
          <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} label="Placements" title="Placements">
            <p className="muted">Tap one to highlight it on the map.</p>
            <PlacementList
              placements={placements}
              highlight={highlight}
              onPick={(id) => {
                pick(id)
                setSheetOpen(false)
              }}
            />
          </BottomSheet>
        ) : (
          <aside className="placements" aria-label="Placements" id="placements" hidden={!placementsOpen}>
            <div className="placements__header">
              <button
                type="button"
                className="icon-button placements__toggle"
                aria-expanded
                aria-controls="placements"
                aria-label="Hide placements"
                title="Hide placements so the map can use the full width"
                onClick={() => setPlacementsOpen(false)}
              >
                <PanelIcon open />
              </button>
              <h2>Placements</h2>
            </div>
            <p className="muted">Click one to highlight it on the map.</p>
            <PlacementList placements={placements} highlight={highlight} onPick={pick} />
          </aside>
        )}
      </div>
    </section>
  )
}

/** A mob placement being shown on the map. `id` is its event, for the viewer to centre. */
interface MobJump {
  id: string
  spot: MobSpot
}

function spotName({ placement }: MobSpot): string {
  return `${placement.eventId} ${placement.eventName}`
}

/**
 * Over the map after a jump from Map details: returns to the row it came from. It takes the focus and brings the map into
 * view once per jump, which `focusedRef` remembers: the viewer remounts whenever the map is redrawn, and by then the GM may
 * be using something else.
 */
function BackToDetails({ jump, focusedRef, onBack }: { jump: MobJump; focusedRef: RefObject<MobJump | undefined>; onBack: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (focusedRef.current === jump) return
    focusedRef.current = jump
    button.current?.focus({ preventScroll: true })
    button.current?.closest('.svg-viewer')?.scrollIntoView?.({ block: 'center' })
  }, [jump, focusedRef])
  return (
    <button ref={button} type="button" className="back-chip" onClick={onBack}>
      <span aria-hidden="true">‹</span>
      <span className="back-chip__to">Back to Map details</span>{' '}
      <small>{spotName(jump.spot)}</small>
    </button>
  )
}

/** The placements of one area: click one to highlight it on the map (again to clear it). */
function PlacementList({ placements, highlight, onPick }: { placements: Placement[]; highlight: string | undefined; onPick: (id: string) => void }) {
  return (
    <ul className="placements__list">
      {placements.map((p) => (
        <li key={p.id} className={p.isEntry ? 'placements__entry' : undefined}>
          <button type="button" aria-pressed={highlight === p.id} onClick={() => onPick(p.id)}>
            {p.symbol ? <FeatureSymbol symbol={p.symbol} /> : <strong>{p.id}</strong>} {p.name}{' '}
            <span className="muted">{p.symbol && p.symbol !== 'spawn' ? `${p.id} · ${p.location}` : p.location}</span>
            {p.objective && <span className="badge badge--ok" title={`Objective: ${p.objective}`}>Objective</span>}
          </button>
          {p.detail && <span className="placements__mobs">{p.detail}</span>}
          {p.structures && p.structures.length > 0 && (
            <ul className="placements__structures" aria-label={`Structures in ${p.id}`}>
              {p.structures.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  )
}

/**
 * The placements panel's toggle, like the header's rail pin: a bar for the panel's edge (on the right, where the panel
 * sits) and an arrow. Open, the arrow points at the bar (tuck it away); closed, away from it (bring it out).
 */
function PanelIcon({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 5v14" />
      <path d={open ? 'M4 12h10M10 8l4 4-4 4' : 'M14 12H4M8 8l-4 4 4 4'} />
    </svg>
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
