import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { errorMessage } from '../api/client'
import { useMapDetails } from '../api/queries'
import type { DigestEntry, MapDetails, SettlementEntry } from '../api/types'
import { label } from '../api/types'
import { Modal } from '../components/Modal'
import { tagHelp } from './tagHelp'

/**
 * Who's looking. A player sees what a map promises: kinds of creatures and loot, objectives by name, and tags for the
 * rules that limit them. The GM also sees counts, where everything is and the original realm.
 */
export type Audience = 'player' | 'gm'

type Flags = NonNullable<NonNullable<MapDetails['map']['map']>['flags']>

/** Styled tags for the rules that limit a map, with the explanation on hover or focus. Nothing for an open map. */
export function MapTags({ flags }: { flags: Flags | null | undefined }) {
  const tags = [
    flags?.mapRequired && { key: 'mapRequired', text: 'Map required', help: tagHelp.mapRequired },
    flags?.unique && { key: 'unique', text: 'Unique', help: tagHelp.unique },
    flags?.componentsMustMatch && { key: 'noMirrors', text: 'No mirrors', help: tagHelp.noMirrors },
  ].filter((t): t is { key: string; text: string; help: string } => !!t)
  if (tags.length === 0) return null
  return (
    <ul className="map-tags" aria-label="Map rules">
      {tags.map((t) => (
        <li key={t.key} className={`map-tag map-tag--${t.key}`} tabIndex={0} data-tip={t.help} aria-label={t.help}>
          {t.text}
        </li>
      ))}
    </ul>
  )
}

/** The realm the details were opened from, if any: its own page doesn't need a link back to itself. */
export interface FromRealm {
  id: string
  isMirror: boolean
}

interface MapDetailsViewProps {
  mapId: string
  audience: Audience
  fromRealm?: FromRealm
}

/** A map's seed, recipe and contents, loaded by id. */
export function MapDetailsView({ mapId, audience, fromRealm }: MapDetailsViewProps) {
  const details = useMapDetails(mapId)
  if (details.isPending) return <p className="muted">Loading the map…</p>
  if (details.isError) return <p className="error-text">{errorMessage(details.error)}</p>
  return <MapDetailsBody details={details.data} audience={audience} fromRealm={fromRealm} />
}

function MapDetailsBody({ details, audience, fromRealm }: { details: MapDetails; audience: Audience; fromRealm?: FromRealm }) {
  const { map, needle, thread, coating, originalRealm } = details
  const gm = audience === 'gm'
  const recipe = map.map?.recipe
  const digest = originalRealm?.digest
  const objectives = map.map?.objectives ?? []
  // From a realm page, only a mirror links on: to the realm it mirrors (same seed, the recorded encounters).
  const linkOriginal = gm && !!originalRealm && (!fromRealm || (fromRealm.isMirror && fromRealm.id !== originalRealm.realmId))
  return (
    <div className="map-details">
      <MapTags flags={map.map?.flags} />
      <dl className="facts">
        <dt>Seed</dt>
        <dd>{map.map?.seed}</dd>
        <dt>Realm kind</dt>
        <dd>{recipe ? `${label(recipe.kind)}${recipe.floorCount > 0 ? ` (${recipe.floorCount} floor${recipe.floorCount > 1 ? 's' : ''})` : ''}` : '—'}</dd>
        <dt>Threat</dt>
        <dd>{map.map?.threat ?? originalRealm?.threat ?? '—'}</dd>
        <dt>Woven from</dt>
        <dd>{[needle?.name, thread?.name, coating?.name].filter(Boolean).join(' · ') || '—'}</dd>
      </dl>

      {objectives.length > 0 && (
        <DetailsSection title="Objectives" note="complete any one" open>
          <ul className="digest" aria-label="Recorded objectives">
            {objectives.map((o) => (
              <li key={o.key}>
                <span>{o.title}</span> {gm && <span className="muted">{o.eventId ? `${o.eventName}, ${o.location}` : 'whole realm'}</span>}
              </li>
            ))}
          </ul>
        </DetailsSection>
      )}

      {!originalRealm && <p className="muted">No realm has been opened from this map yet.</p>}
      {digest && (
        <>
          <DetailsSection title={gm ? 'Mobs' : 'Creatures'} count={gm ? digest.mobs.reduce((n, m) => n + m.count, 0) : undefined} open>
            {digest.mobs.length === 0 ? (
              <p className="muted">None.</p>
            ) : (
              <ul className="digest" aria-label={gm ? 'Mobs' : 'Creatures'}>
                {digest.mobs.map((m) => (
                  <li key={m.archetypeId}>{gm ? `${m.count}× ${m.name}` : m.name}</li>
                ))}
              </ul>
            )}
          </DetailsSection>
          <DigestList title="Potential loot" entries={digest.loot} gm={gm} />
          <DigestList title="Resource nodes" entries={digest.resourceNodes} gm={gm} />
          {gm && <SettlementList settlements={digest.settlements ?? []} />}
          {linkOriginal && (
            <p>
              <Link to={`/realms/${originalRealm.realmId}`}>{fromRealm ? 'Open the realm this mirrors' : 'Open the original realm'}</Link>
            </p>
          )}
        </>
      )}
    </div>
  )
}

