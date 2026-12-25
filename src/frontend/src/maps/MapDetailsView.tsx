import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Link } from 'react-router'
import { errorMessage } from '../api/client'
import { useMapDetails } from '../api/queries'
import type { DigestEntry, MapDetails, MobPlacement, MobTally, Realm, SettlementEntry } from '../api/types'
import { label } from '../api/types'
import { Modal } from '../components/Modal'
import { areaLabel, componentsLine, sourceOf } from '../realms/realmText'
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

/** One mob's placement: enough to find it on the map, and to find its row again. */
export interface MobSpot {
  archetypeId: string
  placement: MobPlacement
}

interface MapDetailsViewProps {
  mapId: string
  audience: Audience
  /** The realm whose page the details were opened from, if any: they then say what that realm holds, mirror or not. */
  fromRealm?: Realm
  /** Shows a mob's placement on the page's map. Without it, placements are only listed. */
  onShowMob?: (spot: MobSpot) => void
  /** The placement to come back to: its mob starts open and its row takes the focus. */
  returnTo?: MobSpot
}

/** A map's seed, recipe and contents, loaded by id. The contents are its original realm's unless a realm is given. */
export function MapDetailsView({ mapId, ...view }: MapDetailsViewProps) {
  const details = useMapDetails(mapId)
  if (details.isPending) return <p className="muted">Loading the map…</p>
  if (details.isError) return <p className="error-text">{errorMessage(details.error)}</p>
  return <MapDetailsBody details={details.data} {...view} />
}

function MapDetailsBody({ details, audience, fromRealm, onShowMob, returnTo }: Omit<MapDetailsViewProps, 'mapId'> & { details: MapDetails }) {
  const { map, needle, thread, coating, originalRealm } = details
  const gm = audience === 'gm'
  const recipe = map.map?.recipe
  // A mirror rerolls its encounters from its own components, so from a realm page everything below is that realm's.
  const digest = fromRealm?.digest ?? originalRealm?.digest
  const threat = fromRealm?.summary.threat ?? map.map?.threat ?? originalRealm?.threat
  const objectives = (fromRealm ? fromRealm.document.objectives : map.map?.objectives) ?? []
  const wovenFrom = fromRealm?.summary.components
    ? componentsLine(fromRealm.summary.components)
    : [needle?.name, thread?.name, coating?.name].filter(Boolean).join(' · ')
  // From a realm page, only a mirror links on: to the realm it mirrors (same seed, the recorded encounters).
  const originalId = fromRealm ? fromRealm.summary.originalRealmId : originalRealm?.realmId
  return (
    <div className="map-details">
      <MapTags flags={map.map?.flags} />
      <dl className="facts">
        <dt>Seed</dt>
        <dd>{map.map?.seed}</dd>
        <dt>Realm kind</dt>
        <dd>{recipe ? `${label(recipe.kind)}${recipe.floorCount > 0 ? ` (${recipe.floorCount} floor${recipe.floorCount > 1 ? 's' : ''})` : ''}` : '—'}</dd>
        <dt>Threat</dt>
        <dd>{threat ?? '—'}</dd>
        <dt>Woven from</dt>
        <dd>{wovenFrom || '—'}</dd>
      </dl>
      {gm && fromRealm && <ThisRealm realm={fromRealm} />}

      {objectives.length > 0 && (
        <DetailsSection title="Objectives" note="complete any one" open>
          <ul className="digest" aria-label="Objectives">
            {objectives.map((o) => (
              <li key={o.key}>
                <span>{o.title}</span> {gm && <span className="muted">{o.eventId ? `${o.eventName}, ${o.location}` : 'whole realm'}</span>}
              </li>
            ))}
          </ul>
        </DetailsSection>
      )}

      {!digest && <p className="muted">No realm has been opened from this map yet.</p>}
      {digest && (
        <>
          <DetailsSection title={gm ? 'Mobs' : 'Creatures'} count={gm ? digest.mobs.reduce((n, m) => n + m.count, 0) : undefined} open>
            {digest.mobs.length === 0 ? (
              <p className="muted">None.</p>
            ) : gm ? (
              <MobBreakdown
                mobs={digest.mobs}
                byArea={!recipe || recipe.kind === 'fieldWithDungeon' || recipe.floorCount > 1}
                onShow={onShowMob}
                returnTo={returnTo}
              />
            ) : (
              <ul className="digest" aria-label="Creatures">
                {digest.mobs.map((m) => (
                  <li key={m.archetypeId}>{m.name}</li>
                ))}
              </ul>
            )}
          </DetailsSection>
          <DigestList title="Potential loot" entries={digest.loot} gm={gm} />
          <DigestList title="Resource nodes" entries={digest.resourceNodes} gm={gm} />
          {gm && <SettlementList settlements={digest.settlements ?? []} />}
          {gm && originalId && (
            <p>
              <Link to={`/realms/${originalId}`}>{fromRealm ? 'Open the realm this mirrors' : 'Open the original realm'}</Link>
            </p>
          )}
        </>
      )}
    </div>
  )
}

