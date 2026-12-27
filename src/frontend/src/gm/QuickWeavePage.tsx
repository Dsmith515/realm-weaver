import { useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { errorMessage } from '../api/client'
import { useGeneratorLimits, useMobTypes, useQuickWeave, useQuickWeavePreview } from '../api/queries'
import type {
  Biome,
  Component,
  Element,
  QuickWeaveLimits,
  QuickWeavePreview,
  QuickWeaveRequest,
  Rarity,
  RealmKind,
  SettlementPopulation,
  SettlementRule,
} from '../api/types'
import { biomes, elements, label, rarities, realmKinds } from '../api/types'
import { describe, summarize } from '../catalog/describe'
import { ComponentCombobox } from '../components/ComponentCombobox'

type Slot = 'needle' | 'thread' | 'coating' | 'map'
type Picks = Partial<Record<Slot, Component>>
/** What the card shows or is waiting for: the components asked for, and the slots still to be rolled. */
interface Selection {
  chosen: Picks
  random: readonly Slot[]
}

const slots: Slot[] = ['needle', 'thread', 'coating', 'map']
/** The slots a roll can fill. A map is only ever chosen. */
const rollable = ['needle', 'thread', 'coating'] as const
/** What each component decides about the realm, shown on its fold so a GM knows which one to open. */
const slotHints: Record<Slot, string> = {
  needle: 'Sets the difficulty tier',
  thread: 'Sets the biome and element',
  coating: 'Sets the monsters, realm kind and dungeon floors',
  map: 'Sets the size, events and settlements',
}
const populations: SettlementPopulation[] = ['abandoned', 'sparse', 'modest', 'bustling', 'overcrowded']
const settlementRules: { value: SettlementRule; text: string; short: string }[] = [
  { value: 'random', text: 'Random (rolled like any event)', short: 'settlements rolled' },
  { value: 'none', text: 'None (combat or exploration)', short: 'no settlements' },
  { value: 'anywhere', text: 'At least one, anywhere', short: 'a settlement somewhere' },
  { value: 'onField', text: 'At least one, on the field', short: 'a settlement on the field' },
]

/**
 * GM Quick Weave: a realm from anything in the catalog, for a one-shot. Roll and Weave come first, so a GM who just wants
 * a map never scrolls; everything that steers the roll is folded into Advanced options. There each slot is picked by
 * hand or left random within the limits under it, and each fold's title sums up what's set. Nothing is consumed.
 */
export function QuickWeavePage() {
  const [picks, setPicks] = useState<Picks>({})
  // Limits are kept while a slot is picked by hand (they're only hidden), so clearing the pick brings them back.
  const [limits, setLimits] = useState<QuickWeaveLimits>({ rarities: [], biomes: [], elements: [], kinds: [], mobTypes: [], includeArchived: false })
  const [size, setSize] = useState({ width: '', height: '', eventCount: '' })
  const [population, setPopulation] = useState<SettlementPopulation | ''>('')
  const [settlements, setSettlements] = useState<SettlementRule>('random')
  // The updater form, so two quick changes each build on the latest state rather than the one from the last render.
  const limit = (change: Partial<QuickWeaveLimits>) => setLimits((current) => ({ ...current, ...change }))
  const generator = useGeneratorLimits()
  const mobTypes = useMobTypes().data ?? []
  const preview = useQuickWeavePreview()
  const weave = useQuickWeave()
  const navigate = useNavigate()
  const top = useRef<HTMLDivElement>(null)
  const rolled = preview.data
  // Kept apart from `preview.data`, which is empty while a preview is pending or after one fails: a change made then
  // still builds on everything already rolled.
  const selection = useRef<Selection>({ chosen: {}, random: [] })

  // "On the field" needs a field. The coating's kind decides: a hand-picked coating's, else the last roll's. The realm
  // kind limits only shape a random pick, so they count only while the coating is still random and unrolled.
  const coatingKind = picks.coating ? picks.coating.coating?.realmKind : rolled?.coating?.component.coating?.realmKind
  const dungeonOnly = coatingKind ? coatingKind === 'dungeon' : limits.kinds?.length === 1 && limits.kinds[0] === 'dungeon'
  // While there's no field, "on the field" is shown and sent as "anywhere", but the GM's choice is kept, so it comes
  // back if they pick a coating with a field. (The generator falls back to a floor too.)
  const rule: SettlementRule = dungeonOnly && settlements === 'onField' ? 'anywhere' : settlements

  /** `random` names the slots to roll even on a chosen map, which would otherwise fill them with its own components. */
  const request = (chosen: Picks, random: readonly Slot[] = []): QuickWeaveRequest => ({
    needleId: chosen.needle?.id ?? null,
    threadId: chosen.thread?.id ?? null,
    coatingId: chosen.coating?.id ?? null,
    mapId: chosen.map?.id ?? null,
    limits,
    width: toNumber(size.width),
    height: toNumber(size.height),
    eventCount: toNumber(size.eventCount),
    population: rule === 'none' ? null : population || null,
    settlements: rule,
    randomSlots: [...random],
  })

  /** Previews a selection and remembers it, then what it resolved to. Only the latest preview's `onSuccess` runs. */
  const show = (chosen: Picks, random: readonly Slot[] = [], then?: () => void) => {
    selection.current = { chosen, random }
    preview.mutate(request(chosen, random), {
      onSuccess: (result) => {
        selection.current = { chosen: pinned(result), random: [] }
        then?.()
      },
    })
  }

  // With a map chosen, the card always shows what weaving it now would open: its own components at first, then each
  // change by hand. Without one, picks wait for the next roll, as the limits do.
  const pick = (slot: Slot) => (component: Component | undefined) => {
    setPicks((current) => ({ ...current, [slot]: component }))
    if (slot === 'map') {
      if (component) show({ ...picks, map: component })
      else preview.reset()
    } else if (picks.map) {
      const { chosen, random } = selection.current
      show({ ...chosen, [slot]: component }, random.filter((s) => s !== slot))
    }
  }
  const restoreMapsOwn = () => {
    setPicks({ map: picks.map })
    show({ map: picks.map })
  }

  const unpicked = rollable.filter((slot) => !picks[slot])
  const roll = () => show(picks, unpicked)
  // From the bottom of Advanced options: roll, then bring the result (just under the top buttons) into view.
  const rollAndShow = () => show(picks, unpicked, () => top.current?.scrollIntoView?.({ block: 'start' }))
  const reroll = (slot: Slot) => rolled && show({ ...pinned(rolled), [slot]: undefined }, [slot])
  const existing = rolled?.existingRealmId
  const weaveIt = () =>
    rolled && !existing && weave.mutate(request(pinned(rolled)), { onSuccess: (result) => void navigate(`/realms/${result.realmId}`) })

  return (
    <section>
      <h1>Quick Weave</h1>
      <p className="muted">
        Generate a realm from the whole catalog for a one-shot. Nothing is consumed; the new map belongs to no one until you assign it. Roll for
        a random realm, or open Advanced options to steer it.
      </p>

      <div ref={top} className="actions quick-weave__actions">
        <button type="button" onClick={roll} disabled={preview.isPending}>
          Roll
        </button>
        <button type="button" className="button--primary" onClick={existing ? () => void navigate(`/realms/${existing}`) : weaveIt} disabled={!rolled?.canWeave || weave.isPending}>
          {existing ? 'Open this realm' : 'Weave'}
        </button>
      </div>
      {preview.isError && <p className="error-text">{errorMessage(preview.error)}</p>}
      {weave.isError && (
        <p className="error-text" role="alert">
          {errorMessage(weave.error)}
        </p>
      )}
      {rolled && <Rolled preview={rolled} canReroll={(slot) => !picks[slot] && slot !== 'map'} onReroll={reroll} onRestoreMapsOwn={restoreMapsOwn} />}

      <section className="card quick-weave__advanced" aria-label="Advanced options">
        <details className="fold fold--top">
          <summary>
            <h2>Advanced options</h2>
          </summary>
          <div className="fold__body">
            <Fold title="General" note={generalNote(limits)} open>
              <p className="muted quick-weave__hint">
                A slot left random is picked within its limits, and a limit with nothing selected allows anything. Rarity applies to every random
                slot.
              </p>
              <Chips legend="Rarity" options={rarities} selected={limits.rarities ?? []} onChange={(r: Rarity[]) => limit({ rarities: r })} />
              <label className="checkbox switch switch--stacked field-label">
                Include archived components
                <input type="checkbox" role="switch" checked={!!limits.includeArchived} onChange={(e) => limit({ includeArchived: e.target.checked })} />
              </label>
            </Fold>

            <Fold title="Components" note={componentsNote(picks)} open>
              <SlotFold slot="needle" picked={picks.needle} onPick={pick('needle')} note={tierNote(limits)}>
                <div className="advanced__fields">
                  <label>
                    Lowest tier
                    <input
                      type="number"
                      min={generator?.minTier}
                      max={generator?.maxTier}
                      value={limits.minTier ?? ''}
                      onChange={(e) => limit({ minTier: toNumber(e.target.value) })}
                    />
                  </label>
                  <label>
                    Highest tier
                    <input
                      type="number"
                      min={generator?.minTier}
                      max={generator?.maxTier}
                      value={limits.maxTier ?? ''}
                      onChange={(e) => limit({ maxTier: toNumber(e.target.value) })}
                    />
                  </label>
                </div>
              </SlotFold>

              <SlotFold slot="thread" picked={picks.thread} onPick={pick('thread')} note={listNote([limits.biomes, limits.elements])}>
                <Chips legend="Biome" options={biomes} selected={limits.biomes ?? []} onChange={(b: Biome[]) => limit({ biomes: b })} />
                <Chips legend="Element" options={elements} selected={limits.elements ?? []} onChange={(el: Element[]) => limit({ elements: el })} />
              </SlotFold>

              <SlotFold slot="coating" picked={picks.coating} onPick={pick('coating')} note={listNote([limits.kinds, limits.mobTypes])}>
                <Chips legend="Realm kind" options={realmKinds} selected={limits.kinds ?? []} onChange={(k: RealmKind[]) => limit({ kinds: k })} />
                {mobTypes.length > 0 && (
                  <Chips legend="Monster type" note="any of them" options={mobTypes} selected={limits.mobTypes ?? []} onChange={(m: string[]) => limit({ mobTypes: m })} />
                )}
              </SlotFold>

              <SlotFold slot="map" picked={picks.map} onPick={pick('map')} note={mapNote(size, rule)}>
                <div className="advanced__fields">
                  {(['width', 'height', 'eventCount'] as const).map((field) => {
                    const [min, max] = field === 'eventCount' ? [generator?.minEvents, generator?.maxEvents] : [generator?.minSize, generator?.maxSize]
                    return (
                      <label key={field}>
                        {field === 'eventCount' ? 'Events' : `${label(field)} (tiles)`}
                        <input
                          type="number"
                          min={min}
                          max={max}
                          placeholder={min != null && max != null ? `${min}–${max}` : undefined}
                          value={size[field]}
                          onChange={(e) => setSize((current) => ({ ...current, [field]: e.target.value }))}
                        />
                      </label>
                    )
                  })}
                </div>
                <div className="advanced__fields advanced__fields--rows">
                  <label>
                    Settlements
                    <select value={rule} onChange={(e) => setSettlements(e.target.value as SettlementRule)}>
                      {settlementRules
                        .filter((r) => r.value !== 'onField' || !dungeonOnly)
                        .map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.text}
                          </option>
                        ))}
                    </select>
                  </label>
                  {rule !== 'none' && (
                    <label>
                      Population
                      <select value={population} onChange={(e) => setPopulation(e.target.value as SettlementPopulation | '')}>
                        <option value="">Random per settlement</option>
                        {populations.map((p) => (
                          <option key={p} value={p}>
                            {label(p)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </SlotFold>
            </Fold>

            <div className="actions">
              <button type="button" onClick={rollAndShow} disabled={preview.isPending}>
                Roll with these options
              </button>
            </div>
          </div>
        </details>
      </section>
    </section>
  )
}

/**
 * A fold inside Advanced options; its title carries a short summary of what's set, so nothing hides behind it. The hint
 * says what it's for. `open` is how it starts.
 */
function Fold({ title, note, hint, open, children }: { title: string; note?: string; hint?: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="fold" open={open}>
      <summary>
        <div>
          <h3>
            {title}
            {/* The separator sits outside the span: an accessible name drops a span's leading space ("General· any"). */}
            {note && ' · '}
            {note && <span className="muted fold__note">{note}</span>}
          </h3>
          {hint && <p className="muted fold__hint">{hint}</p>}
        </div>
      </summary>
      <div className="fold__body">{children}</div>
    </details>
  )
}

/**
 * One slot: its picker, then the limits that shape a random pick for it. A hand-picked slot hides its limits, since
 * they don't apply; for the map, a recorded map keeps its own size and settlement settings.
 */
function SlotFold({ slot, picked, onPick, note, children }: { slot: Slot; picked: Component | undefined; onPick: (c: Component | undefined) => void; note: string; children: ReactNode }) {
  return (
    <section aria-label={label(slot)}>
      <Fold title={label(slot)} note={picked ? `Picked: ${picked.name}` : note} hint={slotHints[slot]}>
        <ComponentCombobox
          type={slot}
          label={label(slot)}
          selected={picked}
          onChange={onPick}
          placeholder={slot === 'map' ? 'None: weave a new map' : 'Random within the limits'}
        />
        {picked ? (
          <p className="muted quick-weave__picked">
            {slot === 'map' ? 'A recorded map keeps its own layout, biome and settlements, and opens the realm already woven from it. Roll to put other components on it: a mirror.' : 'Picked by hand, so the limits for this slot don’t apply.'}
          </p>
        ) : (
          children
        )}
      </Fold>
    </section>
  )
}

function generalNote(limits: QuickWeaveLimits): string {
  const rarity = limits.rarities?.length ? limits.rarities.map(label).join(', ') : 'any rarity'
  return limits.includeArchived ? `${rarity} · archived included` : rarity
}

function componentsNote(picks: Picks): string {
  const picked = slots.filter((s) => picks[s]).length
  return picked === 0 ? 'all random' : `${picked} picked`
}

function tierNote(limits: QuickWeaveLimits): string {
  const { minTier: lo, maxTier: hi } = limits
  if (lo != null && hi != null) return `Random · tiers ${lo}–${hi}`
  if (lo != null) return `Random · tier ${lo} and up`
  if (hi != null) return `Random · tier ${hi} and below`
  return 'Random'
}

/** "Random · Desert, Volcanic · Fire": each non-empty limit, labelled. */
function listNote(lists: (readonly string[] | null | undefined)[]): string {
  return ['Random', ...lists.filter((l) => l && l.length > 0).map((l) => l!.map(label).join(', '))].join(' · ')
}

function mapNote(size: { width: string; height: string; eventCount: string }, rule: SettlementRule): string {
  const dims = size.width && size.height ? `${size.width}×${size.height}` : 'random size'
  return `New map · ${dims} · ${settlementRules.find((r) => r.value === rule)!.short}`
}

/**
 * Toggle chips for one limit. Nothing selected means no limit ("any"); the header button selects or clears them all
 * at once. Options are ids, shown with `label` ("fieldWithDungeon" → "Field + Dungeon", "beast" → "Beast").
 */
function Chips<T extends string>({
  legend,
  note,
  options,
  selected,
  onChange,
}: {
  legend: string
  note?: string
  options: readonly T[]
  selected: T[]
  onChange: (values: T[]) => void
}) {
  const allSelected = options.every((o) => selected.includes(o))
  const toggle = (value: T) => onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value])
  return (
    <div role="group" aria-label={legend} className="limit-chips">
      <div className="limit-chips__header">
        <span className="muted">
          {legend}
          {note && ` (${note})`}
          {selected.length === 0 && ' · any'}
        </span>
        <button type="button" className="limit-chips__all" onClick={() => onChange(allSelected ? [] : [...options])}>
          {allSelected ? 'Unselect all' : 'Select all'}
        </button>
      </div>
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={selected.includes(o)} onClick={() => toggle(o)}>
          {label(o)}
        </button>
      ))}
    </div>
  )
}

