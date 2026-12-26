import type { ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { Logo, LogoMark } from '@/components/Logo'

const block = 'animate-pulse rounded-row bg-track motion-reduce:animate-none'

/**
 * The app's frame while its data is on the way: the sidebar and Today's boxes, still empty, with what
 * is loading in words. Signing in goes straight here, and the real app takes its place.
 */
export function AppSkeleton({ step, children }: { step?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-dvh bg-sidebar" aria-busy="true">
      <div aria-hidden className="hidden w-58 shrink-0 flex-col gap-4 px-2.5 py-3 md:flex">
        <Logo />
        <div className={`${block} h-8`} />
        <div className="flex flex-col gap-3.5 px-2.5 pt-1">
          {[64, 88, 72, 60, 80, 76, 84, 48, 60, 52].map((width, i) => (
            <div key={i} className="flex items-center gap-2.5">
              <div className={`${block} size-4`} />
              <div className={`${block} h-3`} style={{ width }} />
            </div>
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div aria-hidden className="flex h-14 items-center gap-2 border-b border-line px-4 md:hidden">
          <LogoMark size={24} />
          <span className="text-[18px] font-semibold tracking-[-0.01em]">Lernzeit</span>
        </div>
        <main className="flex-1 border-line bg-main px-4 pt-5 md:border-l md:px-8">
          <div className="mx-auto flex w-full max-w-320 flex-col gap-5">
            <div className="flex min-h-12 items-center gap-3">
              <LoaderCircle size={18} strokeWidth={1.8} aria-hidden className="shrink-0 animate-spin text-accent" />
              <div role="status" className="flex flex-col">
                <p className="text-body font-medium">Getting your library ready…</p>
                {step && <p className="text-small text-muted">{step}</p>}
              </div>
            </div>
            <div aria-hidden className="flex flex-col gap-5">
              <div className="flex flex-col rounded-section border border-line">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="flex h-14 items-center gap-3 border-t border-line px-5 first:border-t-0">
                    <div className={`${block} size-4.5`} />
                    <div className={`${block} h-3.5 w-32`} />
                    <div className={`${block} ml-auto h-7 w-20`} />
                  </div>
                ))}
              </div>
              <div className="h-20 rounded-section border border-line" />
              <div className="grid gap-4 md:grid-cols-[3fr_2fr]">
                <div className="h-44 rounded-section border border-line" />
                <div className="h-44 rounded-section border border-line" />
              </div>
            </div>
          </div>
        </main>
      </div>
      {children}
    </div>
  )
}
