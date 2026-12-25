import { symbols } from './featureSymbols'

/** Decorative: the name always stands beside it. */
export function FeatureSymbol({ symbol }: { symbol: string }) {
  const { color, ink, path } = symbols[symbol]
  return (
    <svg className="feature-symbol" aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
      <rect x="0.5" y="0.5" width="17" height="17" rx="3.5" fill={color} stroke="#111" />
      <path d={path} transform="translate(3 3) scale(.5)" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
