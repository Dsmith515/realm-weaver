import { describe, expect, it } from 'vitest'
import type { RealmScope } from '../api/queries'
import { readRealmList, realmListPath, writeRealmList } from './realmListAddress'

const tabs: RealmScope[] = ['all', 'quick', 'ritual']
const plain = { tab: 'all', q: undefined, kind: undefined, biome: undefined, mirror: undefined, rule: undefined, page: 1 }

describe('Realms page address', () => {
  it('reads back what it writes', () => {
    const view = { tab: 'quick', q: 'moss & wax', kind: 'dungeon', biome: 'forest', mirror: false, rule: 'unique', page: 3 } as const
    expect(readRealmList(new URLSearchParams(writeRealmList(view, tabs).toString()), tabs)).toEqual(view)
  })

  it('leaves the defaults out', () => {
    expect(writeRealmList(readRealmList(new URLSearchParams(), tabs), tabs).toString()).toBe('')
  })

  it.each(['tab=assigned', 'tab=nope', 'kind=castle', 'biome=moon', 'mirror=maybe', 'rule=x', 'page=0', 'page=-1', 'page=two', 'page=1.5', 'page=99999999999', 'q='])(
    'falls back to the default for %s',
    (search) => {
      expect(readRealmList(new URLSearchParams(search), tabs)).toEqual(plain)
    },
  )

  it('links back to the list a realm was opened from, or to the plain list', () => {
    expect(realmListPath({ realmList: '?tab=quick&page=2' })).toBe('/realms?tab=quick&page=2')
    for (const state of [null, undefined, {}, { realmList: '' }, { realmList: 7 }, 'text']) expect(realmListPath(state)).toBe('/realms')
  })
})
