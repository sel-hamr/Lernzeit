// PROTOTYPE: throwaway. Answers "How a Sentence is practised and counted" (issue #54).
// Four practice flows on /prototype/sentence-practice, switchable via ?variant=A|B|C|D.
// Everything is in memory: nothing is saved. The panel on the right shows what each flow records.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { ArrowRight, Check, Eye, Lightbulb, RotateCcw, Volume2, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Kbd } from '@/components/ui/primitives'
import { LetterButtons } from '@/components/LetterButtons'
import { Diff } from '@/components/Diff'
import { PrototypeSwitcher, usePrototypeVariant } from '@/components/PrototypeSwitcher'
import { useSettings } from '@/data/hooks'
import { speak, stopSpeaking, voiceOptions } from '@/data/voice'
import { isTypingTarget } from '@/lib/browser'
import { compareWithAnswer, type Comparison } from '@lernzeit/core/questions'
import { DAY, SENTENCES, tokens, type ProtoSentence, type ProtoWordNote } from './data'

// ---------------------------------------------------------------- records

type Grade = 1 | 2 | 3 | 4
const GRADE_LABEL: Record<Grade, string> = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' }

/** Every field any flow might record. Each flow uses only some; the panel shows those. */
interface Rec {
  count: number
  lastAt?: number
  // A: recall & rate
  state: 'New' | 'Learning' | 'Known'
  intervalDays: number
  due?: number
  lastRating?: Grade
  // B: type it
  right: number
  close: number
  wrong: number
  streak: number
  // D: build it
  score: number
  firstTry: number
}

type Variant = 'A' | 'B' | 'C' | 'D'
type Records = Record<string, Rec>

const blank: Rec = { count: 0, state: 'New', intervalDays: 0, right: 0, close: 0, wrong: 0, streak: 0, score: 0, firstTry: 0 }

function seed(now: number): Records {
  return {
    s1: { ...blank, count: 3, lastAt: now - 2 * DAY, state: 'Learning', intervalDays: 3, due: now + 1 * DAY, lastRating: 3, right: 2, wrong: 1, streak: 1, score: 1, firstTry: 2 },
    s2: { ...blank, count: 1, lastAt: now - 6 * DAY, state: 'Learning', intervalDays: 1, due: now - 5 * DAY, lastRating: 2, wrong: 1, score: 2 },
    s3: { ...blank },
    s4: { ...blank, count: 5, lastAt: now - 1 * DAY, state: 'Known', intervalDays: 10, due: now + 9 * DAY, lastRating: 4, right: 5, streak: 5, firstTry: 5 },
    s5: { ...blank },
  }
}

// ---------------------------------------------------------------- what comes up, per flow

const byCreated = (a: ProtoSentence, b: ProtoSentence) => a.createdAt - b.createdAt
const last = (r: Rec) => r.lastAt ?? -Infinity

function upNext(variant: Variant, records: Records, now: number): ProtoSentence[] {
  const r = (s: ProtoSentence) => records[s.id]
  const all = [...SENTENCES]
  switch (variant) {
    case 'A': {
      const due = all.filter((s) => r(s).state !== 'New' && (r(s).due ?? 0) <= now).sort((a, b) => (r(a).due ?? 0) - (r(b).due ?? 0))
      const fresh = all.filter((s) => r(s).state === 'New').sort(byCreated)
      return [...due, ...fresh].slice(0, 10)
    }
    case 'B':
      // Never practised first, then the ones practised longest ago (as Questions does).
      return all.sort((a, b) => last(r(a)) - last(r(b)) || byCreated(a, b))
    case 'C':
      return all.sort((a, b) => r(a).count - r(b).count || last(r(a)) - last(r(b)))
    case 'D':
      return all.sort((a, b) => r(b).score - r(a).score || last(r(a)) - last(r(b)))
  }
}

