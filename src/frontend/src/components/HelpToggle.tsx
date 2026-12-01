interface HelpToggleProps {
  topic: string
  /** The help text: a hover preview while the paragraph is hidden. */
  text: string
  open: boolean
  onToggle: () => void
  /** The id of the paragraph it shows and hides. */
  controls: string
}

export function HelpToggle({ topic, text, open, onToggle, controls }: HelpToggleProps) {
  return (
    <button
      type="button"
      className="help-toggle__button"
      aria-label={`Help: ${topic}`}
      aria-expanded={open}
      aria-controls={controls}
      title={open ? undefined : text}
      onClick={(e) => {
        e.preventDefault()
        onToggle()
      }}
    >
      ?
    </button>
  )
}
