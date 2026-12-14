// PROTOTYPE: throwaway variant switcher for UI prototypes. Never ships: only rendered in dev.
import { useEffect } from 'react'
import { useSearchParams } from 'react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { isTypingTarget } from '@/lib/browser'

export function usePrototypeVariant(keys: string[]): string {
  const [params] = useSearchParams()
  const v = params.get('variant')
  return v && keys.includes(v) ? v : keys[0]
}

export function PrototypeSwitcher({ variants, current }: { variants: { key: string; name: string }[]; current: string }) {
  const [params, setParams] = useSearchParams()
  const at = Math.max(0, variants.findIndex((v) => v.key === current))
  const go = (step: number) => {
    const next = variants[(at + step + variants.length) % variants.length]
    const p = new URLSearchParams(params)
    p.set('variant', next.key)
    setParams(p, { replace: true })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!import.meta.env.DEV) return null
  const v = variants[at]
  return (
    <div className="fixed bottom-24 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-1 rounded-full bg-black px-2 py-1.5 text-white shadow-2xl ring-2 ring-fuchsia-500 md:bottom-6">
      <button type="button" onClick={() => go(-1)} className="flex size-8 items-center justify-center rounded-full hover:bg-white/15" aria-label="Previous variant">
        <ChevronLeft size={18} />
      </button>
      <span className="min-w-56 px-2 text-center text-sm font-medium">
        {v.key} ({v.name})
      </span>
      <button type="button" onClick={() => go(1)} className="flex size-8 items-center justify-center rounded-full hover:bg-white/15" aria-label="Next variant">
        <ChevronRight size={18} />
      </button>
    </div>
  )
}