/** A tiny stand-in for a real schedule: Again 10 min, Hard 1 d, Good doubles, Easy ×4. Known at 7 days. */
function rate(rec: Rec, g: Grade, now: number): Rec {
  const base = Math.max(1, rec.intervalDays)
  const intervalDays = g === 1 ? 0 : g === 2 ? 1 : g === 3 ? (rec.state === 'New' ? 1 : base * 2) : rec.state === 'New' ? 4 : base * 4
  const due = g === 1 ? now + 10 * 60_000 : now + intervalDays * DAY
  return { ...rec, count: rec.count + 1, lastAt: now, lastRating: g, intervalDays, due, state: intervalDays >= 7 ? 'Known' : 'Learning' }
}

function nextLabel(rec: Rec, g: Grade, now: number): string {
  const r = rate(rec, g, now)
  return g === 1 ? '10 min' : `${r.intervalDays} d`
}

// ---------------------------------------------------------------- the page

const VARIANTS: { key: Variant; name: string; does: string; comesUp: string; records: string }[] = [
  {
    key: 'A',
    name: 'Recall & rate',
    does: 'See the meaning, say the German in your head or aloud, show it, rate yourself Again/Hard/Good/Easy.',
    comesUp: 'Only the ones due today (a schedule, like cards), then new ones. At most 10. Again brings it back later in the round.',
    records: 'count, last practised, last rating, New/Learning/Known, next due.',
  },
  {
    key: 'B',
    name: 'Type it',
    does: 'See the meaning, type the German, the app checks it letter by letter. No self-rating.',
    comesUp: 'All of them: never practised first, then practised longest ago. A wrong one comes back once at the end.',
    records: 'count, last practised, right / close / wrong, right in a row (3 = known).',
  },
  {
    key: 'C',
    name: 'Read, listen, say',
    does: 'See the German with its notes, listen, say it aloud, tap Done. Nothing is tested.',
    comesUp: 'All of them: fewest practised first, then longest ago.',
    records: 'count and last practised only.',
  },
  {
    key: 'D',
    name: 'Build it',
    does: 'See the meaning, put the German words in order. A word in the wrong place shows its position note.',
    comesUp: 'All of them: most mistakes first (a score like the card drills), then longest ago.',
    records: 'count, last practised, mistakes score, solved first try.',
  },
]

export default function SentencePracticePrototype() {
  const variant = usePrototypeVariant(VARIANTS.map((v) => v.key)) as Variant
  const info = VARIANTS.find((v) => v.key === variant)!
  const [start] = useState(() => Date.now())
  const [days, setDays] = useState(0)
  const now = start + days * DAY
  const [records, setRecords] = useState<Record<Variant, Records>>(() => ({ A: seed(start), B: seed(start), C: seed(start), D: seed(start) }))
  const [touched, setTouched] = useState<string>()
  const [round, setRound] = useState(0)

  const mine = records[variant]
  const record = (id: string, change: (rec: Rec, now: number) => Rec) => {
    setRecords((all) => ({ ...all, [variant]: { ...all[variant], [id]: change(all[variant][id], Date.now() + days * DAY) } }))
    setTouched(id)
  }

  return (
    <div className="mx-auto flex w-full max-w-300 flex-col gap-4 pb-40">
      <header className="rounded-row border-2 border-dashed border-fuchsia-400 bg-fuchsia-50/60 px-4 py-3 text-small dark:bg-fuchsia-950/30">
        <p className="font-semibold">
          PROTOTYPE · {info.key}: {info.name}
        </p>
        <p>
          <b>You do:</b> {info.does}
        </p>
        <p>
          <b>Comes up:</b> {info.comesUp}
        </p>
        <p>
          <b>Records:</b> {info.records}
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <Round key={`${variant}:${round}`} variant={variant} records={mine} now={now} record={record} onAgain={() => setRound((r) => r + 1)} />
        <StatePanel
          variant={variant}
          records={mine}
          now={now}
          days={days}
          touched={touched}
          onDays={(d) => setDays((x) => x + d)}
          onReset={() => {
            setRecords((all) => ({ ...all, [variant]: seed(start) }))
            setDays(0)
            setTouched(undefined)
            setRound((r) => r + 1)
          }}
        />
      </div>
      <PrototypeSwitcher variants={VARIANTS} current={variant} />
    </div>
  )
}

