// PROTOTYPE for issue 81: "How Arabic meanings show inside the English interface".
// Three variants (?variant=A|B|C), three fonts (?font=), laptop or phone width (?width=), light or dark (?theme=).
// Sample text only; nothing is read from or written to the Library.
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/geist/400.css'
import '@fontsource/geist/500.css'
import '@fontsource/geist/600.css'
import '../index.css'
import './arabic.css'
import { VariantA, VariantB, VariantC } from './variants'

const VARIANTS = { A: ['Right side', VariantA], B: ['Stays in place', VariantB], C: ['Two columns', VariantC] } as const
const FONTS = { plex: 'IBM Plex Sans Arabic', system: "The device's font", naskh: 'Noto Naskh Arabic' } as const
type V = keyof typeof VARIANTS
type F = keyof typeof FONTS

const start = new URLSearchParams(location.search)
const pick = <T extends string>(name: string, from: readonly T[]): T => {
  const value = start.get(name) as T
  return from.includes(value) ? value : from[0]
}

function App() {
  const [variant, setVariant] = useState<V>(pick<V>('variant', ['A', 'B', 'C']))
  const [font, setFont] = useState<F>(pick<F>('font', ['naskh', 'plex', 'system']))
  const [width, setWidth] = useState(pick('width', ['laptop', 'phone']))
  const [theme, setTheme] = useState(pick('theme', ['light', 'dark']))

  useEffect(() => {
    history.replaceState(null, '', `?${new URLSearchParams({ variant, font, width, theme })}`)
    document.documentElement.dataset.theme = theme
    document.documentElement.dataset.arabicFont = font
  }, [variant, font, width, theme])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? 2 : 0
      if (step) setVariant((v) => (['A', 'B', 'C'] as const)[(['A', 'B', 'C'].indexOf(v) + step) % 3])
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const [, Variant] = VARIANTS[variant]
  const choice = (on: boolean) => `rounded-full px-3 py-1.5 text-chip font-medium ${on ? 'bg-on-dark text-button-dark' : 'text-on-dark opacity-75 hover:opacity-100'}`
  return (
    <div className="min-h-dvh bg-main pb-40">
      <div className={`@container mx-auto px-4 pt-6 ${width === 'phone' ? 'max-w-[390px]' : 'max-w-[920px]'}`}>
        <Variant />
      </div>
      <nav aria-label="Prototype" className="fixed bottom-3 left-1/2 z-50 flex w-max max-w-[calc(100vw-16px)] -translate-x-1/2 flex-wrap justify-center gap-x-3 gap-y-1 rounded-[20px] bg-button-dark p-2 shadow-float">
        <span className="flex">{(Object.keys(VARIANTS) as V[]).map((v) => <button key={v} type="button" aria-pressed={v === variant} className={choice(v === variant)} onClick={() => setVariant(v)}>{v} · {VARIANTS[v][0]}</button>)}</span>
        <span className="flex">{(Object.keys(FONTS) as F[]).map((f) => <button key={f} type="button" aria-pressed={f === font} className={choice(f === font)} onClick={() => setFont(f)}>{FONTS[f]}</button>)}</span>
        <span className="flex">
          <button type="button" className={choice(false)} onClick={() => setWidth(width === 'phone' ? 'laptop' : 'phone')}>{width === 'phone' ? 'Show laptop' : 'Show phone'}</button>
          <button type="button" className={choice(false)} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Light' : 'Dark'}</button>
        </span>
      </nav>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