/** What the components would lead to: something new, or a realm already woven from the chosen map. */
function rolledHeading({ createsNewMap, isMismatch, existingRealmId }: QuickWeavePreview): string {
  if (createsNewMap) return 'A new map from'
  if (existingRealmId) return isMismatch ? 'A mirror already woven' : 'A realm already woven'
  return isMismatch ? 'A new mirror from' : 'Reweaving a map'
}

interface RolledProps {
  preview: QuickWeavePreview
  canReroll: (slot: Slot) => boolean
  onReroll: (slot: Slot) => void
  /** Drops every other component for the ones the chosen map was woven from. */
  onRestoreMapsOwn: () => void
}

function Rolled({ preview, canReroll, onReroll, onRestoreMapsOwn }: RolledProps) {
  return (
    <section className="card" aria-label="Rolled components">
      <h2>{rolledHeading(preview)}</h2>
      {preview.isMismatch && (
        <p className="banner banner--warn">A mirror: different components on a recorded map (danger +{preview.dangerModifier}). The layout and biome stay the map’s.</p>
      )}
      <ul className="rolled">
        {slots.map((slot) => {
          const filled = preview[slot]
          if (!filled) return null
          return (
            <li key={slot}>
              <strong>{label(slot)}:</strong> {filled.component.name} <span className="muted">{rolledSummary(filled.component)}</span>
              {filled.source === 'random' && <span className="badge">Random</span>}
              {canReroll(slot) && (
                <button type="button" className="button--quiet rolled__reroll" onClick={() => onReroll(slot)} aria-label={`Re-roll ${slot}`}>
                  <DieIcon />
                  Re-roll
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {preview.isMismatch && (
        <button type="button" className="button--quiet" onClick={onRestoreMapsOwn}>
          Use the map’s own components
        </button>
      )}
      {preview.issues.length > 0 && (
        <ul className="error-text" role="alert">
          {preview.issues.map((i) => (
            <li key={`${i.field}-${i.code}`}>{i.message}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * A rolled component's line: rarity first, then what sets it apart ("Rare · Tier 5", "Common · Desert · Fire"). A
 * coating keeps its mob types here ("Common · Beast · Field"), since they decide what the realm holds.
 */
function rolledSummary(c: Component): string {
  return c.coating ? `${label(c.rarity)} · ${describe(c)}` : summarize(c)
}

/** A six-sided die showing five, for the Re-roll buttons. Decorative: the button's name says what it does. */
function DieIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <g fill="currentColor" stroke="none">
        <circle cx="8" cy="8" r="1.5" />
        <circle cx="16" cy="8" r="1.5" />
        <circle cx="12" cy="12" r="1.5" />
        <circle cx="8" cy="16" r="1.5" />
        <circle cx="16" cy="16" r="1.5" />
      </g>
    </svg>
  )
}

/** The rolled components as explicit picks, so weaving creates exactly what the preview showed. */
function pinned(preview: QuickWeavePreview): Picks {
  return {
    needle: preview.needle?.component,
    thread: preview.thread?.component,
    coating: preview.coating?.component,
    map: preview.map?.component,
  }
}

function toNumber(text: string): number | null {
  return text.trim() === '' ? null : Number(text)
}
