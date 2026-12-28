import type { ReactNode } from 'react'
import { useModalDialog } from './useModalDialog'
import { useSwipeDown } from './useSwipeDown'

interface BottomSheetProps {
  open: boolean
  onClose: () => void
  /** The dialog's accessible name. */
  label: string | undefined
  /** The small title under the grab bar. */
  title?: ReactNode
  children: ReactNode
}

/**
 * A phone bottom sheet: a native modal `<dialog>` (useModalDialog) sliding up from the bottom, with a grab bar to drag
 * down or tap to close (useSwipeDown). The phone navigation's groups and the realm page's Objectives and Key use it.
 */
export function BottomSheet({ open, onClose, label, title, children }: BottomSheetProps) {
  const { shown, props } = useModalDialog(open, onClose)
  const { panel, handlers, onClickHandle } = useSwipeDown(onClose)

  return (
    <dialog {...props} className="app-sheet" aria-label={label}>
      {shown && (
        <div ref={panel} className="app-sheet__body">
          {/* Drag this strip down to close the sheet. The bar is also a button, for a tap or the keyboard. */}
          <div className="app-sheet__grab" data-testid="sheet-grab" {...handlers}>
            <button type="button" className="app-sheet__handle" aria-label="Close" onClick={onClickHandle}>
              <span aria-hidden="true" />
            </button>
            {title && <span className="nav-cards__title">{title}</span>}
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}
