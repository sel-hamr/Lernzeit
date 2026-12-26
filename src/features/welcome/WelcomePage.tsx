import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ArrowUpRight, Check, Moon, Palette, Sun } from 'lucide-react'
import { LogoMark } from '@/components/Logo'
import { storage } from '@/lib/browser'
import { ACCENTS, FOOTER, MENU, type Accent } from './content'
import { GetAccount, HowItWorks, Library, Method, Moments, Pace, Practice, Privacy, Questions, Tagline, Tools } from './Sections'
import { Closing, Hero } from './Stage'
import { FLOOR, LOOK_KEY, savedTheme, type Theme } from './look'
import './welcome.css'

/** The same title as index.html, which a visitor sees first. */
const TITLE = 'Lernzeit: learn German, French and English a little every day'

function savedLook(): { theme: Theme; accent: Accent } {
  const accent = (storage.get(LOOK_KEY) ?? '').split(' ')[1]
  return {
    theme: savedTheme(),
    accent: ACCENTS.find(({ id }) => id === accent)?.id ?? 'mint',
  }
}

/** Closes a small panel on Escape or a press outside of it. */
function useDismiss(open: boolean, close: () => void) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // The panel becomes inert, so the focus goes back to the button that opened it.
      box.current?.querySelector<HTMLElement>('[aria-expanded]')?.focus()
      close()
    }
    const press = (event: PointerEvent) => !box.current?.contains(event.target as Node) && close()
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', press)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', press)
    }
  })
  return box
}

function Header() {
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState({ top: true, stage: true })
  const box = useDismiss(open, () => setOpen(false))

  // Over a stage the bar is glass; over the page it is solid.
  useEffect(() => {
    const read = () => {
      const stage = [...document.querySelectorAll('.wl-stage')].some((element) => {
        const { top, bottom } = element.getBoundingClientRect()
        return top < 40 && bottom > 80
      })
      const top = window.scrollY < 24
      setPlace((was) => (was.top === top && was.stage === stage ? was : { top, stage }))
    }
    read()
    window.addEventListener('scroll', read, { passive: true })
    window.addEventListener('resize', read)
    return () => {
      window.removeEventListener('scroll', read)
      window.removeEventListener('resize', read)
    }
  }, [])

  return (
    <header className="wl-header" data-stage={place.stage} data-top={place.top}>
      <a className="wl-pill wl-brand" href="#top" aria-label="Lernzeit, to the top">
        <LogoMark size={22} />
        <b>Lernzeit</b>
        <span aria-hidden="true">
          <span>A little bit, every day</span>
        </span>
      </a>
      <div ref={box}>
        <Link className="wl-pill wl-login" to="/login">
          Log in
        </Link>
        <button type="button" className="wl-pill wl-burger" aria-expanded={open} aria-controls="wl-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
          <i />
          <i />
        </button>
        <nav id="wl-menu" className="wl-menu" data-open={open} inert={!open} aria-label="Page">
          {MENU.map(([label, href]) => (
            <a key={href} href={href} onClick={() => setOpen(false)}>
              {label}
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          ))}
        </nav>
      </div>
    </header>
  )
}

function LookControls({ theme, accent, onChange }: { theme: Theme; accent: Accent; onChange: (theme: Theme, accent: Accent) => void }) {
  const [open, setOpen] = useState(false)
  const box = useDismiss(open, () => setOpen(false))
  const name = ACCENTS.find(({ id }) => id === accent)!.name
  return (
    <div ref={box} className="wl-look">
      <div id="wl-accents" className="wl-accents" data-open={open} inert={!open} role="group" aria-label="Accent color">
        <p>Accent color</p>
        {ACCENTS.map((option) => (
          <button key={option.id} type="button" aria-pressed={option.id === accent} onClick={() => onChange(theme, option.id)}>
            <i style={{ background: option[theme] }} />
            <span>
              <b>{option.name}</b>
              {option.text}
            </span>
            {option.id === accent && <Check size={16} aria-hidden="true" />}
          </button>
        ))}
      </div>
      <button type="button" aria-expanded={open} aria-controls="wl-accents" aria-label={`Accent color: ${name}. Change accent color`} onClick={() => setOpen(!open)}>
        <Palette size={18} strokeWidth={1.7} aria-hidden="true" />
        <i />
      </button>
      <button type="button" aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => onChange(theme === 'dark' ? 'light' : 'dark', accent)}>
        {theme === 'dark' ? <Sun size={18} strokeWidth={1.7} aria-hidden="true" /> : <Moon size={18} strokeWidth={1.7} aria-hidden="true" />}
      </button>
    </div>
  )
}

function Footer() {
  return (
    <footer className="wl-footer">
      <div className="wl-width wl-footer-top">
        <div>
          <p className="wl-footer-brand">
            <LogoMark size={22} />
            Lernzeit
          </p>
          <p>Flashcards, stories and grammar for German, French and English, in one Library that a small group shares.</p>
        </div>
        {FOOTER.map(({ title, links }) => (
          <div key={title}>
            <h2>{title}</h2>
            <ul>
              {links.map(([label, href]) => (
                <li key={label}>
                  {href.startsWith('#') ? <a href={href}>{label}</a> : <Link to={href}>{label}</Link>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="wl-width wl-footer-end">
        <p>Lernzeit, German for “learning time”.</p>
      </div>
      <p className="wl-footer-word" aria-hidden="true">
        Lernzeit
      </p>
    </footer>
  )
}

/** The landing page: at / while signed out, and at /welcome for everyone. It has its own look, apart from the app's theme. */
export default function WelcomePage() {
  const [{ theme, accent }, setLook] = useState(savedLook)
  const look = `${theme} ${accent}`

  useEffect(() => {
    document.title = TITLE
    // The page loads after its address, so the browser had nothing to scroll to yet.
    const target = window.location.hash && document.getElementById(window.location.hash.slice(1))
    if (target) target.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    const bar = document.querySelector('meta[name="theme-color"]')
    const before = bar?.getAttribute('content')
    bar?.setAttribute('content', FLOOR[theme])
    return () => {
      if (before) bar?.setAttribute('content', before)
    }
  }, [theme])

  return (
    <div id="top" className={`wl ${theme === 'dark' ? 'wl-night' : ''}`} data-theme={theme} data-accent={accent}>
      <a className="wl-skip" href="#content">
        Skip to the content
      </a>
      <Header />
      <main>
        <Hero look={look} />
        <div id="content" tabIndex={-1} className="wl-page">
          <Practice />
          <Tagline />
          <Method />
          <Library />
          <HowItWorks />
          <Tools />
          <Privacy />
          <Moments />
          <Pace look={look} />
          <GetAccount />
          <Questions />
        </div>
        <Closing look={look} />
      </main>
      <Footer />
      <LookControls
        theme={theme}
        accent={accent}
        onChange={(nextTheme, nextAccent) => {
          storage.set(LOOK_KEY, `${nextTheme} ${nextAccent}`)
          setLook({ theme: nextTheme, accent: nextAccent })
        }}
      />
    </div>
  )
}
