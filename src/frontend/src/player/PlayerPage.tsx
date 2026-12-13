import { useState } from 'react'
import { errorMessage } from '../api/client'
import { useInventory, usePlayer } from '../api/queries'
import { label } from '../api/types'
import componentsIcon from '../assets/icons/components.svg'
import { describe } from '../catalog/describe'
import { KindIcon } from '../components/KindIcon'
import { RarityDot } from '../components/RarityDot'
import { NavIcon } from '../nav/NavMenu'
import { groupByType } from '../ritual/slots'
import { AttunementCard } from './AttunementCard'
import { ItemModal } from './ItemModal'
import { usePlayerSelection } from './playerContext'
import { SupplyModal } from './SupplyModal'

export function PlayerPage() {
  const { playerId } = usePlayerSelection()
  const player = usePlayer(playerId).data
  const [suppliesOpen, setSuppliesOpen] = useState(false)

  return (
    <section>
      <h1>Player</h1>
      {!playerId && <p>Choose or create a player in the header.</p>}
      {player && <p className="muted">Inventory of {player.name}.</p>}
      {playerId && (
        <button type="button" className="supplies-button" onClick={() => setSuppliesOpen(true)}>
          <NavIcon icon={componentsIcon} tone="soft" size={22} />
          Supplies
        </button>
      )}
      {player && <AttunementCard player={player} />}
      {playerId && <Inventory playerId={playerId} />}
      {playerId && suppliesOpen && <SupplyModal playerId={playerId} onClose={() => setSuppliesOpen(false)} />}
    </section>
  )
}

function Inventory({ playerId }: { playerId: string }) {
  const inventory = useInventory(playerId)
  const [openId, setOpenId] = useState<string>()
  if (inventory.isPending) return <p className="muted">Loading…</p>
  if (inventory.isError) return <p className="error-text">{errorMessage(inventory.error)}</p>
  const open = inventory.data.find((i) => i.component.id === openId)

  return (
    <div className="inventory-groups">
      {open && <ItemModal playerId={playerId} item={open} onClose={() => setOpenId(undefined)} />}
      {groupByType(inventory.data).map((group) => (
        <section key={group.type} aria-label={`${label(group.type)}s`} className="card">
          <h2>
            <KindIcon kind={group.type} size={22} /> {label(group.type)}s <span className="muted">({group.items.reduce((n, i) => n + i.quantity, 0)})</span>
          </h2>
          {group.items.length === 0 ? (
            <p className="muted">None yet.</p>
          ) : (
            <ul className="item-grid">
              {group.items.map((item) => (
                <li key={item.component.id} className={`item item--${item.component.type}`}>
                  <button type="button" className="item__open" onClick={() => setOpenId(item.component.id)} aria-label={`Open ${item.component.name}`}>
                    <strong>{item.component.name}</strong>
                  </button>
                  <span className="item__qty" aria-label={`Quantity ${item.quantity}`}>
                    ×{item.quantity}
                  </span>
                  <span className="item__meta muted">
                    <RarityDot rarity={item.component.rarity} />
                    <span>{describe(item.component)}</span>
                  </span>
                  {item.notes && <span className="item__notes">{item.notes}</span>}
                  {item.component.isArchived && <span className="badge">Retired</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}
