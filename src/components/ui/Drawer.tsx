import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { focusOnOpen } from './dialogFocus'

/** How far down the phone's drawer is dragged before letting go closes it. */
const CLOSE_AFTER = 90

/**
 * A panel for a long list: it slides in from the right, and on phones up from the bottom, where its
 * head can be dragged down to close it. Like Dialog it is a native modal <dialog>, so the focus stays
 * inside, and Escape or a click outside closes it.
 */
export function Drawer({ open, onClose, title, description, toolbar, children }: { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; /** Stays above the list while it scrolls. */ toolbar?: ReactNode; children?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const pressedOutside = useRef(false)
  const dragFrom = useRef<number | null>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      focusOnOpen(dialog)
    } else if (!open && dialog.open) dialog.close()
  }, [open])

  const drag = (e: React.PointerEvent) => (dragFrom.current === null ? 0 : Math.max(0, e.clientY - dragFrom.current))
  const endDrag = (e: React.PointerEvent) => {
    const by = drag(e)
    dragFrom.current = null
    if (ref.current) ref.current.style.translate = ''
    if (by > CLOSE_AFTER && e.type === 'pointerup') onClose()
  }

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-labelledby={titleId}
      onCancel={(e) => {
        // A dialog opened from the drawer passes its cancel up to this one: only the drawer's own closes it.
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        onClose()
      }}
      onPointerDown={(e) => {
        pressedOutside.current = e.target === ref.current
      }}
      onClick={(e) => {
        if (e.target === ref.current && pressedOutside.current) onClose()
      }}
      className="m-0 mt-auto h-[85dvh] max-h-none w-full max-w-none bg-transparent p-0 text-ink outline-none backdrop:bg-scrim open:animate-drawer-up md:mt-0 md:ml-auto md:h-dvh md:w-105 md:p-2 md:open:animate-drawer-in"
    >
      {open && (
        <div className="flex h-full flex-col overflow-hidden rounded-t-[14px] border border-line bg-main shadow-popup md:rounded-section">
          <div
            className="touch-none px-5 pt-2 pb-3 md:touch-auto md:pt-4"
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('button')) return
              dragFrom.current = e.clientY
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              if (dragFrom.current !== null && ref.current) ref.current.style.translate = `0 ${drag(e)}px`
            }}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong md:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <h2 id={titleId} className="text-[16px] font-semibold tracking-[-0.01em]">
                  {title}
                </h2>
                {description && <p className="text-small text-muted tabular-nums">{description}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="-mt-1 -mr-1.5 flex size-(--control-md) shrink-0 items-center justify-center rounded-row text-muted transition-colors hover:bg-field hover:text-ink"
              >
                <X size={18} strokeWidth={1.7} />
              </button>
            </div>
          </div>
          {toolbar && <div className="border-b border-line px-5 pb-3">{toolbar}</div>}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(12px,env(safe-area-inset-bottom))]">{children}</div>
        </div>
      )}
    </dialog>
  )
}
