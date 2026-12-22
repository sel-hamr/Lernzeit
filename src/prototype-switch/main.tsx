// PROTOTYPE for issue 68: "How the switch looks and what it does".
// Three places for the Learning language switch (?variant=A|B|C) on three devices (?device=laptop|phone|android):
//   A: always in the shell (under the logo / in the header).  B: tabs on the pages it changes.  C: in the menu, as the heading of the pages it changes.
// What a switch does is the same in all three: see `switchTo`. State is in memory only.
import { useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import clsx from 'clsx'
import { BookA, BookOpen, ChartColumn, Check, ChevronDown, Copy, FileText, House, Languages, Menu, MessageCircleQuestionMark, Play, Search, Settings, SquareKanban, TextQuote, Timer, X } from 'lucide-react'
import '@fontsource/geist/400.css'
import '@fontsource/geist/500.css'
import '@fontsource/geist/600.css'
import '../index.css'
import './switch.css'
import { LogoMark } from '@/components/Logo'
import { LANGS, material, NAME, NATIVE, type Lang } from './data'

const VARIANTS = { A: 'Always in the shell', B: 'On the pages it changes', C: 'Heading in the menu' } as const
type V = keyof typeof VARIANTS
type Device = 'laptop' | 'phone' | 'android'
type PageId = 'today' | 'timer' | 'flashcards' | 'grammar' | 'stories' | 'sentences' | 'questions' | 'board' | 'docs' | 'history'
type Place = { page: PageId; story?: number; round?: { lang: Lang; at: number } }

const PAGES: Record<PageId, { label: string; short: string; icon: typeof House; follows: boolean }> = {
  today: { label: 'Today', short: 'Today', icon: House, follows: false },
  timer: { label: 'Focus timer', short: 'Timer', icon: Timer, follows: false },
  flashcards: { label: 'Flashcards', short: 'Cards', icon: Copy, follows: true },
  grammar: { label: 'Grammar', short: 'Grammar', icon: BookA, follows: true },
  stories: { label: 'Stories', short: 'Stories', icon: BookOpen, follows: true },
  sentences: { label: 'Sentences', short: 'Sentences', icon: TextQuote, follows: true },
  questions: { label: 'Questions', short: 'Q&A', icon: MessageCircleQuestionMark, follows: true },
  board: { label: 'Board', short: 'Board', icon: SquareKanban, follows: false },
  docs: { label: 'Docs', short: 'Docs', icon: FileText, follows: false },
  history: { label: 'History', short: 'History', icon: ChartColumn, follows: false },
}
const IDS = Object.keys(PAGES) as PageId[]
const FOLLOWS = IDS.filter((id) => PAGES[id].follows)

type App = {
  variant: V; device: Device; lang: Lang; place: Place; empty: boolean; toast: string | null; seconds: number
  go: (place: Place) => void; switchTo: (lang: Lang) => void
}

const start = new URLSearchParams(location.search)
const pick = <T extends string>(name: string, from: readonly T[]): T => {
  const value = start.get(name) as T
  return from.includes(value) ? value : from[0]
}

/* ---------- The switch, in its three shapes ---------- */

const Code = ({ lang, on }: { lang: Lang; on?: boolean }) => (
  <span aria-hidden className={clsx('flex size-6.5 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold tracking-wide', on ? 'bg-button-dark text-on-dark' : 'bg-track text-ink-2')}>{lang.toUpperCase()}</span>
)

function countLine(lang: Lang, empty: boolean) {
  const m = material(lang, empty)
  return m.cards.length ? `${m.decks.length} decks · ${m.stories.length} ${m.stories.length === 1 ? 'story' : 'stories'}` : 'No material yet'
}

function LanguageList({ app, onPick }: { app: App; onPick: () => void }) {
  return (
    <div role="radiogroup" aria-label="Learning language" className="flex flex-col gap-0.5">
      {LANGS.map((l) => (
        <button key={l} type="button" role="radio" aria-checked={l === app.lang} onClick={() => { app.switchTo(l); onPick() }} className={clsx('flex min-h-12 items-center gap-3 rounded-img px-2.5 py-1.5 text-left', l === app.lang ? 'bg-field' : 'hover:bg-field')}>
          <Code lang={l} on={l === app.lang} />
          <span className="flex flex-1 flex-col"><span className="text-body font-medium">{NAME[l]}</span><span className="text-chip text-muted">{countLine(l, app.empty)}</span></span>
          {l === app.lang && <Check size={16} strokeWidth={2.2} />}
        </button>
      ))}
    </div>
  )
}

function Popover({ app, children, className }: { app: App; children: (open: boolean) => ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={clsx('relative', className)}>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={`Learning language: ${NAME[app.lang]}`} onClick={() => setOpen(!open)} className="block w-full text-left">{children(open)}</button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute top-full left-0 z-40 mt-1.5 w-60 animate-rise rounded-section border border-line bg-main p-1.5 shadow-popup"><LanguageList app={app} onPick={() => setOpen(false)} /></div>
        </>
      )}
    </div>
  )
}

