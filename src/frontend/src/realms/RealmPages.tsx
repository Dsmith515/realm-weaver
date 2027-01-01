import { useEffect, useRef } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { errorMessage } from '../api/client'
import { useRealm, useRealmGroups, type RealmRule, type RealmScope } from '../api/queries'
import type { Biome, RealmKind } from '../api/types'
import { biomes, label, realmKinds } from '../api/types'
import { FilterBar } from '../components/FilterBar'
import { Pager } from '../components/Pager'
import { useListStart } from '../components/useListStart'
import { usePlayerSelection } from '../player/playerContext'
import { useRole } from '../player/roleContext'
import { BackToRealms } from './BackToRealms'
import { RealmCard } from './RealmCard'
import { RealmBriefing } from './RealmBriefing'
import { RealmView } from './RealmView'
import { RealmMirrorGroup } from './RealmMirrorGroup'
import { readRealmList, toggledGroups, writeRealmList, type RealmListFilters, type RealmListView } from './realmListAddress'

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
  // A group of mirrors starts folded, unless only its mirrors match: folded, it would hide what was searched for. The
  // ones toggled by hand are kept in the history entry, so Back from a mirror finds its list open, at the same place.
  const toggled = toggledGroups(location.state)
  const toggle = (id: string) =>
    setParams(params, { replace: true, state: { visit, toggledGroups: toggled.includes(id) ? toggled.filter((t) => t !== id) : [...toggled, id] } })
  const from = { realmList: location.search, toggledGroups: toggled }
  // Another tab or filter shows another list, which starts at page 1.
  const filter = (change: RealmListFilters) => show({ ...view, ...change, page: 1 })

  const query = { scope, playerId: gm ? undefined : playerId, ...filters, q: filters.q?.trim() || undefined }
  const hasViewer = gm || !!playerId
  const realms = useRealmGroups({ ...query, page, pageSize: realmsPageSize }, hasViewer)
  // With no player chosen, the query is the GM's Player-made one, which may be cached. Not asking doesn't hide that.
  const result = hasViewer ? realms.data : undefined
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
        {result?.items.map((group) => (
          <RealmCard
            key={group.realm.id}
            realm={group.realm}
            flags={result.mapFlags[group.realm.mapComponentId]}
            holdsMap={!gm && held.has(group.realm.mapComponentId)}
            gm={gm}
            from={from}
          >
            {group.matchingMirrorCount > 0 && (
              <RealmMirrorGroup group={group} open={group.matches === toggled.includes(group.realm.id)} onToggle={() => toggle(group.realm.id)} from={from} />
            )}
          </RealmCard>
        ))}
      </ul>
      {result && result.totalCount > 0 && (
        <Pager page={result.page} pageSize={result.pageSize} totalCount={result.totalCount} noun={counted(result)} onPage={(next) => show({ ...view, page: next })} />
      )}
    </section>
  )
}

/** After the pager's count: "realms, with 13 mirrors". */
function counted({ totalCount, mirrorCount }: { totalCount: number; mirrorCount: number }) {
  const realms = totalCount === 1 ? 'realm' : 'realms'
  return mirrorCount === 0 ? realms : `${realms}, with ${mirrorCount} ${mirrorCount === 1 ? 'mirror' : 'mirrors'}`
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
