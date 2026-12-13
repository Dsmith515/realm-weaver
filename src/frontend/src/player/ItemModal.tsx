import { useState } from 'react'
import { errorMessage } from '../api/client'
import { useDiscard, useSaveNotes, useSettings } from '../api/queries'
import type { InventoryItem } from '../api/types'
import { describe } from '../catalog/describe'
import { KindLabel } from '../components/KindLabel'
import { Modal } from '../components/Modal'
import { RarityDot } from '../components/RarityDot'
import { MapDetailsView } from '../maps/MapDetailsView'
import { SelfAddRow } from './SelfAddRow'

interface ItemModalProps {
  playerId: string
  item: InventoryItem
  onClose: () => void
}

/** An owned item up close: a map's seed, recipe and contents (the player's view), and the player's notes for any item. */
export function ItemModal({ playerId, item, onClose }: ItemModalProps) {
  const { component } = item
  const settings = useSettings()
  // "Add more" only makes sense for consumables the GM lets players add themselves, while self-add is on.
  const canAddMore = !component.isArchived && component.isConsumable && component.isPlayerAssignable && (settings.data?.playersCanSelfAssign ?? false)
  return (
    <Modal title={component.name} onClose={onClose}>
      <p className="muted">
        <KindLabel kind={component.type} /> · <RarityDot rarity={component.rarity} />
        {component.type !== 'map' && ` · ${describe(component)}`}
      </p>
      {component.description && <p>{component.description}</p>}
      {component.type === 'map' && <MapDetailsView mapId={component.id} audience="player" />}
      {component.isConsumable && (
        // Adding and discarding share one block above the line: the same stepper on the right in each row.
        <div className="stock">
          {canAddMore && (
            <section aria-label="Add more" className="add-more">
              <SelfAddRow playerId={playerId} component={component} owned={item.quantity} showName={false} enabled />
            </section>
          )}
          <DiscardRow key={`discard-${component.id}`} playerId={playerId} item={item} showOwned={!canAddMore} onEmptied={onClose} />
        </div>
      )}
      <NotesForm key={`notes-${component.id}`} playerId={playerId} item={item} />
      <div className="actions">
        <button type="button" className="button--quiet" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  )
}

/**
 * Throw away some of a consumable, laid out like the Add row above it: a stepper and a button on the right. Two steps,
 * since it can't be undone: choose how many and press Discard…, then confirm. Discarding the last one closes the modal
 * (the item leaves the inventory). Giving items to someone else belongs to the Campaign Manager.
 */
function DiscardRow({ playerId, item, showOwned, onEmptied }: { playerId: string; item: InventoryItem; showOwned: boolean; onEmptied: () => void }) {
  const [quantity, setQuantity] = useState(1)
  const [confirming, setConfirming] = useState(false)
  const [done, setDone] = useState<number>()
  const discard = useDiscard(playerId)
  const name = item.component.name
  // The stack can shrink while the modal is open (a ritual, another tab), so never ask for more than is held now.
  const clamp = (n: number) => Math.min(item.quantity, Math.max(1, n))
  const count = clamp(quantity)
  const busy = discard.isPending

  const confirm = () =>
    discard.mutate(
      { componentId: item.component.id, quantity: count },
      {
        onSuccess: (left) => {
          if (left.quantity === 0) {
            onEmptied()
            return
          }
          setDone(count)
          setConfirming(false)
          setQuantity(1)
        },
      },
    )

  return (
    <section className="self-add-row discard-row" aria-label="Discard">
      {showOwned && <span className="self-add-row__owned">Owned: {item.quantity}</span>}
      {done !== undefined && !confirming && (
        <span className="muted" role="status">
          Discarded {done}.
        </span>
      )}
      {confirming ? (
        <>
          <p className="discard-row__question">
            Throw away {count} × {name}? This can’t be undone.
          </p>
          <span className="self-add-row__controls">
            <button type="button" className="button--danger" onClick={confirm} disabled={busy}>
              Discard {count}
            </button>
            <button type="button" className="button--quiet" onClick={() => setConfirming(false)} disabled={busy}>
              Keep them
            </button>
          </span>
        </>
      ) : (
        <span className="self-add-row__controls">
          {item.quantity > 1 && (
            <>
              <button type="button" aria-label={`Fewer ${name} to discard`} disabled={count <= 1} onClick={() => setQuantity(clamp(count - 1))}>
                −
              </button>
              <input
                type="number"
                min={1}
                max={item.quantity}
                aria-label={`Quantity of ${name} to discard`}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
              />
              <button type="button" aria-label={`More ${name} to discard`} disabled={count >= item.quantity} onClick={() => setQuantity(clamp(count + 1))}>
                +
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setDone(undefined)
              discard.reset()
              setQuantity(count)
              setConfirming(true)
            }}
          >
            Discard…
          </button>
        </span>
      )}
      {discard.isError && (
        <span className="error-text" role="alert">
          {errorMessage(discard.error)}
        </span>
      )}
    </section>
  )
}

function NotesForm({ playerId, item }: { playerId: string; item: InventoryItem }) {
  const [notes, setNotes] = useState(item.notes ?? '')
  const save = useSaveNotes(playerId)
  const changed = notes !== (item.notes ?? '')

  return (
    <form
      className="form"
      aria-label="Notes"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate({ componentId: item.component.id, notes })
      }}
    >
      <label className="field__label">
        <span>Your notes</span>
        <textarea rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div className="actions">
        <button type="submit" className="button--primary" disabled={!changed || save.isPending}>
          Save notes
        </button>
        {save.isSuccess && !changed && <span className="muted">Saved.</span>}
        {save.isError && <span className="error-text">{errorMessage(save.error)}</span>}
      </div>
    </form>
  )
}