function Tabs({ app }: { app: App }) {
  return (
    <div role="radiogroup" aria-label="Learning language" className="flex w-fit rounded-full bg-track p-1">
      {LANGS.map((l) => <button key={l} type="button" role="radio" aria-checked={l === app.lang} onClick={() => app.switchTo(l)} className={clsx('h-9 rounded-full px-4 text-small font-medium', l === app.lang ? 'bg-main text-ink shadow-tab' : 'text-muted')}>{NAME[l]}</button>)}
    </div>
  )
}

/* ---------- Pages ---------- */

const Box = ({ children, className }: { children: ReactNode; className?: string }) => <section className={clsx('rounded-section border border-line bg-main p-5', className)}>{children}</section>
const Meaning = ({ lang, children }: { lang: Lang; children: string }) => (lang === 'en' ? <span lang="ar" dir="rtl" className="ar block">{children}</span> : <>{children}</>)

function Empty({ lang, what }: { lang: Lang; what: string }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-section border border-dashed border-line-strong px-6 py-14 text-center">
      <b className="text-section font-semibold">No {NAME[lang]} {what} yet</b>
      <span className="max-w-80 text-small text-muted">New {NAME[lang]} {what} show up here as soon as they are added. Your other languages are as you left them.</span>
    </div>
  )
}

function Title({ app, id, right }: { app: App; id: PageId; right?: ReactNode }) {
  const phoneTitle = app.device === 'android' && ['today', 'flashcards', 'stories', 'timer'].includes(id)
  const names = PAGES[id].follows && app.variant !== 'B' && app.device === 'laptop'
  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-10 items-center justify-between gap-3">
        {phoneTitle ? <span /> : <h1 className="text-title font-semibold">{names ? `${NAME[app.lang]} ${PAGES[id].label.toLowerCase()}` : PAGES[id].label}</h1>}
        {right}
      </div>
      {app.variant === 'B' && PAGES[id].follows && <Tabs app={app} />}
    </div>
  )
}

function Today({ app }: { app: App }) {
  const card = material(app.lang, app.empty).cards[0]
  const wide = app.device === 'laptop'
  return (
    <>
      <Title app={app} id="today" />
      <div className={clsx('grid gap-4', wide && 'grid-cols-[1.4fr_1fr]')}>
        <Box className="flex flex-col gap-3">
          <b className="text-section font-semibold">Daily goals</b>
          {[['German', 40, 60], ['French', 15, 30], ['Mathe', 0, 45]].map(([t, d, g]) => (
            <div key={t} className="flex flex-col gap-2 border-t border-line pt-3">
              <div className="flex justify-between text-body"><span className="font-medium">{t}</span><span className="text-muted">{d} of {g} min</span></div>
              <div className="h-1.5 rounded-full bg-track"><div className="h-full rounded-full bg-sage-dot" style={{ width: `${(Number(d) / Number(g)) * 100}%` }} /></div>
            </div>
          ))}
          <span className="text-chip text-muted">Every language together: a switch changes nothing here.</span>
        </Box>
        <div className="flex flex-col gap-3">
          {app.variant === 'B' && <Tabs app={app} />}
          <Box>
            <div className="text-chip text-muted">{NAME[app.lang]} word of the day</div>
            {card ? <><div className="text-[24px] font-semibold">{card.emoji} {card.word}</div><div className="text-body text-muted"><Meaning lang={app.lang}>{card.meaning}</Meaning></div></> : <div className="pt-1 text-body text-muted">A word shows up here once there are {NAME[app.lang]} cards.</div>}
          </Box>
          <Box><div className="text-chip text-muted">{NAME[app.lang]} flashcards practised</div><div className="text-section font-semibold">{app.lang === 'de' ? '24 cards · 9 min' : '0 cards'}</div></Box>
        </div>
      </div>
    </>
  )
}

