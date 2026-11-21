import { useState } from 'react'
import { errorMessage } from '../api/client'
import { useSelfAdd } from '../api/queries'
import type { Component } from '../api/types'
import { describe } from '../catalog/describe'

/** The most a player can add at once. The API enforces the same limit (InventoryEndpoints.MaxSelfAddQuantity). */
const maxQuantity = 10

interface SelfAddRowProps {
  playerId: string
  /** A component the GM lets players add to their own inventory. */
  component: Component
  /** False when the GM has turned self-assign off: the row still shows, but its button is disabled. */
  enabled: boolean
  /** How many the player has now. Leave it out to hide the count. */
  owned?: number
  /** False inside the item's own modal, which already shows its name and description. */
  showName?: boolean
}

/**
 * One component a player can add to their own inventory: its name, a quantity (consumables only) and an Add button.
 * Each row keeps its own quantity and its own request, so adding one component doesn't disable the others.
 */
export function SelfAddRow({ playerId, component, enabled, owned, showName = true }: SelfAddRowProps) {
  const [quantity, setQuantity] = useState(1)
  const selfAdd = useSelfAdd(playerId)
  const locked = !enabled || selfAdd.isPending
  // Keep the amount between 1 and maxQuantity, whether it came from −/+ or was typed.
  const clamp = (n: number) => Math.min(maxQuantity, Math.max(1, n))
  const change = (by: number) => setQuantity((q) => clamp(q + by))

  return (
    <div className="self-add-row">
      {showName && (
        <span className="self-add-row__name">
          <strong>{component.name}</strong>
          <span className="muted">{describe(component)}</span>
        </span>
      )}
      {owned !== undefined && <span className="self-add-row__owned">Owned: {owned}</span>}
      <span className="self-add-row__controls">
        {component.isConsumable && (
          <>
            <button type="button" aria-label={`Fewer ${component.name}`} disabled={locked || quantity <= 1} onClick={() => change(-1)}>
              −
            </button>
            <input
              type="number"
              min={1}
              max={maxQuantity}
              aria-label={`Quantity of ${component.name}`}
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
            <button type="button" aria-label={`More ${component.name}`} disabled={locked || quantity >= maxQuantity} onClick={() => change(1)}>
              +
            </button>
          </>
        )}
        <button
          type="button"
          aria-label={`Add ${component.name}`}
          disabled={locked}
          onClick={() =>
            selfAdd.mutate(
              { componentId: component.id, quantity: component.isConsumable ? clamp(quantity) : 1 },
              // { onSuccess: () => setQuantity(1) },
            )
          }
        >
          Add
        </button>
      </span>
      {selfAdd.isError && (
        <span className="error-text" role="alert">
          {errorMessage(selfAdd.error)}
        </span>
      )}
    </div>
  )
}
