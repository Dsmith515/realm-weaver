import { errorMessage } from '../api/client'
import { useComponents, useInventory, useSettings } from '../api/queries'
import { componentTypes, label } from '../api/types'
import componentsIcon from '../assets/icons/components.svg'
import { KindIcon } from '../components/KindIcon'
import { Modal } from '../components/Modal'
import { NavIcon } from '../nav/NavMenu'
import { SelfAddRow } from './SelfAddRow'

interface SupplyModalProps {
  playerId: string
  onClose: () => void
}

/**
 * Everything the GM lets players add to their own inventory, grouped by type.
 */
export function SupplyModal({ playerId, onClose }: SupplyModalProps) {
  const settings = useSettings()
  const assignable = useComponents({ assignable: true, pageSize: 200 })
  const inventory = useInventory(playerId)
  const enabled = settings.data?.playersCanSelfAssign ?? false

  const items = assignable.data?.items ?? []
  const groups = componentTypes
    .map((type) => ({ type, components: items.filter((c) => c.type === type) }))
    .filter((group) => group.components.length > 0)
  // Component id → how many the player has. The Player page already loaded this, so TanStack Query reuses it.
  const ownedById = new Map(inventory.data?.map((i) => [i.component.id, i.quantity]))

  return (
    <Modal
      title="Supplies"
      heading={
        <span className="modal-title">
          <NavIcon icon={componentsIcon} tone="soft" size={50} />
          <span className="modal-title__text">Supplies</span>
        </span>
      }
      onClose={onClose}
    >
      {!enabled && settings.data && <p className="muted">Your GM has turned off adding components yourself.</p>}
      {assignable.isPending && <p className="muted">Loading…</p>}
      {assignable.isError && <p className="error-text">{errorMessage(assignable.error)}</p>}
      {assignable.isSuccess && groups.length === 0 && <p className="muted">Nothing to add right now.</p>}

      {groups.map((group) => (
        <section key={group.type} aria-label={`${label(group.type)}s`} className="supply-group">
          {/* Sticks to the top of the modal body while you scroll through this group (pages.css). */}
          <h3 className="supply-group__head">
            <KindIcon kind={group.type} /> {label(group.type)}s <span className="supply-group__count">{group.components.length}</span>
          </h3>
          {group.components.map((component) => (
            <SelfAddRow key={component.id} playerId={playerId} component={component} owned={ownedById.get(component.id) ?? 0} enabled={enabled} />
          ))}
        </section>
      ))}

      <div className="actions">
        <button type="button" className="button--quiet" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  )
}