function Flashcards({ app }: { app: App }) {
  const m = material(app.lang, app.empty)
  const practise = m.cards.length > 0 && <button type="button" onClick={() => app.go({ page: 'flashcards', round: { lang: app.lang, at: 0 } })} className="flex h-10 items-center gap-2 rounded-full bg-button-dark px-4 font-medium text-on-dark"><Play size={12} fill="currentColor" /> Practise</button>
  return (
    <>
      <Title app={app} id="flashcards" right={practise} />
      {m.cards.length ? (
        <>
          <div className="flex gap-4 overflow-x-auto border-b border-line text-body whitespace-nowrap">{['All', ...m.decks].map((d, i) => <span key={d} className={clsx('pb-2.5', i ? 'text-muted' : 'border-b-2 border-ink font-semibold')}>{d}</span>)}</div>
          <div className={clsx('grid gap-3', app.device === 'laptop' ? 'grid-cols-4' : 'grid-cols-2')}>
            {m.cards.map((c) => <div key={c.word} className="rounded-flash border border-line bg-main p-2 pb-3"><div className="flex h-24 items-center justify-center rounded-img bg-track text-[40px]">{c.emoji}</div><div className="px-1.5 pt-2 text-[15px] font-semibold">{c.word}</div><div className="px-1.5 text-small text-muted"><Meaning lang={app.lang}>{c.meaning}</Meaning></div></div>)}
          </div>
        </>
      ) : <Empty lang={app.lang} what="flashcards" />}
    </>
  )
}

function Stories({ app }: { app: App }) {
  const m = material(app.lang, app.empty)
  const story = app.place.story === undefined ? undefined : m.stories[app.place.story]
  if (story) return (
    <article className="flex max-w-160 flex-col gap-4">
      <button type="button" className="self-start text-small text-sage-ink" onClick={() => app.go({ page: 'stories' })}>‹ Stories</button>
      <h1 className="text-title font-semibold">{story.title}</h1><p className="text-[18px] leading-relaxed">{story.text}</p>
    </article>
  )
  return (
    <>
      <Title app={app} id="stories" />
      {m.stories.length ? m.stories.map((s, i) => <button key={s.title} type="button" onClick={() => app.go({ page: 'stories', story: i })} className="flex items-center justify-between rounded-section border border-line bg-main p-4 text-left"><b className="font-semibold">{s.title}</b><span className="rounded-full bg-track px-2.5 py-1 text-chip">{s.level}</span></button>) : <Empty lang={app.lang} what="stories" />}
    </>
  )
}

function Round({ app }: { app: App }) {
  const { lang, at } = app.place.round!
  const cards = material(lang, app.empty).cards
  const card = cards[at % cards.length]
  const [shown, setShown] = useState(false)
  const next = () => { setShown(false); app.go({ page: 'flashcards', round: { lang, at: at + 1 } }) }
  return (
    <div className="mx-auto flex w-full max-w-120 flex-col gap-4">
      <div className="flex items-center gap-3"><button type="button" aria-label="End round" onClick={() => app.go({ page: 'flashcards' })} className="flex size-10 items-center justify-center rounded-full bg-track"><X size={18} /></button><span className="flex-1 text-body text-muted">{NAME[lang]} · {at} rated</span></div>
      <Box className="flex flex-col items-center gap-4 text-center"><div className="flex h-40 w-full items-center justify-center rounded-img bg-track text-[64px]">{card.emoji}</div><span className="text-body text-muted">What is this in {NAME[lang]}?</span><b className={clsx('text-[26px] font-semibold', !shown && 'invisible')}>{card.word}</b></Box>
      {shown ? <div className="grid grid-cols-4 gap-2">{['Again', 'Hard', 'Good', 'Easy'].map((g) => <button key={g} type="button" onClick={next} className="h-12 rounded-row bg-track text-small font-medium">{g}</button>)}</div> : <button type="button" onClick={() => setShown(true)} className="h-12 rounded-full bg-button-dark font-medium text-on-dark">Show answer</button>}
    </div>
  )
}

const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

