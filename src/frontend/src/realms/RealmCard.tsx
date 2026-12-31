import { Link } from 'react-router'
import type { ReactNode } from 'react'
import type { MapFlags, RealmSummary } from '../api/types'
import { label } from '../api/types'
import type { FromRealmList } from './realmListAddress'
import { CompletedTag, RealmTags } from './RealmTags'
import { componentsLine, realmTitle, sourceOf, whatItHolds } from './realmText'

interface RealmCardProps {
  realm: RealmSummary
  flags?: MapFlags
  holdsMap?: boolean
  gm?: boolean
  /** The list's own address, so the realm's page can link back to it. */
  from: FromRealmList
  /** The realm's mirrors, folded at the foot of the card. */
  children?: ReactNode
}

/**
 * One realm in the Realms list. The name's link is the card's main link, and the CSS stretches it over the whole card
 * (docs/learning/css-realm-card.md). Its mirrors have links of their own, so the card itself can't be a link. A mirror
 * is only a card itself when the viewer can't see its original, so it says what it holds and doesn't name the original.
 */
export function RealmCard({ realm, flags, holdsMap, gm, from, children }: RealmCardProps) {
  return (
    <li className="realm-card">
      <div className="realm-card__top">
        <p className={`realm-card__biome biome--${realm.biome}`}>
          {label(realm.biome)} · {label(realm.kind)}
        </p>
        <CompletedTag count={realm.completionCount} />
      </div>
      <p>
        <Link className="realm-card__name" to={`/realms/${realm.id}`} state={from}>
          {realmTitle(realm)}
        </Link>
      </p>
      {realm.isMirror && whatItHolds(realm) && <p className="realm-card__holds">{whatItHolds(realm)}</p>}
      {realm.components && <p className="realm-card__components">{componentsLine(realm.components)}</p>}
      <div className="realm-card__foot">
        <p className="realm-card__facts">
          <span className="realm-card__threat">
            Threat {realm.threat}
            {realm.dangerModifier > 0 && (
              <>
                {' '}
                +{realm.dangerModifier}
                <span className="visually-hidden"> danger from mismatched components</span>
              </>
            )}
          </span>
          {' · '}
          {sourceOf(realm)}
        </p>
        <RealmTags realm={realm} flags={flags} holdsMap={holdsMap} gm={gm} />
      </div>
      {children}
    </li>
  )
}
