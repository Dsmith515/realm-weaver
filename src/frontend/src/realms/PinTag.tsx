/** Marks the objective the GM pinned. The pushpin was drawn for this project. */
export function PinTag() {
  return (
    <span className="pin-tag" title="Pinned by the GM">
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 3h6l-1 6 4 4H6l4-4z" />
        <path d="M12 13v8" />
      </svg>{' '}
      GM pin
    </span>
  )
}
