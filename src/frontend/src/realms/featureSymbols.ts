/**
 * The pictures the map draws for the spawn point and each kind of feature, so a Key row and its marker match. The map's
 * copy is FeatureSymbols.cs; a backend test (FeatureSymbolTests) fails if the two lists differ, so change both and keep
 * one symbol per line.
 */
export const symbols: Record<string, { name: string; color: string; ink: string; path: string }> = {
  spawn: { name: 'Spawn point', color: '#ffffff', ink: '#111', path: 'M12 7l1.2 3.8L17 12l-3.8 1.2L12 17l-1.2-3.8L7 12l3.8-1.2zM12 3.5a8.5 8.5 0 0 1 8.5 8.5M12 20.5A8.5 8.5 0 0 1 3.5 12' },
  trap: { name: 'Trap', color: '#c0392b', ink: '#fff', path: 'M12 3.5 21.5 20h-19zM12 9.5v4.5M12 17h.01' },
  chest: { name: 'Chest', color: '#b7950b', ink: '#fff', path: 'M2.5 11h19v9h-19zM2.5 11V9a4 4 0 0 1 4-4h11a4 4 0 0 1 4 4v2M10.5 11v3h3v-3' },
  secretDoor: { name: 'Hidden door', color: '#6c3483', ink: '#fff', path: 'M6 21V4h12v17M3 21h18M14.5 12.5h.01' },
  stairsDown: { name: 'Stairs down', color: '#1f618d', ink: '#fff', path: 'M3 21h6v-5h6v-5h6M6 3v8M3 8l3 3 3-3' },
  stairsUp: { name: 'Stairs up', color: '#1f618d', ink: '#fff', path: 'M3 21h6v-5h6v-5h6M6 11V3M3 6l3-3 3 3' },
  dungeonEntrance: { name: 'Dungeon entrance', color: '#117a65', ink: '#fff', path: 'M3 21h6v-5h6v-5h6M6 3v8M3 8l3 3 3-3' },
  dungeonEntranceUp: { name: 'Dungeon entrance', color: '#117a65', ink: '#fff', path: 'M3 21h6v-5h6v-5h6M6 11V3M3 6l3-3 3 3' },
  landmark: { name: 'Landmark', color: '#555555', ink: '#fff', path: 'M12 4l8 8-8 8-8-8z' },
}

/** The symbol for a feature. On a dungeon floor the entrance is the way back out, so its arrow points up. */
export function symbolKey(kind: string, areaKind: string): string {
  if (kind === 'dungeonEntrance' && areaKind !== 'field') return 'dungeonEntranceUp'
  return kind in symbols ? kind : 'landmark'
}

export function symbolName(key: string): string {
  return symbols[key].name
}