function Page({ app }: { app: App }) {
  const { page, round } = app.place
  if (round) return <Round app={app} />
  if (page === 'today') return <Today app={app} />
  if (page === 'flashcards') return <Flashcards app={app} />
  if (page === 'stories') return <Stories app={app} />
  if (page === 'timer') return <><Title app={app} id="timer" /><Box className="flex flex-col items-center gap-2 py-12"><span className="text-body text-muted">German · running</span><b className="text-timer font-semibold tabular-nums">{clock(app.seconds)}</b><span className="text-small text-muted">Counts for its Topic, whatever language is on.</span></Box></>
  if (PAGES[page].follows) {
    const rows = material(app.lang, app.empty).rows[page]
    return <><Title app={app} id={page} />{rows.length ? <Box className="flex flex-col py-1">{rows.map((r) => <div key={r} className="border-t border-line py-3.5 first:border-0">{r}</div>)}</Box> : <Empty lang={app.lang} what={PAGES[page].label.toLowerCase()} />}</>
  }
  return <><Title app={app} id={page} /><Box className="py-12 text-center text-muted">{PAGES[page].label} is the same in every language.</Box></>
}

/* ---------- Shells ---------- */

function NavRow({ app, id, onGo }: { app: App; id: PageId; onGo?: () => void }) {
  const { icon: Icon, label } = PAGES[id]
  const on = app.place.page === id
  return (
    <button type="button" onClick={() => { app.go({ page: id }); onGo?.() }} className={clsx('flex h-10 w-full items-center gap-2.5 rounded-img border px-3 text-body', on ? 'border-line bg-main font-semibold shadow-nav' : 'border-transparent text-ink-2')}>
      <Icon size={18} strokeWidth={1.7} /><span className="flex-1 text-left">{label}</span>{id === 'timer' && <span className="text-chip font-medium text-sage-ink tabular-nums">{clock(app.seconds)}</span>}
    </button>
  )
}

function Laptop({ app }: { app: App }) {
  const { variant, lang } = app
  return (
    <div className="flex min-h-dvh bg-sidebar">
      <aside className="flex w-60 shrink-0 flex-col gap-4 px-3.5 py-5">
        <div className="flex items-center gap-2 px-1"><LogoMark size={26} /><b className="text-[18px] font-semibold">Lernzeit</b></div>
        {variant === 'A' && <Popover app={app}>{() => <span className="flex h-12 items-center gap-2.5 rounded-img border border-line bg-main px-2.5 shadow-nav"><Code lang={lang} on /><span className="flex flex-1 flex-col leading-tight"><span className="text-chip text-muted">Learning</span><span className="text-body font-semibold">{NAME[lang]}</span></span><ChevronDown size={15} className="text-muted" /></span>}</Popover>}
        <div className="flex h-9 items-center gap-2 rounded-full border border-line bg-main px-3 text-small text-muted"><Search size={15} /> Search</div>
        <nav className="flex flex-col gap-0.5">
          {variant === 'C' ? (
            <>
              <NavRow app={app} id="today" /><NavRow app={app} id="timer" />
              <Popover app={app} className="mt-3 mb-1">{() => <span className="flex h-9 items-center gap-2 rounded-img px-3 text-small font-semibold hover:bg-main"><Languages size={15} className="text-muted" /><span className="flex-1">{NAME[lang]}</span><span className="flex items-center gap-1 text-chip font-normal text-muted">Change <ChevronDown size={13} /></span></span>}</Popover>
              <div className="ml-3 border-l border-line-strong pl-1.5">{FOLLOWS.map((id) => <NavRow key={id} app={app} id={id} />)}</div>
              <div className="mt-3 px-3 pb-1 text-chip text-muted">Every language</div>
              {(['board', 'docs', 'history'] as const).map((id) => <NavRow key={id} app={app} id={id} />)}
            </>
          ) : IDS.map((id) => <NavRow key={id} app={app} id={id} />)}
        </nav>
      </aside>
      <main className="min-w-0 flex-1 border-l border-line bg-main px-9 pt-8 pb-32"><div key={lang + app.place.page} className="mx-auto flex max-w-240 animate-fade-in flex-col gap-6"><Page app={app} /></div></main>
    </div>
  )
}

