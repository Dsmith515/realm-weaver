import { useLayoutEffect, useRef, type ReactNode } from 'react'

interface ModalProps {
  /** The dialog's accessible name, and its heading unless `heading` is given. */
  title: string
  /** What the header bar shows, when it should differ from `title` (an icon, say, or shorter words). */
  heading?: ReactNode
  onClose: () => void
  children: ReactNode
}

/**
 * A native modal `<dialog>`: the browser handles the backdrop, focus trapping, Escape and returning focus to the
 * control that opened it. Clicking the backdrop or the × in the corner closes it too.
 *
 * The heading and the × sit in a solid header bar, and only the body under it scrolls, so content never slides
 * beneath the ×.
 */
export function Modal({ title, heading, onClose, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)

  // A layout effect, so the dialog is already open when an effect inside it moves the focus, and it closes (handing
  // focus back to its opener) before the page's own effects run.
  useLayoutEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => {
      if (dialog?.open) dialog.close()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <header className="modal__head">
        <h2 className="modal__heading">{heading ?? title}</h2>
        <button type="button" className="modal__close" aria-label="Close dialog" title="Close" onClick={onClose}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      <div className="modal__body">{children}</div>
    </dialog>
  )
}
