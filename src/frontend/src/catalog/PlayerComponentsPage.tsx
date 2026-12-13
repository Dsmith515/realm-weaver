import { useState } from 'react'
import { ApiError, errorMessage } from '../api/client'
import { useMirrorCounts, usePlayerCatalog, type ComponentSort, type PlayerCatalogFilter } from '../api/queries'
import type { PlayerCatalogItem } from '../api/types'
import { biomes, componentTypes, label, rarities } from '../api/types'
import { FilterBar } from '../components/FilterBar'
import { KindLabel } from '../components/KindLabel'
import { Pager } from '../components/Pager'
import { RarityDot } from '../components/RarityDot'
import { ScrollRegion } from '../components/ScrollRegion'
import { MapRuleTags } from '../maps/MapRuleTags'
import { usePlayerSelection } from '../player/playerContext'
import { mobTypes } from './describe'

const pageSize = 50

/** Every column but Details sorts; Details is a summary written per type, so it has no single order. */
const columns: { label: string; sort?: ComponentSort }[] = [
  { label: 'Name', sort: 'name' },
  { label: 'Type', sort: 'type' },
  { label: 'Rarity', sort: 'rarity' },
  { label: 'Rank', sort: 'rank' },
  { label: 'Details' },
]

/**
 * The catalog as a player sees it: read-only, and only as much as the GM shares (what they've held, or everything).
 * No editing, assigning or archiving, and a map shows its shape and rules but not its seed or objectives.
 */
export function PlayerComponentsPage() {
  const { playerId } = usePlayerSelection()
  const [chosen, setFilter] = useState<PlayerCatalogFilter>({ page: 1, pageSize })
  // The page belongs to the player it was chosen for. Another player's catalog starts at page 1, keeping the filters,
  // without an effect to reset it (like the Realms list).
  const [pagedFor, setPagedFor] = useState(playerId)
  const filter = pagedFor === playerId ? chosen : { ...chosen, page: 1 }
  const catalog = usePlayerCatalog(playerId, filter)
  const show = (next: PlayerCatalogFilter) => {
    setFilter(next)
    setPagedFor(playerId)
  }
  const change = (next: Partial<PlayerCatalogFilter>) => show({ ...filter, ...next, page: 1 })
  const result = catalog.data
  const mirrors = useMirrorCounts(result?.items.filter((c) => c.type === 'map').map((c) => c.id) ?? []).data
  const hidden = catalog.error instanceof ApiError && catalog.error.status === 403
  const sort = filter.sort ?? 'name'
  // Clicking the sorted column flips it; another column sorts ascending. Like the GM's catalog.
  const sortBy = (column: ComponentSort) => change({ sort: column, desc: column === sort ? !filter.desc : undefined })

  return (
    <section className="page-fill">
      <h1>Components</h1>
      {!playerId && <p>Choose a player in the header.</p>}
      {hidden ? (
        <p>The GM hasn’t shared the component catalog with players.</p>
      ) : (
        <>
          {result && (
            <p className="muted">
              {result.view === 'all' ? 'The whole catalog, read-only.' : 'Everything you hold or have held, read-only.'}
            </p>
          )}
          <FilterBar
            active={[filter.type, filter.rarity, filter.biome].filter(Boolean).length}
            search={<input aria-label="Search components" placeholder="Search" value={filter.search ?? ''} onChange={(e) => change({ search: e.target.value })} />}
          >
            <select aria-label="Type" value={filter.type ?? ''} onChange={(e) => change({ type: e.target.value || undefined })}>
              <option value="">All types</option>
              {componentTypes.map((t) => (
                <option key={t} value={t}>
                  {label(t)}
                </option>
              ))}
            </select>
            <select aria-label="Rarity" value={filter.rarity ?? ''} onChange={(e) => change({ rarity: e.target.value || undefined })}>
              <option value="">All rarities</option>
              {rarities.map((r) => (
                <option key={r} value={r}>
                  {label(r)}
                </option>
              ))}
            </select>
            <select aria-label="Biome" value={filter.biome ?? ''} onChange={(e) => change({ biome: e.target.value || undefined })}>
              <option value="">Any biome</option>
              {biomes.map((b) => (
                <option key={b} value={b}>
                  {label(b)}
                </option>
              ))}
            </select>
          </FilterBar>
          {catalog.isError && <p className="error-text">{errorMessage(catalog.error)}</p>}
          {result?.totalCount === 0 && <p>No components to show.</p>}
          <ScrollRegion resetKey={JSON.stringify(filter)}>
            <table className="table table--sticky" aria-label="Components">
              <thead>
                <tr>
                  {columns.map((column) =>
                    column.sort ? (
                      <th key={column.label} aria-sort={sort === column.sort ? (filter.desc ? 'descending' : 'ascending') : undefined}>
                        <button type="button" className="sort-header" onClick={() => sortBy(column.sort!)}>
                          {column.label}
                          <span className="sort-header__arrow" aria-hidden="true">
                            {sort === column.sort ? (filter.desc ? '▼' : '▲') : '↕'}
                          </span>
                        </button>
                      </th>
                    ) : (
                      <th key={column.label}>{column.label}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {result?.items.map((c) => (
                  <tr key={c.id} className={c.isArchived ? 'row--archived' : undefined}>
                    <td>
                      {c.name}
                      {c.heldNow && <span className="badge badge--ok">Held</span>}
                      {c.isArchived && <span className="badge">Archived</span>}
                      <MapRuleTags flags={c.map?.flags} mirrors={mirrors?.[c.id]} />
                    </td>
                    <td><KindLabel kind={c.type} /></td>
                    <td><RarityDot rarity={c.rarity} /></td>
                    <td>{c.rank}</td>
                    <td className="muted">{describeForPlayer(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
          {result && result.totalCount > 0 && (
            <Pager page={result.page} pageSize={result.pageSize} totalCount={result.totalCount} noun="components" onPage={(page) => show({ ...filter, page })} />
          )}
        </>
      )}
    </section>
  )
}

/** A one-line summary, like the GM's, from what a player can see. */
function describeForPlayer(c: PlayerCatalogItem): string {
  if (c.needle) return `Tier ${c.needle.difficultyTier} · ${c.needle.category}`
  if (c.thread) return `${label(c.thread.biome)} · ${label(c.thread.element)}`
  if (c.coating) return `${mobTypes(c.coating.mobTypes)} · ${label(c.coating.realmKind)}`
  if (c.map) return [c.map.kind ? label(c.map.kind) : undefined, c.map.threat != null ? `Threat ${c.map.threat}` : undefined].filter(Boolean).join(' · ') || `${c.map.width}×${c.map.height}`
  return ''
}
