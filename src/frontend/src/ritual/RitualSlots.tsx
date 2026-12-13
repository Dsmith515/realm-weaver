import { useDraggable, useDroppable } from '@dnd-kit/core'
import type { Component, InventoryItem, RitualPreview, RitualSlot } from '../api/types'
import { label } from '../api/types'
import { KindIcon } from '../components/KindIcon'
import { RarityDot } from '../components/RarityDot'
import { slotPreview, sourceLabel } from './slots'

interface SlotCardProps {
  slot: RitualSlot
  preview: RitualPreview | undefined
  chosen: boolean
  mismatched: boolean
  draggingType: string | undefined
  onClear: () => void
}

/** One of the four ritual slots. Accepts a dropped inventory item of the same type. */
export function SlotCard({ slot, preview, chosen, mismatched, draggingType, onClear }: SlotCardProps) {
  const { isOver, setNodeRef } = useDroppable({ id: slot })
  const filled = slotPreview(preview, slot)
  // An empty slot already says what to do, so only real problems (not owned, wrong id) are shown as errors.
  const issue = preview?.issues.find((i) => i.slot === slot && i.code !== 'missing')
  const accepts = draggingType === slot
  const source = filled ? sourceLabel(filled.source) : undefined

  const classes = ['slot']
  if (accepts) classes.push('slot--accepts')
  if (accepts && isOver) classes.push('slot--over')
  if (mismatched) classes.push('slot--mismatch')
  if (issue) classes.push('slot--issue')

  return (
    <section ref={setNodeRef} className={classes.join(' ')} aria-label={`${label(slot)} slot`}>
      <h2 className="slot__title">
        <KindIcon kind={slot} size={20} /> {label(slot)}
        {slot === 'map' && <span className="slot__hint"> (optional)</span>}
      </h2>
      {filled ? (
        <div className="slot__content">
          <strong>{filled.component.name}</strong>
          <span className="slot__meta">
            <RarityDot rarity={filled.component.rarity} /> · you have {filled.ownedQuantity}
          </span>
          {source && <span className="badge">{source}</span>}
          {mismatched && <span className="badge badge--warn">Mismatch</span>}
        </div>
      ) : (
        <p className="slot__empty">{slot === 'map' ? emptyMapText(preview) : 'Drag or click an item'}</p>
      )}
      {issue && <p className="error-text">{issue.message}</p>}
      {chosen && (
        <button type="button" className="button--quiet slot__clear" onClick={onClear} aria-label={`Clear the ${slot} slot`}>
          Clear
        </button>
      )}
    </section>
  )
}

/** A known recipe reopens its realm (ADR 0010), so an empty Map slot only promises a new map once the preview says so. */
function emptyMapText(preview: RitualPreview | undefined): string {
  return preview?.canPerform && preview.createsNewMap ? 'This recipe weaves a new map' : 'Leave empty to use the recipe.'
}

interface InventoryChipProps {
  item: InventoryItem
  selected: boolean
  onPick: (component: Component) => void
}

/**
 * An inventory item: drag it onto its slot, or click it to put it in (or take it out of) its slot. While it's dragged
 * it stays in place, dimmed, and a copy follows the pointer in the page's DragOverlay (RitualPage), which sits above
 * everything. The inventory panel scrolls on its own, so a chip moved inside it would be clipped at its edge.
 */
export function InventoryChip({ item, selected, onPick }: InventoryChipProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: item.component.id,
    data: { item },
  })

  return (
    <li>
      <button
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        type="button"
        className={`${chipClass(item, selected)}${isDragging ? ' chip--placeholder' : ''}`}
        aria-pressed={selected}
        onClick={() => onPick(item.component)}
      >
        <ChipLabel item={item} />
      </button>
    </li>
  )
}

/** The copy of a chip that follows the pointer while it's dragged. */
export function DraggedChip({ item, selected }: { item: InventoryItem; selected: boolean }) {
  return (
    <span className={`button ${chipClass(item, selected)} chip--dragging`}>
      <ChipLabel item={item} />
    </span>
  )
}

function chipClass(item: InventoryItem, selected: boolean) {
  return `chip chip--${item.component.type}${selected ? ' chip--selected' : ''}`
}

function ChipLabel({ item }: { item: InventoryItem }) {
  return (
    <>
      <KindIcon kind={item.component.type} />
      <span>{item.component.name}</span>
      {item.component.isConsumable && <span className="chip__qty">×{item.quantity}</span>}
    </>
  )
}
