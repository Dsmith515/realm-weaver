import type { Rarity } from '../api/types'
import { label } from '../api/types'

/** A component's rarity: a dot in its colour, then its word. The word carries the meaning; the dot only adds colour. */
export function RarityDot({ rarity }: { rarity: Rarity }) {
  return (
    <span className={`rarity rarity--${rarity}`}>
      <span className="rarity__dot" aria-hidden="true" />
      {label(rarity)}
    </span>
  )
}