/** Facts about the opened realm rather than its map: its biome and element, who opened it and when, its size and its generator. */
function ThisRealm({ realm: { summary, document } }: { realm: Realm }) {
  const heading = useId()
  return (
    <section aria-labelledby={heading}>
      <h3 id={heading} className="map-details__facts-heading">
        This realm
      </h3>
      <dl className="facts">
        <dt>Biome</dt>
        <dd>
          {label(summary.biome)}
          {/* The biome shapes the terrain, so a mirror keeps it. The element comes from the mirror's own thread. */}
          {summary.isMirror && <span className="muted"> (kept from the original)</span>}
        </dd>
        <dt>Element</dt>
        <dd>{label(document.request.element ?? 'none')}</dd>
        <dt>Opened</dt>
        <dd>
          {sourceOf(summary)}, {new Date(summary.createdAt).toLocaleString()}
        </dd>
        <dt>Size</dt>
        <dd>
          {summary.width} × {summary.height}
        </dd>
        <dt>Generator</dt>
        <dd>{summary.generatorVersion}</dd>
      </dl>
    </section>
  )
}

interface MobBreakdownProps {
  mobs: MobTally[]
  /** Group the placements by area. Off for a realm with one area. */
  byArea: boolean
  onShow?: (spot: MobSpot) => void
  returnTo?: MobSpot
}

/** GM: each mob with its total, opening to where they are. */
function MobBreakdown({ mobs, byArea, onShow, returnTo }: MobBreakdownProps) {
  return (
    <ul className="mobs" aria-label="Mobs">
      {mobs.map((mob) => {
        const areas = byArea ? [...new Set(mob.placements.map((p) => p.areaId))] : [undefined]
        return (
          <li key={mob.archetypeId}>
            <details className="fold mobs__mob" open={returnTo?.archetypeId === mob.archetypeId}>
              <summary>
                <span>
                  <strong>{mob.count}×</strong> {mob.name}
                </span>
              </summary>
              {areas.map((areaId) => {
                const placements = mob.placements.filter((p) => !areaId || p.areaId === areaId)
                const area = areaLabel(placements[0].areaKind, placements[0].floorNumber)
                return (
                  <div key={areaId ?? 'all'} className="mobs__area">
                    {byArea && <h4>{area}</h4>}
                    <ul aria-label={`${mob.name}, ${area}`}>
                      {placements.map((placement) => (
                        <li key={placement.eventId}>
                          <MobPlacementRow
                            placement={placement}
                            onShow={onShow && (() => onShow({ archetypeId: mob.archetypeId, placement }))}
                            takesFocus={
                              returnTo?.archetypeId === mob.archetypeId && returnTo.placement.areaId === placement.areaId && returnTo.placement.eventId === placement.eventId
                            }
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </details>
          </li>
        )
      })}
    </ul>
  )
}

/** One event holding a mob. A button when it can be shown on the map: named for the event, described by count and place. */
function MobPlacementRow({ placement, onShow, takesFocus }: { placement: MobPlacement; onShow?: () => void; takesFocus: boolean }) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (takesFocus) button.current?.focus()
  }, [takesFocus])

  const event = `${placement.eventId} ${placement.eventName}`
  const row = (
    <>
      <span>{event}</span>
      <span className="muted" id={`${id}-place`}>
        {placement.location}
      </span>
      <span className="mobs__count" id={`${id}-count`}>
        {placement.count}×
      </span>
    </>
  )
  if (!onShow) return <span className="mobs__placement">{row}</span>
  return (
    <button
      ref={button}
      type="button"
      className="mobs__placement"
      aria-label={`Show ${event}, ${areaLabel(placement.areaKind, placement.floorNumber)}, on the map`}
      aria-describedby={`${id}-count ${id}-place`}
      onClick={onShow}
    >
      {row}
      <span className="mobs__go" aria-hidden="true">
        Show
      </span>
    </button>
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
  fromRealm?: Realm
  onShowMob?: (spot: MobSpot) => void
  returnTo?: MobSpot
  onClose: () => void
}

/** GM: a quick look at what a map holds, from anywhere on the GM side. */
export function MapDetailsModal({ mapId, name, onClose, ...view }: MapDetailsModalProps) {
  return (
    <Modal title={`${name} details`} heading={name} onClose={onClose}>
      <MapDetailsView mapId={mapId} audience="gm" {...view} />
      <div className="actions">
        <button type="button" className="button--quiet" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  )
}
