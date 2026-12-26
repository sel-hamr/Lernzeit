import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowDown, ArrowRight } from 'lucide-react'
import { createBackdrop, type Backdrop } from './backdrop'
import type { Laptop } from './laptop'
import { LANGUAGES } from './content'
import { drawScreen } from './screen'
import { damp, lerp, narrowness, reducedMotion, scrolled, smoothstep, useFrame } from './motion'

/** The accent of the app on the laptop's screen, whatever the page's own. */
const LAPTOP_ACCENT = '#5fe3b0'

/** The theme and accent of the page. The canvases read their colours again when it changes. */
export type Look = string

const color = (styles: CSSStyleDeclaration, name: string) => styles.getPropertyValue(name).trim()

/** The moving light, sized to its parent. `onReady` gets the drawing side of it. */
function useBackdrop(look: Look) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const backdrop = useRef<Backdrop>(undefined)

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const made = createBackdrop(element)
    backdrop.current = made
    if (!made) return
    const fit = () => made.resize(element.clientWidth, element.clientHeight, Math.min(window.devicePixelRatio, 1.5))
    const observer = new ResizeObserver(fit)
    fit()
    observer.observe(element)
    element.dataset.ready = 'true'
    return () => {
      observer.disconnect()
      made.dispose()
      backdrop.current = undefined
    }
  }, [])

  useEffect(() => {
    if (!canvas.current) return
    const styles = getComputedStyle(canvas.current)
    backdrop.current?.color({
      base: color(styles, '--stage-base'),
      mid: color(styles, '--stage-mid'),
      glow: color(styles, '--stage-glow'),
      haze: color(styles, '--stage-haze'),
    })
  }, [look])

  return { canvas, backdrop }
}

/** The same light on its own, for the middle pace card. */
export function Light({ look }: { look: Look }) {
  const { canvas, backdrop } = useBackdrop(look)
  useFrame(canvas, (_dt, now) => backdrop.current?.draw(11.5 + (reducedMotion() ? 0 : now), 0, 0.99))
  return <canvas ref={canvas} className="wl-canvas" aria-hidden="true" />
}

/**
 * A tall section whose picture stays put while you scroll through it: the laptop opens (at the top of
 * the page) or closes (at its end).
 */
