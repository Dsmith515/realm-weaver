import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { useRealms, useRealmSvg } from '../api/queries'
import type { Realm, RealmObjective, RealmSummary } from '../api/types'
import { BottomSheet } from '../components/BottomSheet'
import { useMediaQuery } from '../components/useMediaQuery'
import { MapDetailsModal, type MobSpot } from '../maps/MapDetailsView'
import { AreaTabs } from './AreaTabs'
import { BackToRealms } from './BackToRealms'
import { useCompletionDraft } from './completionDraft'
import { ExportMenu } from './ExportMenu'
import { KeyPanel } from './KeyPanel'
import { MapStatus } from './MapStatus'
import { MirrorLine } from './MirrorLine'
import { ObjectivesPanel } from './ObjectivesPanel'
import { PromptDialog } from './PromptDialog'
import { RealmMirrors } from './RealmMirrors'
import { areaLabel, componentsLine, realmHeading, realmTitle, whatItHolds } from './realmText'
import { SvgViewer } from './SvgViewer'

type PanelName = 'objectives' | 'key'

/** Where to go on the map, and what to call it. No id: the whole map. */
interface Destination {
  areaId?: string
  id?: string
  name: string
}

/** The list a jump came from, and the row in it to go back to. */
type Origin = { list: PanelName; row: string } | { list: 'details'; row: MobSpot }

const listNames = { objectives: 'Objectives', key: 'Key', details: 'Map details' }

/**
 * GM: a realm, map first. The map has the page; what's on it and what to do there open beside it, or in a sheet where
 * there's no room. Facts about the realm are in Map details.
 */