// ---------------------------------------------------------------- one round

interface RoundProps {
  variant: Variant
  records: Records
  now: number
  record: (id: string, change: (rec: Rec, now: number) => Rec) => void
  onAgain: () => void
}

function Round({ variant, records, now, record, onAgain }: RoundProps) {
  // The order is fixed when the round starts.
  const [queue, setQueue] = useState(() => upNext(variant, records, now).map((s) => s.id))
  const [at, setAt] = useState(0)
  const [done, setDone] = useState(0)
  const [requeued] = useState(() => new Set<string>())
  const sentence = SENTENCES.find((s) => s.id === queue[at])

  useEffect(() => stopSpeaking, [])

  const next = (again?: 'soon' | 'end') => {
    if (again && sentence) {
      if (again === 'soon') setQueue((q) => [...q.slice(0, at + 4), sentence.id, ...q.slice(at + 4)])
      else if (!requeued.has(sentence.id)) {
        requeued.add(sentence.id)
        setQueue((q) => [...q, sentence.id])
      }
    }
    setDone((d) => d + 1)
    setAt((i) => i + 1)
  }

  if (!queue.length) {
    return (
      <Card>
        <div className="flex flex-col items-center gap-3 py-10 text-center">
          <h2 className="text-[22px] font-semibold">Nothing due today</h2>
          <p className="text-muted">Every Sentence is scheduled for later. Use +1 day on the right, or:</p>
          <Button variant="primary" onClick={() => setQueue(SENTENCES.map((s) => s.id))}>
            Practise all anyway
          </Button>
        </div>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between text-small text-muted">
        <span className="flex items-center gap-1.5">
          <X size={16} /> End
        </span>
        <span className="font-medium text-ink">Sentences</span>
        <span className="tabular-nums">{sentence ? `${at + 1} of ${queue.length}` : ''}</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-track">
        <div className="h-full rounded-full bg-sage-bar transition-[width] duration-300" style={{ width: `${(at / queue.length) * 100}%` }} />
      </div>
      {!sentence ? (
        <Card>
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <div className="flex size-14 items-center justify-center rounded-full bg-sage text-sage-ink">
              <Check size={26} />
            </div>
            <h2 className="text-[22px] font-semibold">Practice complete</h2>
            <p className="text-muted">{done} practised</p>
            <Button variant="primary" onClick={onAgain}>
              Practise again
            </Button>
          </div>
        </Card>
      ) : variant === 'A' ? (
        <RecallRate key={at} sentence={sentence} rec={records[sentence.id]} now={now} onRate={(g) => {
          record(sentence.id, (r, t) => rate(r, g, t))
          next(g === 1 ? 'soon' : undefined)
        }} />
      ) : variant === 'B' ? (
        <TypeIt key={at} sentence={sentence} onResult={(c) => {
          record(sentence.id, (r, t) => ({
            ...r,
            count: r.count + 1,
            lastAt: t,
            right: r.right + (c === 'same' ? 1 : 0),
            close: r.close + (c === 'close' ? 1 : 0),
            wrong: r.wrong + (c === 'different' ? 1 : 0),
            streak: c === 'different' ? 0 : r.streak + 1,
          }))
        }} onNext={(wrong) => next(wrong ? 'end' : undefined)} />
      ) : variant === 'C' ? (
        <ReadSay key={at} sentence={sentence} onDone={() => {
          record(sentence.id, (r, t) => ({ ...r, count: r.count + 1, lastAt: t }))
          next()
        }} />
      ) : (
        <BuildIt key={at} sentence={sentence} onSolved={(mistakes) => {
          record(sentence.id, (r, t) => ({
            ...r,
            count: r.count + 1,
            lastAt: t,
            score: mistakes ? r.score + mistakes : Math.max(0, r.score - 1),
            firstTry: r.firstTry + (mistakes ? 0 : 1),
          }))
        }} onNext={() => next()} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------- A: recall & rate

function RecallRate({ sentence, rec, now, onRate }: { sentence: ProtoSentence; rec: Rec; now: number; onRate: (g: Grade) => void }) {
  const [shown, setShown] = useState(false)
  const say = useSay()
  useKeys((k) => {
    if (!shown && (k === ' ' || k === 'Enter')) {
      setShown(true)
      say(sentence.german)
    }
    if (shown && ['1', '2', '3', '4'].includes(k)) onRate(Number(k) as Grade)
  })
  return (
    <>
      <Card>
        <Meaning sentence={sentence} />
        {shown ? (
          <div className="flex animate-fade-in flex-col gap-5 border-t border-line pt-5">
            <SentenceWords sentence={sentence} />
            <GrammarPoints sentence={sentence} />
          </div>
        ) : (
          <p className="text-center text-small text-muted">Say it in German, then show it.</p>
        )}
      </Card>
      <BottomBar>
        {shown ? (
          <div className="grid grid-cols-4 gap-2">
            {([1, 2, 3, 4] as Grade[]).map((g) => (
              <Button key={g} variant={g === 3 ? 'primary' : 'outline'} size="lg" onClick={() => onRate(g)} className="flex-col !gap-0">
                <span>{GRADE_LABEL[g]}</span>
                <span className="text-chip opacity-70">{nextLabel(rec, g, now)}</span>
              </Button>
            ))}
          </div>
        ) : (
          <Button variant="primary" size="lg" className="w-full" onClick={() => { setShown(true); say(sentence.german) }}>
            <Eye size={16} /> Show German
          </Button>
        )}
        <Hint>{shown ? <><Kbd>1</Kbd>–<Kbd>4</Kbd> rate</> : <><Kbd>Space</Kbd> show</>}</Hint>
      </BottomBar>
    </>
  )
}

// ---------------------------------------------------------------- B: type it

function TypeIt({ sentence, onResult, onNext }: { sentence: ProtoSentence; onResult: (c: Comparison['kind']) => void; onNext: (wrong: boolean) => void }) {
  const [typed, setTyped] = useState('')
  const [result, setResult] = useState<Comparison>()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const say = useSay()
  useEffect(() => inputRef.current?.focus(), [])
  const check = (gaveUp = false) => {
    const c: Comparison = gaveUp || !typed.trim() ? { kind: 'different' } : compareWithAnswer(typed, sentence.german)
    setResult(c)
    onResult(c.kind)
    say(sentence.german)
  }
  useKeys((k) => {
    if (result && k === 'Enter') onNext(result.kind === 'different')
  })
  return (
    <>
      <Card>
        <Meaning sentence={sentence} />
        {!result ? (
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); check() }}>
            <textarea
              ref={inputRef}
              lang="de"
              rows={2}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  check()
                }
              }}
              placeholder="Type it in German…"
              className="resize-none rounded-row border border-line-strong bg-main px-4 py-3 text-center text-[17px] outline-none focus:border-sage-dot"
            />
            <LetterButtons onLetter={(ch) => { setTyped((t) => t + ch); inputRef.current?.focus() }} />
          </form>
        ) : (
          <div className="flex animate-fade-in flex-col gap-5 border-t border-line pt-5">
            {typed.trim() && (
              <div className="flex flex-col items-center gap-1.5 text-center">
                <p lang="de" className="text-[17px]">{result.kind === 'close' ? <Diff parts={result.diff} /> : typed}</p>
                <span
                  className={clsx(
                    'rounded-full px-2.5 py-0.5 text-chip font-medium',
                    result.kind === 'same' && 'bg-sage text-sage-ink',
                    result.kind === 'close' && 'bg-(--t-sand-soft) text-(--t-sand-ink)',
                    result.kind === 'different' && 'bg-red-soft text-red-ink',
                  )}
                >
                  {result.kind === 'same' ? 'Right' : result.kind === 'close' ? ['Almost', ...result.notes].join(' · ') : 'Not quite'}
                </span>
              </div>
            )}
            <SentenceWords sentence={sentence} />
            <GrammarPoints sentence={sentence} />
          </div>
        )}
      </Card>
      <BottomBar>
        {!result ? (
          <div className="grid grid-cols-[2fr_1fr] gap-2">
            <Button variant="primary" size="lg" disabled={!typed.trim()} onClick={() => check()}>
              Check
            </Button>
            <Button variant="outline" size="lg" onClick={() => check(true)}>
              I don't know
            </Button>
          </div>
        ) : (
          <Button variant="primary" size="lg" className="w-full" onClick={() => onNext(result.kind === 'different')}>
            Next <ArrowRight size={16} />
          </Button>
        )}
        <Hint>{result ? <><Kbd>Enter</Kbd> next</> : <><Kbd>Enter</Kbd> check</>}</Hint>
      </BottomBar>
    </>
  )
}