function Phone({ app }: { app: App }) {
  const { variant, lang, device, place } = app
  const [sheet, setSheet] = useState<'menu' | 'language' | null>(null)
  const android = device === 'android'
  const tabs: PageId[] = ['today', 'flashcards', 'stories', 'timer']
  // Practising fills the Android screen; on the web only the bottom bar goes.
  const header = !(android && (place.round || place.story !== undefined))
  const title = place.page === 'today' ? 'Guten Morgen' : PAGES[place.page].label
  return (
    <div className="flex min-h-dvh justify-center bg-track pt-5 pb-28">
      <div className={clsx('relative flex h-[780px] w-[390px] flex-col overflow-hidden rounded-[36px] border-[6px] border-ink bg-sidebar', android && 'lime')}>
        {header && (
          <header className={clsx('flex shrink-0 items-center gap-2 px-4', android ? 'h-18 pt-2' : 'h-14 border-b border-line')}>
            {android ? <span className="flex flex-1 flex-col"><b className={clsx('font-semibold', place.page === 'today' ? 'text-[20px]' : 'text-[28px] tracking-tight')}>{title}</b>{place.page === 'today' && <span className="text-small text-muted">Tuesday, 22 December</span>}</span> : <span className="flex flex-1 items-center gap-2"><LogoMark size={24} /><b className="text-[18px] font-semibold">Lernzeit</b></span>}
            {variant === 'A' && <button type="button" aria-label={`Learning language: ${NAME[lang]}`} onClick={() => setSheet('language')} className={clsx('flex items-center gap-1 rounded-full bg-main px-3 text-small font-semibold', android ? 'h-11' : 'h-9 border border-line')}>{lang.toUpperCase()}<ChevronDown size={14} className="text-muted" /></button>}
            <span className={clsx('flex items-center justify-center rounded-full', android ? 'size-11 bg-main' : 'size-10')}><Search size={19} strokeWidth={1.7} /></span>
            {!android && <button type="button" aria-label="Menu" onClick={() => setSheet('menu')} className="relative flex size-10 items-center justify-center"><Menu size={20} />{variant === 'C' && <span className="absolute -right-0.5 bottom-0 rounded-md bg-button-dark px-1 text-[9px] font-semibold text-on-dark">{lang.toUpperCase()}</span>}</button>}
          </header>
        )}
        <main className={clsx('flex-1 overflow-y-auto px-4 pt-4 pb-28', !android && 'bg-main')}><div key={lang + place.page} className="flex animate-fade-in flex-col gap-4"><Page app={app} /></div></main>
        {!place.round && header && (
          <nav className={clsx('absolute flex', android ? 'inset-x-3 bottom-3 h-16 items-center rounded-[28px] bg-main p-1.5 shadow-popup' : 'inset-x-0 bottom-0 h-15 border-t border-line bg-sidebar')}>
            {tabs.map((id) => { const { icon: Icon, short } = PAGES[id]; const on = place.page === id; return <button key={id} type="button" aria-label={short} onClick={() => app.go({ page: id })} className={clsx('flex h-full items-center justify-center gap-1.5 rounded-full text-[12px] font-semibold', android ? (on ? 'flex-2 bg-sage text-sage-ink' : 'flex-1 text-muted') : clsx('flex-1 flex-col', on ? 'text-ink' : 'text-muted'))}><Icon size={20} strokeWidth={1.8} />{(on || !android) && short}</button> })}
            {android && <button type="button" aria-label="Menu" onClick={() => setSheet('menu')} className="relative flex h-full flex-1 items-center justify-center text-muted"><Menu size={20} />{variant === 'C' && <span className="absolute top-2 right-2 rounded-md bg-button-dark px-1 text-[9px] font-semibold text-on-dark">{lang.toUpperCase()}</span>}</button>}
          </nav>
        )}
        {sheet && (
          <div className="absolute inset-0 z-20 flex flex-col justify-end bg-scrim" onClick={() => setSheet(null)}>
            <div role="dialog" aria-label={sheet === 'menu' ? 'Menu' : 'Learning language'} onClick={(e) => e.stopPropagation()} className="flex animate-rise flex-col gap-3 rounded-t-[28px] bg-main p-5 pb-8">
              <b className="text-section font-semibold">{sheet === 'menu' ? 'Menu' : 'Learning language'}</b>
              {sheet === 'language' ? <LanguageList app={app} onPick={() => setSheet(null)} /> : (
                <>
                  {variant === 'C' && <div className="flex flex-col gap-2"><span className="text-chip text-muted">Learning language</span><Tabs app={app} /></div>}
                  <div>{IDS.filter((id) => !tabs.includes(id)).map((id) => <NavRow key={id} app={app} id={id} onGo={() => setSheet(null)} />)}<div className="flex h-10 items-center gap-2.5 px-3 text-ink-2"><Settings size={18} strokeWidth={1.7} /> Settings</div></div>
                </>
              )}
            </div>
          </div>
        )}
        {app.toast && <Toast text={app.toast} className="absolute bottom-24" />}
      </div>
    </div>
  )
}