export function RealmView({ realm }: { realm: Realm }) {
  const { summary, document } = realm
  const [areaId, setAreaId] = useState(summary.areas[0]?.id)
  const [highlight, setHighlight] = useState<string>()
  /** Where a list last sent the map. A new object each time, so choosing the same row again goes back there. */
  const [destination, setDestination] = useState<Destination>()
  /** The way back from it, until the GM takes it or moves on. */
  const [origin, setOrigin] = useState<Origin>()
  // Which list is out, and which was last: a closing sheet still shows it until the browser has moved the focus out.
  const [panel, setPanel] = useState<PanelName>('objectives')
  const [panelOpen, setPanelOpen] = useState(false)
  const [openObjective, setOpenObjective] = useState<string>()
  const [returnTo, setReturnTo] = useState<Origin>()
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [promptOpen, setPromptOpen] = useState(false)
  // Off by default: image generators add buildings on their own, and a GM may prefer to place them by hand. The switch
  // applies to the map and every export, so the prompt and downloads always match what the map shows.
  const [showStructures, setShowStructures] = useState(false)
  const draft = useCompletionDraft(summary)

  const map = useRef<HTMLDivElement>(null)
  // Each list's button: closing the list gives it the focus.
  const buttons = { objectives: useRef<HTMLButtonElement>(null), key: useRef<HTMLButtonElement>(null), details: useRef<HTMLButtonElement>(null) }
  // Where the panel can't sit beside the map (pages.css), it's a sheet over it.
  const inSheet = useMediaQuery('(max-width: 860px)')

  const hasStructures = document.areas.some((a) => a.events.some((e) => (e.structures?.length ?? 0) > 0))
  const svg = useRealmSvg(summary.id, areaId, { structures: showStructures })
  const area = document.areas.find((a) => a.id === areaId)
  const objectives = [...(summary.pinnedObjective ? [summary.pinnedObjective] : []), ...(document.objectives ?? []).filter((o) => o.key !== summary.pinnedObjective?.key)]

  const selectArea = (id: string) => {
    setAreaId(id)
    setHighlight(undefined)
    setDestination(undefined)
    setOrigin(undefined)
  }

  /** Takes the map somewhere. A list that covers the map closes, leaving a way back to it. */
  const goTo = (to: Destination, from: Origin) => {
    if (to.areaId) setAreaId(to.areaId)
    setHighlight(to.id)
    setDestination({ ...to })
    if (from.list === 'details' || inSheet) {
      if (from.list === 'details') setDetailsOpen(false)
      else setPanelOpen(false)
      setOrigin(from)
    } else {
      setOrigin(undefined)
      map.current?.scrollIntoView?.({ block: 'nearest' })
    }
  }
  const showObjective = (o: RealmObjective) =>
    goTo(o.eventId ? { areaId: o.areaId ?? undefined, id: o.eventId, name: `${o.eventId} ${o.eventName ?? o.title}` } : { name: 'the whole map' }, { list: 'objectives', row: o.key })

  const openDetails = (to?: Origin) => {
    setOrigin(undefined)
    setReturnTo(to)
    setDetailsOpen(true)
  }
  const openPanel = (name: PanelName, to?: Origin) => {
    setOrigin(undefined)
    setReturnTo(to)
    setPanel(name)
    setPanelOpen(true)
  }
  const goBack = (to: Origin) => {
    // Closing the list later returns focus to what had it when it opened, and the button pressed is about to go. It
    // scrolls into view too, behind the list, so the focus can be seen once it closes.
    buttons[to.list].current?.focus()
    if (to.list === 'details') openDetails(to)
    else openPanel(to.list, to)
  }

  const panelTitle = panel === 'objectives' ? `Objectives (${objectives.length})` : 'Key'
  const panelBody =
    panel === 'objectives' ? (
      <ObjectivesPanel
        summary={summary}
        objectives={objectives}
        draft={draft}
        openKey={openObjective}
        onOpen={(o) => {
          setOpenObjective(o?.key)
          draft.clearResults()
          // Beside the panel, the map follows along.
          if (o && !inSheet) showObjective(o)
        }}
        onShow={showObjective}
        returnTo={returnTo?.list === 'objectives' ? returnTo.row : undefined}
      />
    ) : (
      <KeyPanel
        summary={summary}
        objectives={objectives}
        area={area}
        highlight={highlight}
        onPick={({ row, ...to }) => goTo(to, { list: 'key', row })}
        returnTo={returnTo?.list === 'key' ? returnTo.row : undefined}
      />
    )

  const panelButton = (name: PanelName, text: ReactNode, label?: string) => (
    <button
      ref={buttons[name]}
      type="button"
      className="realm__panel-button"
      aria-label={label}
      aria-haspopup={inSheet ? 'dialog' : undefined}
      aria-expanded={panelOpen && panel === name}
      aria-controls={!inSheet && panelOpen && panel === name ? 'realm-panel' : undefined}
      onClick={() => (panelOpen && panel === name ? setPanelOpen(false) : openPanel(name))}
    >
      {text}
    </button>
  )

  return (
    <section>
      <p>
        <BackToRealms>← Realms</BackToRealms>
      </p>
      <h1 className="realm-heading">{realmHeading(summary)}</h1>
      {summary.isMirror && <GmMirrorLine mirror={summary} />}
      {summary.components && <p className="realm__components">{componentsLine(summary.components)}</p>}
      {summary.dangerModifier > 0 && <p className="realm__mismatch">Mismatched components: danger +{summary.dangerModifier}.</p>}
      <div className="actions realm__actions">
        <button ref={buttons.details} type="button" aria-haspopup="dialog" onClick={() => openDetails()}>
          Map details
        </button>
        {!summary.isMirror && <RealmMirrors original={summary} name={realmTitle(summary)} />}
        <ExportMenu
          summary={summary}
          areaId={areaId}
          structures={hasStructures ? { shown: showStructures, onChange: setShowStructures } : undefined}
          onPrompt={() => setPromptOpen(true)}
        />
      </div>
      {promptOpen && <PromptDialog realmId={summary.id} areaId={areaId} structures={showStructures} onClose={() => setPromptOpen(false)} />}
      {detailsOpen && (
        <MapDetailsModal
          mapId={summary.mapComponentId}
          name={summary.components?.mapName ?? realmTitle(summary)}
          fromRealm={realm}
          onShowMob={(spot) => {
            const { areaId, eventId, eventName } = spot.placement
            goTo({ areaId, id: eventId, name: `${eventId} ${eventName}` }, { list: 'details', row: spot })
          }}
          returnTo={returnTo?.list === 'details' ? returnTo.row : undefined}
          onClose={() => setDetailsOpen(false)}
        />
      )}
      <p className="visually-hidden" role="status">
        {destination && `Showing ${[destination.name, area && areaLabel(area.kind, area.floorNumber)].filter(Boolean).join(', ')}${destination.id ? ', on the map' : ''}.`}
      </p>

      <div className={panelOpen && !inSheet ? 'realm realm--with-panel' : 'realm'}>
        <div ref={map} className="realm__map">
          <div className="realm__toolbar">
            {hasStructures && (
              <label className="checkbox switch" title="Settlement buildings on the map and in every export">
                <span className="wide-only">Show structures</span>
                <span className="narrow-only">Structures</span>
                <input type="checkbox" role="switch" aria-label="Show structures" checked={showStructures} onChange={(e) => setShowStructures(e.target.checked)} />
              </label>
            )}
            <div className="realm__panel-buttons">
              {panelButton('objectives', <>Objectives <span className="muted">({objectives.length})</span></>)}
              {panelButton('key', 'Key')}
            </div>
          </div>
          <AreaTabs areas={summary.areas} selected={areaId} onSelect={selectArea}>
            <SvgViewer
              svg={svg.data}
              status={<MapStatus error={svg.error} />}
              highlight={highlight}
              target={destination}
              overlay={origin && destination && <BackChip to={listNames[origin.list]} from={destination} onBack={() => goBack(origin)} />}
            />
          </AreaTabs>
        </div>

        {inSheet ? (
          <BottomSheet open={panelOpen} onClose={() => setPanelOpen(false)} label={panelTitle} title={panelTitle}>
            {panelBody}
          </BottomSheet>
        ) : (
          panelOpen && (
            <aside className="realm__panel" id="realm-panel" aria-label={panelTitle}>
              <div className="realm__panel-header">
                <h2>{panelTitle}</h2>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Hide the panel"
                  title="Hide the panel, so the map can use the full width"
                  onClick={() => {
                    buttons[panel].current?.focus()
                    setPanelOpen(false)
                  }}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
              {panelBody}
            </aside>
          )
        )}
      </div>
    </section>
  )
}