// ---------------------------------------------------------------- C: read, listen, say

function ReadSay({ sentence, onDone }: { sentence: ProtoSentence; onDone: () => void }) {
  const say = useSay()
  const [meaning, setMeaning] = useState(false)
  useEffect(() => say(sentence.german), [sentence.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useKeys((k) => {
    if (k === 'Enter') onDone()
    if (k === 'p') say(sentence.german)
  })
  return (
    <>
      <Card>
        {sentence.source && <p className="text-center text-chip text-muted">{sentence.source}</p>}
        <SentenceWords sentence={sentence} big />
        <div className="flex justify-center">
          {meaning ? (
            <p className="text-center text-body text-muted">{sentence.translation}</p>
          ) : (
            <button type="button" onClick={() => setMeaning(true)} className="text-small font-medium text-sage-ink hover:text-ink">
              Show meaning
            </button>
          )}
        </div>
        <GrammarPoints sentence={sentence} />
        <ol className="flex flex-col gap-1 rounded-row bg-field/60 px-4 py-3 text-small text-ink-2">
          <li>1. Listen ({<Kbd>P</Kbd>} plays it again).</li>
          <li>2. Tap any word you are not sure of.</li>
          <li>3. Say the whole sentence aloud, twice.</li>
        </ol>
      </Card>
      <BottomBar>
        <Button variant="primary" size="lg" className="w-full" onClick={onDone}>
          <Check size={16} /> Done, next
        </Button>
        <Hint><Kbd>Enter</Kbd> done</Hint>
      </BottomBar>
    </>
  )
}

// ---------------------------------------------------------------- D: build it

function shuffle<T>(xs: T[], seedText: string): T[] {
  let h = 0
  for (const ch of seedText) h = (h * 31 + ch.charCodeAt(0)) | 0
  const out = [...xs]
  for (let i = out.length - 1; i > 0; i--) {
    h = (h * 1103515245 + 12345) | 0
    const j = Math.abs(h) % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function BuildIt({ sentence, onSolved, onNext }: { sentence: ProtoSentence; onSolved: (mistakes: number) => void; onNext: () => void }) {
  const target = useMemo(() => tokens(sentence).filter((t) => t.bare), [sentence])
  const [pool] = useState(() => shuffle(target.map((t, i) => ({ i, text: t.bare })), sentence.id))
  const [placed, setPlaced] = useState<number[]>([])
  const [wrongAt, setWrongAt] = useState<number[]>([])
  const [mistakes, setMistakes] = useState(0)
  const [solved, setSolved] = useState(false)
  const say = useSay()
  const text = (i: number) => pool.find((p) => p.i === i)!.text

  const check = () => {
    const wrong = placed.map((i, at) => (text(i) === target[at].bare ? -1 : at)).filter((at) => at >= 0)
    if (!wrong.length) {
      setSolved(true)
      onSolved(mistakes)
      say(sentence.german)
    } else {
      setWrongAt(wrong)
      setMistakes((m) => m + 1)
    }
  }
  const hintNote = wrongAt.length ? target[wrongAt[0]].note : undefined
  useKeys((k) => {
    if (solved && k === 'Enter') onNext()
  })

  return (
    <>
      <Card>
        <Meaning sentence={sentence} />
        {!solved ? (
          <div className="flex flex-col gap-4">
            <div className="flex min-h-14 flex-wrap items-center justify-center gap-1.5 rounded-row border border-dashed border-line-strong px-3 py-2">
              {placed.length === 0 && <span className="text-small text-muted">Tap the words in order</span>}
              {placed.map((i, at) => (
                <button
                  key={i}
                  type="button"
                  lang="de"
                  onClick={() => {
                    setPlaced((p) => p.filter((x) => x !== i))
                    setWrongAt([])
                  }}
                  className={clsx('h-9 rounded-full border px-3 text-body', wrongAt.includes(at) ? 'border-red-ink bg-red-soft text-red-ink' : 'border-sage-border bg-sage text-sage-ink')}
                >
                  {text(i)}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {pool.map((p) => (
                <button
                  key={p.i}
                  type="button"
                  lang="de"
                  disabled={placed.includes(p.i)}
                  onClick={() => {
                    setPlaced((x) => [...x, p.i])
                    setWrongAt([])
                  }}
                  className="h-9 rounded-full border border-line-strong px-3 text-body hover:bg-field disabled:opacity-25"
                >
                  {p.text}
                </button>
              ))}
            </div>
            {hintNote && (
              <p className="flex items-start gap-2 rounded-row bg-(--t-sand-soft) px-3 py-2 text-small text-(--t-sand-ink)">
                <Lightbulb size={14} className="mt-0.5 shrink-0" />
                <span>
                  <b lang="de">{target[wrongAt[0]].bare}</b> goes here: {hintNote.whyHere.position}
                </span>
              </p>
            )}
            {mistakes > 0 && <p className="text-center text-chip text-muted">Tries with a mistake: {mistakes}</p>}
          </div>
        ) : (
          <div className="flex animate-fade-in flex-col gap-5 border-t border-line pt-5">
            <SentenceWords sentence={sentence} />
            <GrammarPoints sentence={sentence} />
          </div>
        )}
      </Card>
      <BottomBar>
        {!solved ? (
          <div className="grid grid-cols-[2fr_1fr] gap-2">
            <Button variant="primary" size="lg" disabled={placed.length !== target.length} onClick={check}>
              Check
            </Button>
            <Button variant="outline" size="lg" onClick={() => { setPlaced([]); setWrongAt([]) }}>
              <RotateCcw size={15} /> Clear
            </Button>
          </div>
        ) : (
          <Button variant="primary" size="lg" className="w-full" onClick={onNext}>
            Next <ArrowRight size={16} />
          </Button>
        )}
      </BottomBar>
    </>
  )
}

// ---------------------------------------------------------------- shared pieces

function useSay() {
  const settings = useSettings()
  return (text: string) => speak(text, voiceOptions(settings))
}

function useKeys(onKey: (key: string) => void) {
  const ref = useRef(onKey)
  useEffect(() => {
    ref.current = onKey
  })
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.target as HTMLElement).closest('button') && e.key === 'Enter') return
      if (e.key === ' ') e.preventDefault()
      ref.current(e.key)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])
}

function Card({ children }: { children: ReactNode }) {
  return <article className="flex animate-flip-in flex-col gap-5 rounded-flash border border-line bg-main p-4 pb-6 shadow-panel sm:p-6">{children}</article>
}

function BottomBar({ children }: { children: ReactNode }) {
  return <div className="sticky bottom-[calc(68px+env(safe-area-inset-bottom))] z-10 bg-main/95 pt-2 pb-1 backdrop-blur-sm md:bottom-4">{children}</div>
}

function Hint({ children }: { children: ReactNode }) {
  return <div className="hidden justify-center gap-1.5 pt-2.5 text-chip text-muted sm:flex">{children}</div>
}

function Meaning({ sentence }: { sentence: ProtoSentence }) {
  return (
    <div className="flex flex-col items-center gap-1.5 pt-2 text-center">
      {sentence.source && <p className="text-chip text-muted">{sentence.source}</p>}
      <h2 className="text-[24px] leading-tight font-semibold tracking-[-0.01em] text-balance sm:text-[28px]">{sentence.translation}</h2>
    </div>
  )
}

/** The German as tappable words; a tapped word opens its note underneath. */
function SentenceWords({ sentence, big }: { sentence: ProtoSentence; big?: boolean }) {
  const [open, setOpen] = useState<ProtoWordNote>()
  const say = useSay()
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-center gap-2">
        <p lang="de" className={clsx('text-center leading-snug font-semibold text-balance', big ? 'text-[28px] sm:text-[32px]' : 'text-[22px]')}>
          {tokens(sentence).map((t, i) => (
            <span key={i}>
              {i > 0 && ' '}
              <button
                type="button"
                onClick={() => setOpen(open === t.note ? undefined : t.note)}
                className={clsx('rounded-md px-0.5 decoration-dotted underline-offset-6 hover:underline', open && open === t.note && 'bg-sage text-sage-ink')}
              >
                {t.text}
              </button>
            </span>
          ))}
        </p>
        <button type="button" onClick={() => say(sentence.german)} aria-label="Play" className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-field text-muted hover:text-ink">
          <Volume2 size={16} />
        </button>
      </div>
      {open && <NotePanel note={open} onSay={say} />}
    </div>
  )
}

function NotePanel({ note, onSay }: { note: ProtoWordNote; onSay: (t: string) => void }) {
  const head = [note.word, ...(note.alsoTap ?? [])].join(' … ')
  return (
    <div className="grid animate-fade-in overflow-hidden rounded-row border border-line sm:grid-cols-2">
      <div className="flex flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 lang="de" className="text-[20px] font-semibold">{head}</h3>
          <button type="button" onClick={() => onSay(head.replace(' … ', ' '))} aria-label="Play" className="flex size-7 items-center justify-center rounded-full hover:bg-field">
            <Volume2 size={14} />
          </button>
        </div>
        <p className="font-medium text-sage-ink">{note.translation}</p>
        <p className="text-chip text-muted">
          {[note.partOfSpeech, note.gender].filter(Boolean).join(', ')} · <span lang="de">{note.gender ? `${note.gender} ${note.baseForm}` : note.baseForm}</span>
        </p>
        <p className="text-body text-ink-2">{note.meaning}</p>
        {note.forms && <p lang="de" className="text-small text-muted">{note.forms}</p>}
        {note.tip && (
          <p className="flex items-start gap-1.5 text-chip text-muted">
            <Lightbulb size={13} className="mt-px shrink-0" /> {note.tip}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2 border-t border-line bg-field/50 p-4 sm:border-t-0 sm:border-l">
        <h4 className="text-chip font-medium text-muted">Why this form?</h4>
        <p className="text-body">{note.whyHere.form}</p>
        <h4 className="text-chip font-medium text-muted">Why here?</h4>
        <p className="text-body">{note.whyHere.position}</p>
        {note.whyHere.grammarTopic && <span className="mt-auto text-small font-medium text-sage-ink">→ {note.whyHere.grammarTopic}</span>}
      </div>
    </div>
  )
}

function GrammarPoints({ sentence }: { sentence: ProtoSentence }) {
  return (
    <ul className="flex flex-col gap-2">
      {sentence.grammar.map((g) => (
        <li key={g.rule} className="rounded-row border border-line px-4 py-2.5">
          <p className="text-body font-medium">{g.rule}</p>
          <p className="text-small text-ink-2">{g.why}</p>
          {g.grammarTopic && <p className="pt-1 text-small font-medium text-sage-ink">→ {g.grammarTopic}</p>}
        </li>
      ))}
    </ul>
  )
}

// ---------------------------------------------------------------- state panel

function ago(t: number | undefined, now: number): string {
  if (t === undefined) return 'never'
  const d = Math.floor((now - t) / DAY)
  return d <= 0 ? 'today' : `${d} d ago`
}

function dueIn(t: number | undefined, now: number): string {
  if (t === undefined) return '–'
  if (t <= now) return 'due'
  const d = Math.ceil((t - now) / DAY)
  return t - now < DAY ? 'today' : `in ${d} d`
}

function StatePanel({ variant, records, now, days, touched, onDays, onReset }: { variant: Variant; records: Records; now: number; days: number; touched?: string; onDays: (d: number) => void; onReset: () => void }) {
  const order = upNext(variant, records, now)
  const position = new Map(order.map((s, i) => [s.id, i + 1]))
  const cols: { label: string; cell: (r: Rec) => ReactNode }[] = [
    { label: 'Count', cell: (r) => r.count },
    { label: 'Last', cell: (r) => ago(r.lastAt, now) },
    ...(variant === 'A'
      ? [
          { label: 'State', cell: (r: Rec) => r.state },
          { label: 'Rated', cell: (r: Rec) => (r.lastRating ? GRADE_LABEL[r.lastRating] : '–') },
          { label: 'Due', cell: (r: Rec) => (r.state === 'New' ? 'new' : dueIn(r.due, now)) },
        ]
      : variant === 'B'
        ? [
            { label: 'R/C/W', cell: (r: Rec) => `${r.right}/${r.close}/${r.wrong}` },
            { label: 'Row', cell: (r: Rec) => (r.streak >= 3 ? `${r.streak} ✓` : r.streak) },
          ]
        : variant === 'D'
          ? [
              { label: 'Score', cell: (r: Rec) => r.score },
              { label: '1st try', cell: (r: Rec) => r.firstTry },
            ]
          : []),
  ]
  return (
    <aside className="sticky top-4 flex flex-col gap-3 rounded-row border-2 border-dashed border-fuchsia-400 p-3 text-small">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">What is recorded ({variant})</h3>
        <span className="text-muted">Today {days ? `+ ${days} d` : ''}</span>
      </div>
      <table className="w-full text-left tabular-nums">
        <thead className="text-chip text-muted">
          <tr>
            <th className="py-1 pr-2">Next</th>
            <th className="pr-2">Sentence</th>
            {cols.map((c) => (
              <th key={c.label} className="pr-2">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SENTENCES.slice()
            .sort((a, b) => (position.get(a.id) ?? 99) - (position.get(b.id) ?? 99))
            .map((s) => (
              <tr key={s.id} className={clsx('border-t border-line', touched === s.id && 'bg-sage/60')}>
                <td className="py-1.5 pr-2 text-muted">{position.get(s.id) ?? '–'}</td>
                <td lang="de" className="max-w-32 truncate pr-2" title={s.german}>
                  {s.german}
                </td>
                {cols.map((c) => (
                  <td key={c.label} className="pr-2">
                    {c.cell(records[s.id])}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
      <p className="text-chip text-muted">"Next" is the order the next round would take now. "–" means it would not come up.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => onDays(1)}>
          +1 day
        </Button>
        <Button size="sm" onClick={() => onDays(7)}>
          +1 week
        </Button>
        <Button size="sm" variant="ghost" onClick={onReset}>
          Reset
        </Button>
      </div>
    </aside>
  )
}