/** One part of the details in its own box, folding on its own. The title carries a count, so a closed part still says what's in it. */
function DetailsSection({ title, count, note, open, children }: { title: string; count?: number; note?: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="fold map-details__section" open={open}>
      <summary>
        <h3>
          {title}
          {count !== undefined && ` (${count})`}
          {/* The space sits outside the span: an accessible name drops a span's leading space. */}
          {note && ' '}
          {note && <span className="muted fold__note">({note})</span>}
        </h3>
      </summary>
      <div className="map-details__body">{children}</div>
    </details>
  )
}

/** The same find in the same area is one row: "Chest ×3", then the area and every tile it's on. */
function groupEntries(entries: DigestEntry[]) {
  const groups = new Map<string, { name: string; areaName: string; locations: string[] }>()
  for (const e of entries) {
    const key = `${e.areaName}/${e.name}`
    const group = groups.get(key) ?? { name: e.name, areaName: e.areaName, locations: [] }
    group.locations.push(e.location)
    groups.set(key, group)
  }
  return [...groups].map(([key, group]) => ({ key, ...group }))
}

/**
 * The GM sees each find and where it is, folded at first since the list can be long; a player sees only what kinds of
 * things can be found.
 */
function DigestList({ title, entries, gm }: { title: string; entries: DigestEntry[]; gm: boolean }) {
  const names = [...new Set(entries.map((e) => e.name))]
  return (
    <DetailsSection title={title} count={gm ? entries.length : undefined} open={!gm}>
      {entries.length === 0 ? (
        <p className="muted">None.</p>
      ) : (
        <ul className="digest" aria-label={title}>
          {gm
            ? groupEntries(entries).map((g) => (
                <li key={g.key}>
                  <span>
                    {g.name}
                    {g.locations.length > 1 && ` ×${g.locations.length}`}
                  </span>{' '}
                  <span className="muted">
                    {g.areaName}: {g.locations.join(', ')}
                  </span>
                </li>
              ))
            : names.map((name) => <li key={name}>{name}</li>)}
        </ul>
      )}
    </DetailsSection>
  )
}

/** GM: each settlement with how crowded and how well off it is. */
function SettlementList({ settlements }: { settlements: SettlementEntry[] }) {
  if (settlements.length === 0) return null
  return (
    <DetailsSection title="Settlements" count={settlements.length}>
      <ul className="digest" aria-label="Settlements">
        {settlements.map((s) => (
          <li key={`${s.areaName}-${s.id}`}>
            <span>
              {s.id} {s.name}
            </span>
            <span>{[s.population ? label(s.population) : undefined, s.wealth ? label(s.wealth) : undefined].filter(Boolean).join(' · ')}</span>
            <span className="muted">
              {s.areaName}, {s.location}
            </span>
          </li>
        ))}
      </ul>
    </DetailsSection>
  )
}

interface MapDetailsModalProps {
  mapId: string
  name: string
  fromRealm?: FromRealm
  onClose: () => void
}

/** GM: a quick look at what a map holds, from anywhere on the GM side. */
export function MapDetailsModal({ mapId, name, fromRealm, onClose }: MapDetailsModalProps) {
  return (
    <Modal title={`${name} details`} heading={name} onClose={onClose}>
      <MapDetailsView mapId={mapId} audience="gm" fromRealm={fromRealm} />
      <div className="actions">
        <button type="button" className="button--quiet" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  )
}