/**
 * Over the map after a jump that closed its list: returns to the row it came from. It takes the focus and brings the
 * map into view once per jump, and not when the map is redrawn: by then the GM may be using something else.
 */
function BackChip({ to, from, onBack }: { to: string; from: Destination; onBack: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    button.current?.focus({ preventScroll: true })
    button.current?.closest('.svg-viewer')?.scrollIntoView?.({ block: 'center' })
  }, [from])
  return (
    <button ref={button} type="button" className="back-chip" onClick={onBack}>
      <span aria-hidden="true">‹</span>
      <span className="back-chip__to">Back to {to}</span> <small>{from.name}</small>
    </button>
  )
}

/** What a mirror holds, and what its original held. The original is a realm of the same map, so the flat list finds it. */
function GmMirrorLine({ mirror }: { mirror: RealmSummary }) {
  // Carried along, so the original's page still links back to the list this realm was opened from.
  const { state } = useLocation()
  const id = mirror.originalRealmId
  const original = useRealms({ mapId: mirror.mapComponentId, mirror: false, pageSize: 100 }, !!id).data?.items.find((r) => r.id === id)
  const held = original && whatItHolds(original)
  return (
    <MirrorLine holds={whatItHolds(mirror)}>
      {id && (
        <>
          Same map as{' '}
          <Link to={`/realms/${id}`} state={state}>
            the original
          </Link>
          {held && ` (${held})`}
        </>
      )}
    </MirrorLine>
  )
}
