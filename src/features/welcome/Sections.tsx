import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowUp, ArrowUpRight, Check, CornerDownRight, FileText, LogIn, Plug, Plus } from 'lucide-react'
import { LogoMark } from '@/components/Logo'
import { useMediaQuery } from '@/lib/browser'
import {
  ACCOUNT_STEPS, CARD_DEMO, CLAUDE_ASKS, FEATURES, FIGURES, GOAL_DEMO, LAYERS, METHOD, minutesADay, MOMENTS, PACES, PRACTICE, PRIVACY, QUESTIONS, RULE_DEMO, STEPS, STORY_DEMO, TAGLINE, TOOLS, type Figure,
} from './content'
import { clamp, damp, lerp, reducedMotion, scrolled, smoothstep, useFrame, useInView, useTyped } from './motion'
import { Light, type Look } from './Stage'

const vars = (values: Record<`--${string}`, string | number>) => values as CSSProperties

/** Scrolls a tall section to a share of its way, for the lists that follow the scroll. */
function scrollTo(section: HTMLElement | null, share: number) {
  if (!section) return
  const top = section.getBoundingClientRect().top + window.scrollY
  window.scrollTo({ top: top + (section.offsetHeight - window.innerHeight) * share, behavior: reducedMotion() ? 'auto' : 'smooth' })
}

