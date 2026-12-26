import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Dialog } from './Dialog'
import { Button } from './Button'
import { Field, Input } from './form'

/* ------------------------------------------------------------- Toasts ---- */

interface ToastItem {
  id: number
  message: ReactNode
  action?: { label: string; onClick: () => void }
  tone?: 'default' | 'error'
}

type ToastFn = (message: ReactNode, opts?: { action?: ToastItem['action']; tone?: ToastItem['tone']; duration?: number }) => void

/* ------------------------------------------------------------ Confirm ---- */

interface ConfirmOptions {
  title: string
  body?: ReactNode
  confirmLabel?: string
  danger?: boolean
  /** The owner must type this word before the confirm button works. */
  requireText?: string
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>

const FeedbackContext = createContext<{ toast: ToastFn; confirm: ConfirmFn } | null>(null)

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const nextId = useRef(1)
  const toastBox = useRef<HTMLDivElement>(null)
  // A modal dialog or drawer covers the page, so each new toast goes to the top layer, above it.
  useEffect(() => {
    if (toasts.length === 0) return
    toastBox.current?.hidePopover?.()
    toastBox.current?.showPopover?.()
  }, [toasts])
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null)
  const [typed, setTyped] = useState('')

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), [])

  const toast = useCallback<ToastFn>(
    (message, opts = {}) => {
      const id = nextId.current++
      setToasts((list) => [...list.slice(-2), { id, message, action: opts.action, tone: opts.tone }])
      setTimeout(() => dismiss(id), opts.duration ?? (opts.action ? 6000 : 3500))
    },
    [dismiss],
  )

  const confirm = useCallback<ConfirmFn>((opts) =>
      new Promise((resolve) => {
        setTyped('')
        setPending({ ...opts, resolve })
      }), [])

  const close = (value: boolean) => {
    pending?.resolve(value)
    setPending(null)
  }

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm])

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <div
        ref={toastBox}
        popover="manual"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-auto m-0 h-auto w-auto overflow-visible border-0 bg-transparent py-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 md:bottom-6"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={clsx(
              'pointer-events-auto flex max-w-md animate-rise items-center gap-3 rounded-[22px] py-2 pr-2 pl-4 text-small shadow-popup',
              t.tone === 'error' ? 'bg-red-soft text-red-ink' : 'bg-ink text-main',
              !t.action && 'pr-4',
            )}
          >
            <span className="min-w-0">{t.message}</span>
            {t.action && (
              <button
                type="button"
                onClick={() => {
                  t.action?.onClick()
                  dismiss(t.id)
                }}
                className="touch-target h-7 shrink-0 rounded-full px-3 font-medium underline-offset-2 hover:underline"
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
      <Dialog
        open={!!pending}
        onClose={() => close(false)}
        title={pending?.title ?? ''}
        size="sm"
        footer={
          <>
            {/* Enter must not delete something the moment the question opens. */}
            <Button variant="ghost" onClick={() => close(false)} data-autofocus={(pending?.danger && !pending.requireText) || undefined}>
              Cancel
            </Button>
            <Button variant={pending?.danger ? 'danger' : 'primary'} onClick={() => close(true)} disabled={!!pending?.requireText && typed.trim().toLowerCase() !== pending.requireText} data-autofocus={(!pending?.danger && !pending?.requireText) || undefined}>
              {pending?.confirmLabel ?? 'Confirm'}
            </Button>
          </>
        }
      >
        {pending?.body && <div className="text-body text-ink-2">{pending.body}</div>}
        {pending?.requireText && (
          <Field label={`Type ${pending.requireText} to confirm`} htmlFor="confirm-text" className="mt-4">
            <Input id="confirm-text" value={typed} onChange={(e) => setTyped(e.target.value)} data-autofocus autoComplete="off" />
          </Field>
        )}
      </Dialog>
    </FeedbackContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useFeedback() {
  const ctx = useContext(FeedbackContext)
  if (!ctx) throw new Error('useFeedback must be used inside FeedbackProvider')
  return ctx
}
