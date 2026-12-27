import { describe, expect, it } from 'vitest'
import css from '../index.css?raw'

/**
 * Guards the contrast of the palettes in index.css, in every theme, so a colour change can't quietly make text
 * unreadable. The ratios are WCAG's: 4.5 for text, 3 for the edges of controls and the focus outline.
 */
const themes = ['ember', 'arcana', 'gilded', 'emerald', 'abyss', 'arcane', 'parchment']

/** Where page content sits, at rest. */
const surfaces = ['bg', 'bar', 'panel', 'surface', 'surface-2']

/** The legend's event colours, on the map's paper. */
const eventCategories = ['encounter', 'settlement', 'social', 'landmark', 'hazard', 'structure']

const textPairs: [text: string, backgrounds: string[]][] = [
  ['text', [...surfaces, 'surface-hover']],
  ['text-2', [...surfaces, 'surface-hover']],
  ['link', [...surfaces, 'surface-hover']],
  ['link-hover', [...surfaces, 'surface-hover']],
  ['completed', ['surface', 'surface-hover']],
  // Not on surface-hover: a hovered or selected row uses text-2 for its secondary text.
  ['muted', surfaces],
  ['accent-2-text', surfaces],
  ['on-accent', ['accent']],
  // The map's title, then its grid letters and legend.
  ['text', ['map-paper']],
  ['text-2', ['map-paper']],
  ['muted', ['map-paper']], // "Drawing the map…"
  ...eventCategories.map((c): [string, string[]] => [`event-${c}`, ['map-paper']]),
  ['on-accent-2', ['accent-2']],
]

const edgePairs: [edge: string, backgrounds: string[]][] = [
  ['accent', [...surfaces, 'surface-hover']], // the focus outline
  ['accent', ['map-paper']], // the focused map
  ['field-border', ['surface']], // a field's edge against its own inside
  ['rarity-common', ['surface']],
  ['rarity-uncommon', ['surface']],
  ['rarity-rare', ['surface']],
  ['rarity-epic', ['surface']],
  ['rarity-legendary', ['surface']],
  ['kind-needle', ['surface']],
  ['kind-thread', ['surface']],
  ['kind-coating', ['surface']],
  ['kind-map', ['surface']],
  ['kind-thimble', ['surface']],
]

describe.each(themes)('the %s theme', (theme) => {
  it.each(expand(textPairs))('reads %s on %s', (text, background) => {
    expect(contrast(colour(theme, text), colour(theme, background))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(expand(edgePairs))('shows %s against %s', (edge, background) => {
    expect(contrast(colour(theme, edge), colour(theme, background))).toBeGreaterThanOrEqual(3)
  })
})

function expand(pairs: [string, string[]][]): [string, string][] {
  return pairs.flatMap(([colour, backgrounds]) => backgrounds.map((b): [string, string] => [colour, b]))
}

/** A token's colour in a theme: the theme's own value, else the shared one, following var(--other) and color-mix(). */
function colour(theme: string, token: string): string {
  const value = tokens(`[data-theme='${theme}']`).get(token) ?? tokens(':root').get(token)
  if (!value) throw new Error(`--${token} isn't set in the ${theme} theme`)
  const alias = /^var\(--([\w-]+)\)$/.exec(value)
  if (alias) return colour(theme, alias[1])
  const mix = /^color-mix\(in srgb, var\(--([\w-]+)\) (\d+)%, (#[0-9a-f]{6})\)$/.exec(value)
  return mix ? mixed(colour(theme, mix[1]), Number(mix[2]) / 100, mix[3]) : value
}

/** The custom properties in the block whose selector ends with `selector` (index.css's own formatting). */
function tokens(selector: string): Map<string, string> {
  const start = css.split(/\r?\n/).findIndex((line) => line === `${selector} {`)
  if (start < 0) throw new Error(`No "${selector}" block in index.css`)
  const found = new Map<string, string>()
  for (const line of css.split(/\r?\n/).slice(start + 1)) {
    if (line === '}') break
    const token = /^\s*--([\w-]+):\s*([^;]+);/.exec(line)
    if (token) found.set(token[1], token[2].trim())
  }
  return found
}

/** `share` of colour `a`, the rest `b`, as color-mix(in srgb) does it. */
function mixed(a: string, share: number, b: string): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
  return `#${[1, 3, 5].map((i) => Math.round(channel(a, i) * share + channel(b, i) * (1 - share)).toString(16).padStart(2, '0')).join('')}`
}

function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (lighter + 0.05) / (darker + 0.05)
}

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Expected a #rrggbb colour, got "${hex}"`)
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