function Heading({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  return (
    <div className="wl-heading">
      <h2 id={id}>{title}</h2>
      <p>{children}</p>
    </div>
  )
}

/** Text that types itself; its full length already takes up the space, and screen readers get it at once. */
function Typed({ text, running }: { text: string; running: boolean }) {
  const count = useTyped(text, running)
  return (
    <span className="wl-typed">
      <span className="wl-typed-full">{text}</span>
      <span className="wl-typed-now" aria-hidden="true">
        {text.slice(0, count)}
        <i />
      </span>
    </span>
  )
}

export function Practice() {
  return (
    <section className="wl-practice">
      <p>Everything you need to learn a language, in one calm place</p>
      <ul>
        {PRACTICE.map(({ icon: Icon, label }) => (
          <li key={label}>
            <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ---------- The method ---------- */

const TAGLINE_WORDS = TAGLINE.split(' ')

/** One large sentence whose words light up in reading order as it scrolls into view. */
export function Tagline() {
  const text = useRef<HTMLParagraphElement>(null)
  useFrame(text, () => {
    const element = text.current
    if (!element) return
    const { top, height } = element.getBoundingClientRect()
    // From the first line at 85% of the screen's height to the last one at 55%.
    const read = clamp((window.innerHeight * 0.85 - top) / (window.innerHeight * 0.3 + height))
    const lit = reducedMotion() ? TAGLINE_WORDS.length : Math.round(read * TAGLINE_WORDS.length)
    ;[...element.children].forEach((word, i) => ((word as HTMLElement).dataset.on = String(i < lit)))
  })
  return (
    <section className="wl-section wl-width">
      <p ref={text} className="wl-tagline">
        {TAGLINE_WORDS.map((word, i) => (
          <span key={i}>{word} </span>
        ))}
      </p>
    </section>
  )
}

function RecallDemo() {
  const [at, setAt] = useState(0)
  const [shown, setShown] = useState(false)
  const { ask, from, answer, to } = METHOD.recall.cards[at]
  const next = () => {
    if (shown) setAt((at + 1) % METHOD.recall.cards.length)
    setShown(!shown)
  }
  return (
    <div className="wl-recall">
      <p lang={from} dir={from === 'ar' ? 'rtl' : undefined}>
        {ask}
      </p>
      <p aria-live="polite" lang={shown ? to : undefined} data-on={shown}>
        {shown ? answer : <span className="wl-hidden">The answer is hidden</span>}
      </p>
      <button type="button" onClick={next}>
        {shown ? 'Next language' : 'Show the answer'}
      </button>
    </div>
  )
}

function SpaceDemo() {
  const list = useRef<HTMLUListElement>(null)
  const shown = useInView(list, { once: true })
  return (
    <ul ref={list} className="wl-gaps" data-on={shown} aria-label="When a word you know comes back, for example">
      {METHOD.space.gaps.map(([label, share], i) => (
        <li key={label}>
          {label}
          <i style={vars({ '--share': share, '--i': i })} />
        </li>
      ))}
    </ul>
  )
}

function ReadDemo() {
  return (
    <div className="wl-read" lang="fr">
      <b>{METHOD.read.story}</b>
      <p>{METHOD.read.sentence.split('*').map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</p>
    </div>
  )
}

export function Method() {
  return (
    <section id="method" aria-labelledby="method-title" className="wl-section wl-width">
      <Heading id="method-title" title="Three habits that make words stay">
        They are old and well tested. The hard part is keeping them up every day, so Lernzeit does the planning.
      </Heading>
      <ol className="wl-method">
        {[
          { ...METHOD.recall, demo: <RecallDemo /> },
          { ...METHOD.space, demo: <SpaceDemo /> },
          { ...METHOD.read, demo: <ReadDemo /> },
        ].map(({ name, title, text, demo }) => (
          <li key={name} className="wl-card">
            <div className="wl-well">{demo}</div>
            <p className="wl-method-name">{name}</p>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

/* ---------- Getting an account ---------- */

export function GetAccount() {
  return (
    <section id="account" aria-labelledby="account-title" className="wl-section wl-width">
      <Heading id="account-title" title="How to get an account">
        There is no public sign up. Lernzeit is for small groups who study together, and the Admin of a group adds each person.
      </Heading>
      <ol className="wl-account">
        {ACCOUNT_STEPS.map(({ title, text }, i) => (
          <li key={title} className="wl-card">
            <span className="wl-number" aria-hidden="true">
              {i + 1}
            </span>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ol>
      <p className="wl-account-end">
        <Link className="wl-button" to="/login">
          Log in
          <LogIn size={16} aria-hidden="true" />
        </Link>
        Already added? You are ready to go.
      </p>
    </section>
  )
}

/* ---------- The Library: four windows on a drum ---------- */

function Window({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="wl-window">
      <div className="wl-window-bar" aria-hidden="true">
        <i />
        <i />
        <i />
        <span>{title}</span>
      </div>
      {children}
    </div>
  )
}

function CardDemo({ active }: { active: boolean }) {
  const [tab, setTab] = useState(0)
  return (
    <Window title="New card">
      <div className="wl-prompt">
        {CARD_DEMO.prompt}
        <span>
          <ArrowUp size={16} aria-hidden="true" />
        </span>
      </div>
      <div className="wl-well wl-draft">
        <p>{CARD_DEMO.title}</p>
        <Typed text={CARD_DEMO.tabs[tab][1]} running={active} />
      </div>
      <div className="wl-tabs" role="group" aria-label="Side of the card">
        {CARD_DEMO.tabs.map(([label], i) => (
          <button key={label} type="button" aria-pressed={i === tab} onClick={() => setTab(i)}>
            {label}
          </button>
        ))}
      </div>
    </Window>
  )
}

function StoryDemo() {
  const [point, setPoint] = useState(-1)
  return (
    <Window title="Stories">
      <ul className="wl-files">
        {STORY_DEMO.stories.map(([title, words, language], i) => (
          <li key={title} data-on={i === point}>
            <FileText size={18} strokeWidth={1.6} aria-hidden="true" />
            <b lang={language}>{title}</b>
            {words}
          </li>
        ))}
      </ul>
      <ol className="wl-well wl-points" onPointerLeave={() => setPoint(-1)}>
        {STORY_DEMO.points.map((text, i) => (
          <li key={text} onPointerEnter={() => setPoint(i)}>
            <span className="wl-number">{i + 1}</span>
            {text}
          </li>
        ))}
      </ol>
    </Window>
  )
}

function RuleDemo({ active }: { active: boolean }) {
  return (
    <Window title="Grammar">
      <div className="wl-chat" data-on={active}>
        <p className="wl-ask">{RULE_DEMO.question}</p>
        <div className="wl-answer">
          <p>{RULE_DEMO.answer}</p>
          <ul>
            {RULE_DEMO.sources.map((source, i) => (
              <li key={source} className="wl-source">
                <span className="wl-number">{i + 1}</span>
                {source}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Window>
  )
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="wl-switch" onClick={() => onChange(!on)}>
      <span />
    </button>
  )
}

function GoalDemo() {
  const [on, setOn] = useState(GOAL_DEMO.map((goal) => goal.on))
  return (
    <Window title="Goals">
      <ul className="wl-goals">
        {GOAL_DEMO.map(({ icon: Icon, title, text }, i) => (
          <li key={title}>
            <span className="wl-round" data-on={on[i]}>
              <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
            </span>
            <span>
              <b>{title}</b>
              {text}
            </span>
            <Switch on={on[i]} label={title} onChange={(next) => setOn(on.map((was, at) => (at === i ? next : was)))} />
          </li>
        ))}
      </ul>
    </Window>
  )
}

const demo = (index: number, active: boolean) =>
  [<CardDemo key="cards" active={active} />, <StoryDemo key="stories" />, <RuleDemo key="rule" active={active} />, <GoalDemo key="goals" />][index]

const LIBRARY_TITLE = 'One place for the words you want to keep'
/** The drum the windows sit on: its radius in px and the angle between two of them. */
const RADIUS = 420
const STEP = 62

function Drum() {
  const section = useRef<HTMLElement>(null)
  const windows = useRef<(HTMLDivElement | null)[]>([])
  const rows = useRef<(HTMLLIElement | null)[]>([])
  const turn = useRef(-1)
  const [active, setActive] = useState(0)

  useFrame(section, (dt) => {
    const element = section.current
    if (!element) return
    // Each window rests for a while, then the drum turns to the next one.
    const at = scrolled(element) * (FEATURES.length - 1)
    const target = Math.floor(at) + smoothstep(0.26, 0.78, at % 1)
    turn.current = turn.current < 0 || reducedMotion() ? target : damp(turn.current, target, 9, dt)
    windows.current.forEach((window, i) => {
      if (!window) return
      const degrees = (i - turn.current) * STEP
      const angle = (degrees * Math.PI) / 180
      window.style.transform = `translate3d(0, ${(Math.sin(angle) * RADIUS).toFixed(2)}px, ${((Math.cos(angle) - 1) * RADIUS).toFixed(2)}px) rotateX(${(-degrees).toFixed(2)}deg)`
      window.style.zIndex = String(10 - Math.round(Math.abs(i - turn.current) * 2))
      window.style.setProperty('--shade', Math.min(0.78, (Math.abs(degrees) / STEP) * 0.52).toFixed(3))
      window.inert = Math.abs(degrees) > 31
      window.dataset.turned = String(Math.abs(degrees) > 90)
      window.style.visibility = Math.abs(degrees) > 110 ? 'hidden' : 'visible'
    })
    rows.current.forEach((row, i) => {
      const on = clamp(1 - Math.abs(i - turn.current)).toFixed(3)
      row?.style.setProperty('--on', on)
      row?.style.setProperty('--open', `${on}fr`)
    })
    const nearest = Math.round(turn.current)
    if (nearest !== active) setActive(nearest)
  })

  return (
    <section ref={section} id="library" aria-labelledby="library-title" className="wl-library">
      <div className="wl-library-view wl-width">
        <div>
          <h2 id="library-title">{LIBRARY_TITLE}</h2>
          <ol className="wl-features">
            {FEATURES.map(({ title, text }, i) => (
              <li key={title} ref={(row) => void (rows.current[i] = row)}>
                <button type="button" aria-current={i === active} onClick={() => scrollTo(section.current, i / (FEATURES.length - 1))}>
                  <span className="wl-feature-number">{i + 1}</span>
                  <span className="wl-feature-title">{title}</span>
                  <span className="wl-feature-text">
                    <span>
                      <span>{text}</span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div className="wl-drum">
          {FEATURES.map(({ title }, i) => (
            <div key={title} ref={(window) => void (windows.current[i] = window)} className="wl-drum-item">
              {demo(i, i === active)}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function LibraryItem({ index }: { index: number }) {
  const item = useRef<HTMLLIElement>(null)
  const inView = useInView(item, { once: true })
  return (
    <li ref={item}>
      {demo(index, inView)}
      <h3>{FEATURES[index].title}</h3>
      <p>{FEATURES[index].text}</p>
    </li>
  )
}

/** The drum needs room, so a narrow screen lists the windows instead. */
export function Library() {
  const wide = useMediaQuery('(min-width: 1024px)')
  if (wide) return <Drum />
  return (
    <section id="library" aria-labelledby="library-title" className="wl-section wl-width">
      <h2 id="library-title">{LIBRARY_TITLE}</h2>
      <ul className="wl-library-list">
        {FEATURES.map(({ title }, i) => (
          <LibraryItem key={title} index={i} />
        ))}
      </ul>
    </section>
  )
}

/* ---------- How it works: three sheets that lift apart ---------- */

const SPARKS = [[27, 40], [47, 57], [62, 32], [83, 47], [38, 74]]
const LINES = [[36, true], [100, false], [93, false], [82, false], [100, false], [63, false]] as const

export function HowItWorks() {
  const section = useRef<HTMLElement>(null)
  const [active, setActive] = useState(0)
  const wide = useMediaQuery('(min-width: 1024px)')

  useFrame(section, () => {
    const element = section.current
    if (!element) return
    const f = wide ? scrolled(element) : 0.5
    element.style.setProperty('--spin', `${lerp(-42, -28, wide ? f : 0.5).toFixed(2)}deg`)
    element.style.setProperty('--gap', wide ? smoothstep(0, 0.55, f).toFixed(4) : '1')
    const next = Math.min(2, Math.floor(f * 3))
    if (wide && next !== active) setActive(next)
  })

  return (
    <section ref={section} id="how-it-works" aria-labelledby="how-title" className="wl-how">
      <div className="wl-how-view wl-width">
        <div className="wl-sheets" aria-hidden="true">
          <div className="wl-sheets-stack">
            {LAYERS.map((label, i) => (
              <div key={label} className="wl-sheet" data-on={i === active} style={vars({ '--level': i })}>
                {i === 0 && <div className="wl-tiles">{Array.from({ length: 8 }, (_, tile) => <i key={tile} />)}</div>}
                {i === 1 && (
                  <div className="wl-dots">
                    {SPARKS.map(([x, y]) => (
                      <i key={x} style={{ left: `${x}%`, top: `${y}%` }} />
                    ))}
                  </div>
                )}
                {i === 2 && (
                  <div className="wl-lines">
                    {LINES.map(([width, main], line) => (
                      <i key={line} data-main={main} style={{ width: `${width}%` }} />
                    ))}
                  </div>
                )}
                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h2 id="how-title">
            Three layers <br className="wl-wide" />
            between a new word <br className="wl-wide" />
            and knowing it
          </h2>
          <ol className="wl-steps">
            {STEPS.map(({ title, text }, i) => (
              <li key={title} data-on={!wide || i === active} onClick={wide ? () => scrollTo(section.current, (i + 0.5) / 3) : undefined}>
                <span>{i + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}

/* ---------- Tools: everything runs into the same Library ---------- */

interface Diagram {
  width: number
  height: number
  hub: [number, number]
  hubSize: number
  /** Centres of the six tools on the first side; the other side mirrors them. */
  nodes: [number, number][]
  /** Lines of the first side, each drawn from its outer tool to the hub. */
  lines: string[]
  /** Where the lines meet the hub. */
  ports: [number, number][]
}

const WIDE: Diagram = {
  width: 1120,
  height: 467.4,
  hub: [560, 233.7],
  hubSize: 109.5,
  nodes: [[207.7, 33.7], [380.7, 128.7], [33.7, 233.7], [207.7, 233.7], [207.7, 433.7], [380.7, 338.7]],
  lines: [
    'M207.7 33.7C290 33.7 330 88 380.7 128.7S440 212.7 505.3 212.7',
    'M33.7 233.7H505.3',
    'M207.7 433.7C290 433.7 330 379 380.7 338.7S440 254.7 505.3 254.7',
  ],
  ports: [[505.3, 212.7], [505.3, 233.7], [505.3, 254.7]],
}
const NARROW: Diagram = {
  width: 350,
  height: 736,
  hub: [175, 368],
  hubSize: 98.7,
  nodes: [[53.9, 134.9], [107.9, 241.9], [174.9, 26.9], [174.9, 134.9], [295.9, 134.9], [241.9, 241.9]],
  lines: [
    'M53.9 134.9C53.9 190 78 214 107.9 241.9S157 278 157 318.6',
    'M175 26.9V318.6',
    'M295.9 134.9C295.9 190 272 214 241.9 241.9S193 278 193 318.6',
  ],
  ports: [[157, 318.6], [175, 318.6], [193, 318.6]],
}

/** From the hub down through the MCP server to the panel about Claude, 5% of the width below the diagram. */
const MCP_LINE = 'M560 523.4V288.4'

function AskClaude() {
  return (
    <div className="wl-mcp">
      <div className="wl-mcp-head">
        <span className="wl-round" data-on>
          <Plug size={20} strokeWidth={1.7} aria-hidden="true" />
        </span>
        <div>
          <h3>Connect Claude through the MCP server</h3>
          <p>
            Ask in your own words, and Claude does the rest. It sees the Library and your own progress, never anyone else’s. Only an Admin’s Claude can change the Library.
          </p>
        </div>
      </div>
      <ul>
        {CLAUDE_ASKS.map(({ icon: Icon, title, ask }) => (
          <li key={title}>
            <h4>
              <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
              {title}
            </h4>
            <p>“{ask}”</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Tools() {
  const diagram = useRef<HTMLDivElement>(null)
  const shown = useInView(diagram, { once: true, rootMargin: '0px 0px -18% 0px' })
  const live = useInView(diagram)
  const wide = useMediaQuery('(min-width: 768px)')
  const { width, height, hub, hubSize, nodes, lines, ports } = wide ? WIDE : NARROW
  const mirror = wide ? `translate(${width} 0) scale(-1 1)` : `translate(0 ${height}) scale(1 -1)`
  const place = ([x, y]: [number, number], other: boolean) => {
    const at: [number, number] = other ? (wide ? [width - x, y] : [x, height - y]) : [x, y]
    return { left: `${(at[0] / width) * 100}%`, top: `${(at[1] / height) * 100}%` }
  }
  return (
    <section id="tools" aria-labelledby="tools-title" className="wl-section wl-width">
      <Heading id="tools-title" title="Every tool around the same Library">
        Stories mark the words your cards taught you, grammar explains them, and the timer counts every minute towards your goal.
      </Heading>
      <div ref={diagram} className="wl-diagram" data-shown={shown} data-live={live} style={{ aspectRatio: `${width} / ${height}` }}>
        <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          {[false, true].map((other) => (
            <g key={String(other)} transform={other ? mirror : undefined}>
              {lines.map((line, i) => (
                <g key={line} style={vars({ '--i': i + (other ? 3 : 0) })}>
                  <path d={line} pathLength={1} className="wl-line" />
                  <path d={line} pathLength={1} className="wl-pulse" />
                </g>
              ))}
              {ports.map(([x, y]) => (
                <circle key={`${x}${y}`} cx={x} cy={y} r={3.7} />
              ))}
            </g>
          ))}
          {wide && (
            <g style={vars({ '--i': 6 })}>
              <path d={MCP_LINE} pathLength={1} className="wl-line" />
              <path d={MCP_LINE} pathLength={1} className="wl-pulse" />
              <circle cx={hub[0]} cy={288.4} r={3.7} />
            </g>
          )}
        </svg>
        <ul>
          {TOOLS.map(({ icon: Icon, label, color }, i) => (
            <li key={label} style={{ ...place(nodes[i % 6], i > 5), ...vars({ '--i': i, '--tool': color }) }}>
              <span>
                <Icon strokeWidth={1.9} aria-hidden="true" />
              </span>
              <small>{label}</small>
            </li>
          ))}
          {wide && (
            <li className="wl-mcp-node" style={{ ...place([hub[0], 400], false), ...vars({ '--i': 12, '--tool': 'var(--accent)' }) }}>
              <span>
                <Plug strokeWidth={1.9} aria-hidden="true" />
              </span>
              <small>MCP server</small>
            </li>
          )}
        </ul>
        <div className="wl-hub" aria-hidden="true" style={{ ...place(hub, false), width: `${(hubSize / width) * 100}%` }}>
          <i />
          <i />
          <i />
          <span className="wl-night">
            <LogoMark size={45} />
          </span>
        </div>
      </div>
      <AskClaude />
    </section>
  )
}

/* ---------- Cards that lean towards the pointer ---------- */

function TiltCard({ className = '', children }: { className?: string; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null)
  const move = (event: PointerEvent) => {
    const element = card.current
    if (!element || event.pointerType !== 'mouse' || reducedMotion()) return
    const box = element.parentElement!.getBoundingClientRect()
    const x = (event.clientX - box.left) / box.width
    const y = (event.clientY - box.top) / box.height
    element.style.setProperty('--x', `${(x * 100).toFixed(1)}%`)
    element.style.setProperty('--y', `${(y * 100).toFixed(1)}%`)
    element.style.transform = `rotateX(${((0.5 - y) * 7).toFixed(2)}deg) rotateY(${((x - 0.5) * 7).toFixed(2)}deg)`
  }
  return (
    <div className="wl-tilt" onPointerMove={move} onPointerLeave={() => card.current?.style.removeProperty('transform')}>
      <div ref={card} className={`wl-card ${className}`}>
        {children}
        <span className="wl-spot" aria-hidden="true" />
      </div>
    </div>
  )
}

export function Privacy() {
  return (
    <section id="privacy" aria-labelledby="privacy-title" className="wl-section wl-width">
      <Heading id="privacy-title" title="Your progress is yours">
        The Library is shared and the learning is not. What you do with it is private from the first card.
      </Heading>
      <div className="wl-privacy">
        {PRIVACY.map(({ icon: Icon, title, text }) => (
          <TiltCard key={title}>
            <span className="wl-round" data-on>
              <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
            </span>
            <h3>{title}</h3>
            <p>{text}</p>
          </TiltCard>
        ))}
      </div>
    </section>
  )
}

/* ---------- A day with Lernzeit ---------- */

const TURN_MS = 7000

function FigureCount({ value, before = '', after = '', text }: Figure) {
  const box = useRef<HTMLDivElement>(null)
  const number = useRef<HTMLSpanElement>(null)
  const inView = useInView(box, { once: true })
  const now = useRef(0)
  useFrame(box, (dt) => {
    if (!inView || !number.current) return
    now.current = reducedMotion() || value - now.current < 0.3 ? value : damp(now.current, value, 3.45, dt)
    number.current.textContent = `${before}${Math.round(now.current)}${after}`
  })
  return (
    <div ref={box}>
      <dt>{text}</dt>
      <dd>
        <span className="wl-hidden">{`${before}${value}${after}`}</span>
        <span ref={number} aria-hidden="true">{`${before}0${after}`}</span>
      </dd>
    </div>
  )
}

export function Moments() {
  const section = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const [held, setHeld] = useState(false)
  const inView = useInView(section)
  const running = inView && !held

  // The ring's own animation counts the seven seconds, so pausing one pauses the other.
  const next = () => setActive((active + 1) % MOMENTS.length)
  return (
    <section id="moments" aria-labelledby="moments-title" className="wl-section wl-width">
      <Heading id="moments-title" title="It fits into the day you have">
        Four short moments are enough. Pick the one that suits you, or let them run.
      </Heading>
      <div ref={section} className="wl-moments" data-seen={inView} data-running={running} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
        <div className="wl-quotes">
          {MOMENTS.map(({ name, text }, i) => {
            const words = text.split(' ')
            return (
              <p key={name} data-on={i === active} aria-hidden={i !== active}>
                {words.map((word, at) => (
                  <span key={at} style={vars({ '--wait': `${Math.round((at / words.length) * 4200)}ms` })}>
                    {word}{' '}
                  </span>
                ))}
              </p>
            )
          })}
        </div>
        <ul>
          {MOMENTS.map(({ icon: Icon, name, detail }, i) => (
            <li key={name}>
              <button type="button" aria-pressed={i === active} onClick={() => setActive(i)}>
                <span className="wl-face">
                  <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
                  {i === active && (
                    <svg viewBox="0 0 52 52" aria-hidden="true" style={vars({ '--turn': `${TURN_MS}ms` })}>
                      <circle cx="26" cy="26" r="24.5" pathLength={1} onAnimationEnd={next} />
                    </svg>
                  )}
                </span>
                <span>
                  <b>{name}</b>
                  {detail}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <dl className="wl-figures">
        {FIGURES.map((figure) => (
          <FigureCount key={figure.text} {...figure} />
        ))}
      </dl>
    </section>
  )
}

/* ---------- Pace ---------- */

/** A number that rolls to its new value. */
function Rolling({ value }: { value: number }) {
  const [shown, setShown] = useState(value)
  useEffect(() => {
    if (shown === value) return
    const frame = requestAnimationFrame(() => setShown(reducedMotion() ? value : shown + Math.sign(value - shown) * Math.max(1, Math.round(Math.abs(value - shown) * 0.16))))
    return () => cancelAnimationFrame(frame)
  }, [shown, value])
  return (
    <>
      <span className="wl-hidden">{value}</span>
      <span aria-hidden="true">{shown}</span>
    </>
  )
}

export function Pace({ look }: { look: Look }) {
  const [rest, setRest] = useState(true)
  return (
    <section id="pace" aria-labelledby="pace-title" className="wl-section wl-width">
      <Heading id="pace-title" title="Start small, add minutes when it is easy">
        Every pace uses the same Library and the same reviews. Only the time you give it changes.
      </Heading>
      <div className="wl-rest">
        <Switch on={rest} label="Rest on Sunday" onChange={setRest} />
        Rest on Sunday
        <span>6 days</span>
      </div>
      <div className="wl-paces">
        {PACES.map(({ name, text, week, points }, i) => (
          <TiltCard key={name} className={i === 1 ? 'wl-card-main wl-night' : ''}>
            {i === 1 && <Light look={look} />}
            <div className="wl-pace-name">
              <h3>{name}</h3>
              {i === 1 && <span>Good start</span>}
            </div>
            <p>{text}</p>
            <div className="wl-pace-time">
              <span>
                <Rolling value={minutesADay(week, rest)} />
              </span>
              <span>
                minutes a day,
                <br />
                {rest ? 'six' : 'seven'} days a week
              </span>
            </div>
            <ul>
              {points.map((point) => (
                <li key={point}>
                  <Check size={16} aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
          </TiltCard>
        ))}
      </div>
      <p className="wl-note">These are suggestions. You set your own goal for every topic.</p>
    </section>
  )
}

/* ---------- Questions ---------- */

export function Questions() {
  const [active, setActive] = useState(0)
  const section = useRef<HTMLElement>(null)
  const inView = useInView(section, { once: true, rootMargin: '0px 0px -25% 0px' })
  const [question, answer, topic] = QUESTIONS[active]
  // A narrow screen has no room for the window next to the list, so each answer opens under its question.
  const wide = useMediaQuery('(min-width: 1024px)')
  const [open, setOpen] = useState(0)
  return (
    <section ref={section} id="questions" aria-labelledby="questions-title" className="wl-section wl-width wl-questions">
      <div>
        <h2 id="questions-title">Ask before you start</h2>
        <p>Pick a question. The answer is as short as we could make it.</p>
        <ul>
          {QUESTIONS.map(([title, text], i) =>
            wide ? (
              <li key={title}>
                <button type="button" aria-pressed={i === active} onClick={() => setActive(i)}>
                  {title}
                  <CornerDownRight size={16} aria-hidden="true" />
                </button>
              </li>
            ) : (
              <li key={title}>
                <button type="button" aria-expanded={i === open} aria-controls={`wl-answer-${i}`} onClick={() => setOpen(i === open ? -1 : i)}>
                  {title}
                  <Plus size={16} aria-hidden="true" />
                </button>
                <p id={`wl-answer-${i}`} hidden={i !== open}>
                  {text}
                </p>
              </li>
            ),
          )}
        </ul>
      </div>
      {wide && <div className="wl-help">
        <Window title="Lernzeit help">
          <div key={active} className="wl-chat" data-on={inView} aria-live="polite">
            <p className="wl-ask">{question}</p>
            <div className="wl-answer">
              <Typed text={answer} running={inView} />
              <p className="wl-source">
                <span className="wl-number">1</span>
                {topic}
              </p>
            </div>
          </div>
          <a href="#how-it-works">
            Something else? See how it works
            <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        </Window>
      </div>}
    </section>
  )
}