const Toast = ({ text, className }: { text: string; className: string }) => <div role="status" className={clsx('left-1/2 z-40 w-max max-w-[340px] -translate-x-1/2 animate-fade-in rounded-full bg-ink px-4 py-2.5 text-small font-medium text-main', className)}>{text}</div>

/* ---------- Prototype frame ---------- */

function Prototype() {
  const [variant, setVariant] = useState<V>(pick<V>('variant', ['A', 'B', 'C']))
  const [device, setDevice] = useState<Device>(pick<Device>('device', ['laptop', 'phone', 'android']))
  const [theme, setTheme] = useState(pick('theme', ['light', 'dark']))
  const [empty, setEmpty] = useState(start.get('english') === 'empty')
  const [lang, setLang] = useState<Lang>(pick('lang', LANGS))
  const [place, setPlace] = useState<Place>({ page: pick('page', IDS) })
  const [toast, setToast] = useState<string | null>(null)
  const [seconds, setSeconds] = useState(754)

  useEffect(() => { const t = setInterval(() => setSeconds((s) => s + 1), 1000); return () => clearInterval(t) }, [])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t) }, [toast])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    history.replaceState(null, '', `?${new URLSearchParams({ variant, device, theme, lang, page: place.page, english: empty ? 'empty' : 'full' })}`)
  }, [variant, device, theme, lang, place.page, empty])

  /** The behaviour being judged: stay on the page; an open item or round goes to that page's list; the timer runs on. */
  const switchTo = (next: Lang) => {
    if (next === lang) return
    if (place.round?.at) setToast(`${NAME[place.round.lang]} round ended · ${place.round.at} rated, saved`)
    setLang(next)
    setPlace({ page: place.page })
  }
  const app: App = { variant, device, lang, place, empty, toast, seconds, go: setPlace, switchTo }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? 2 : 0
      if (step) setVariant((v) => (['A', 'B', 'C'] as const)[(['A', 'B', 'C'].indexOf(v) + step) % 3])
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const choice = (on: boolean) => clsx('rounded-full px-3 py-1.5 text-chip font-medium', on ? 'bg-on-dark text-button-dark' : 'text-on-dark opacity-75 hover:opacity-100')
  return (
    <>
      {device === 'laptop' ? <><Laptop app={app} />{toast && <Toast text={toast} className="fixed bottom-24" />}</> : <Phone app={app} />}
      <nav aria-label="Prototype" className="fixed bottom-3 left-1/2 z-50 flex w-max max-w-[calc(100vw-16px)] -translate-x-1/2 flex-wrap justify-center gap-x-3 gap-y-1 rounded-[20px] bg-button-dark p-2 shadow-float">
        <span className="flex">{(Object.keys(VARIANTS) as V[]).map((v) => <button key={v} type="button" aria-pressed={v === variant} className={choice(v === variant)} onClick={() => setVariant(v)}>{v} · {VARIANTS[v]}</button>)}</span>
        <span className="flex">{([['laptop', 'Laptop'], ['phone', 'Phone (web)'], ['android', 'Android']] as const).map(([d, label]) => <button key={d} type="button" aria-pressed={d === device} className={choice(d === device)} onClick={() => setDevice(d)}>{label}</button>)}</span>
        <span className="flex"><button type="button" aria-pressed={empty} className={choice(empty)} onClick={() => setEmpty(!empty)}>English empty</button><button type="button" className={choice(false)} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Light' : 'Dark'}</button></span>
        <span className="w-full text-center text-chip text-on-dark opacity-75">On: {NAME[lang]} ({NATIVE[lang]}) · page: {PAGES[place.page].label}{place.story !== undefined && ' › story'}{place.round && ` › ${NAME[place.round.lang]} round, ${place.round.at} rated`} · timer {clock(seconds)}</span>
      </nav>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<Prototype />)