function Stage({ id, titleId, look, closing = false, children }: { id: string; titleId: string; look: Look; closing?: boolean; children: ReactNode }) {
  const section = useRef<HTMLElement>(null)
  const scene = useRef<HTMLCanvasElement>(null)
  const flat = useRef<HTMLCanvasElement>(null)
  const laptop = useRef<Laptop>(undefined)
  const { canvas, backdrop } = useBackdrop(look)
  const state = useRef({ at: -1, travel: 0, speed: 0, time: 4.2, x: 0, y: 0 })
  const pointer = useRef({ x: 0, y: 0 })

  useEffect(() => {
    const element = scene.current
    if (!element) return
    let gone = false
    let observer: ResizeObserver | undefined
    // Without WebGL, or when the 3D code cannot load, the screen alone takes the laptop's place.
    const showFlat = () => {
      if (gone || !flat.current) return
      drawScreen(flat.current, LAPTOP_ACCENT)
      flat.current.dataset.ready = 'true'
    }
    // The 3D code is large, so it loads after the page itself.
    void Promise.all([import('./laptop'), document.fonts.load("500 40px 'Geist'")])
      .then(([{ createLaptop }]) => {
        if (gone) return
        const made = createLaptop(element)
        if (!made) return showFlat()
        laptop.current = made
        paint(element, made)
        const fit = () => made.resize(element.clientWidth, element.clientHeight, Math.min(window.devicePixelRatio, 2))
        observer = new ResizeObserver(fit)
        fit()
        observer.observe(element)
        element.dataset.ready = 'true'
      })
      .catch((error: unknown) => {
        console.error('The laptop could not load:', error)
        showFlat()
      })
    return () => {
      gone = true
      observer?.disconnect()
      laptop.current?.dispose()
      laptop.current = undefined
    }
  }, [])

  useEffect(() => {
    if (scene.current && laptop.current) paint(scene.current, laptop.current)
  }, [look])

  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      pointer.current = { x: (event.clientX / window.innerWidth) * 2 - 1, y: (event.clientY / window.innerHeight) * 2 - 1 }
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => window.removeEventListener('pointermove', move)
  }, [])

  useFrame(section, (dt) => {
    const element = section.current
    if (!element) return
    const still = reducedMotion()
    const now = state.current
    const target = scrolled(element)
    now.at = now.at < 0 || still ? target : damp(now.at, target, 15, dt)
    const f = now.at
    const open = closing ? 1 - smoothstep(0.07, 0.808, f) : smoothstep(0, 0.68, f)
    const streaks = still ? 0 : smoothstep(0.15, 0.7, open)
    now.speed = damp(now.speed, 0.6 + Math.abs(target - f) * 18, 5, dt)
    now.travel += dt * streaks * (1.6 + now.speed * 2.6)
    if (!still) {
      now.time += dt
      now.x = damp(now.x, pointer.current.x, 3, dt)
      now.y = damp(now.y, pointer.current.y, 3, dt)
    }

    backdrop.current?.draw(now.time, open, lerp(0.93, 0.503, open))
    laptop.current?.draw({ open, travel: now.travel, speed: now.speed, streaks, pointerX: now.x, pointerY: now.y })

    const height = window.innerHeight
    const narrow = narrowness(window.innerWidth, height)
    // Without the 3D picture the word still goes where the lid would be.
    const top = laptop.current?.lidTop() ?? height * lerp(0.913, 0.27, open)
    const set = (name: string, value: string) => element.style.setProperty(name, value)
    set('--lid-y', `${top.toFixed(1)}px`)
    set('--word-y', `calc(${top.toFixed(1)}px - ${lerp(0.52, 0.772, open).toFixed(3)}em)`)
    set('--word-o', (smoothstep(0.06, 0.54, open) * 0.9).toFixed(3))
    set('--floor-y', `${(lerp(0.944, lerp(0.786, 0.61, narrow), open) * 100).toFixed(2)}%`)
    set('--floor-o', smoothstep(0.19, 0.63, open).toFixed(3))
    set('--copy-o', (closing ? smoothstep(0.6, 0.86, f) : 1 - smoothstep(0.07, 0.36, f)).toFixed(3))
    set('--hint-o', (1 - smoothstep(0, 0.06, f)).toFixed(3))
    // What has faded out must not be clickable or reachable with the keyboard.
    element.dataset.copy = String(closing ? f > 0.62 : f < 0.34)
  })

  return (
    <section ref={section} id={id} aria-labelledby={titleId} className={closing ? 'wl-stage wl-stage-close' : 'wl-stage'}>
      <div className="wl-stage-view">
        <canvas ref={canvas} className="wl-canvas" aria-hidden="true" />
        <div className="wl-word" aria-hidden="true">Lernzeit</div>
        <canvas ref={scene} className="wl-canvas" aria-hidden="true" />
        <canvas ref={flat} className="wl-flat" aria-hidden="true" />
        <div className="wl-floor" aria-hidden="true" />
        {children}
      </div>
    </section>
  )
}

function paint(element: HTMLElement, laptop: Laptop) {
  const styles = getComputedStyle(element)
  laptop.color({
    light: color(styles, '--day') === '1',
    accent: LAPTOP_ACCENT,
    glow: color(styles, '--stage-glow'),
    streak: color(styles, '--stage-streak'),
    core: color(styles, '--stage-core'),
  })
}

/** Each language in turn. All three are laid out, so the line keeps its width; with reduced motion the first one stays. */
function LanguageWord() {
  const [at, setAt] = useState(0)
  useEffect(() => {
    if (reducedMotion()) return
    const timer = setInterval(() => setAt((was) => (was + 1) % LANGUAGES.length), 2600)
    return () => clearInterval(timer)
  }, [])
  return (
    <span className="wl-language">
      {LANGUAGES.map((name, i) => (
        <span key={name} data-on={i === at}>
          {name}
        </span>
      ))}
    </span>
  )
}

export function Hero({ look }: { look: Look }) {
  return (
    <Stage id="stage" titleId="hero-title" look={look}>
      <div className="wl-hero">
        <h1 id="hero-title">
          <span className="sr-only">What could you say in German, French or English after thirty minutes a day?</span>
          <span aria-hidden="true">
            What could you say in <LanguageWord /> <br className="wl-wide" />
            after thirty minutes a day?
          </span>
        </h1>
        <p>Flashcards, short stories and grammar for German, French and English. Lernzeit asks for each word again before it fades.</p>
      </div>
      <p className="wl-hint">
        Scroll <ArrowDown size={14} aria-hidden="true" /> to open
      </p>
    </Stage>
  )
}

export function Closing({ look }: { look: Look }) {
  return (
    <Stage id="get-started" titleId="closing-title" look={look} closing>
      <div className="wl-closing">
        <h2 id="closing-title">
          Close the laptop knowing <br className="wl-wide" />
          ten words more
        </h2>
        <p>Log in, pick a language and do one short round. Lernzeit takes care of what comes next.</p>
        <div>
          <Link className="wl-button wl-button-stage" to="/login">
            Log in
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <a className="wl-button wl-button-glass" href="#account">
            Get an account
          </a>
        </div>
      </div>
    </Stage>
  )
}
