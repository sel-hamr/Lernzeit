import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import clsx from 'clsx'
import { ArrowRight, Check, Lightbulb, Volume2, X } from 'lucide-react'
import { Diff } from '@/components/Diff'
import { CardGerman } from '@/components/GermanWord'
import { LetterButtons } from '@/components/LetterButtons'
import { Meaning } from '@/components/Meaning'
import { useAutoSay, useSay } from '@/components/useSay'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { Kbd } from '@/components/ui/primitives'
import { useLanguage, useLearningText, useMeaningText, useSettings } from '@/data/hooks'
import { saveLocalResult } from '@/data/localProgress'
import { stopSpeaking } from '@/data/voice'
import { Inline } from '@/features/grammar/RuleText'
import { useReadingTime } from '@/features/stories/useReadingTime'
import { useVocabulary } from '@/features/stories/vocabulary'
import { requeue } from '@lernzeit/core/drills'
import { afterRecall, checkRecall, formRows, type RecallGap, type RecallOutcome, type RecallPart, type RecallResult, type RecallScore } from '@lernzeit/core/storyRecall'
import { count } from '@lernzeit/core/text'
import type { StoryWithReading } from '@lernzeit/core/types'
import { kindOf } from '@lernzeit/core/wordCards'
import { useRecallStories } from './useRecallStories'

/** The first answer to a gap, which the score counts. */
interface FirstAnswer {
  gap: RecallGap
  outcome: RecallOutcome
  hinted: boolean
}

/** A sentence with its blanks; once answered, the words in their place. */
function Sentence({ parts, answered }: { parts: RecallPart[]; answered: boolean }) {
  return parts.map((part, i) => {
    if (!part.blank) return <span key={i}>{part.text}</span>
    const asked = part.blank === 'asked'
    if (answered) {
      return (
        <span key={i} className={clsx(asked && 'text-sage-ink')}>
          {part.text}
        </span>
      )
    }
    return (
      <span key={i} className={clsx('mx-0.5 inline-block w-[3.2em] border-b-2', asked ? 'border-accent' : 'border-dashed border-line-strong')}>
        <span className="sr-only" lang="en">
          {asked ? 'missing word' : 'the same word'}
        </span>
      </span>
    )
  })
}

/** Right, the right word in another form, or not quite; then what differs and why the story has this form. */
function Feedback({ gap, result, typed, hinted }: { gap: RecallGap; result: RecallResult; typed: string; hinted: boolean }) {
  const learning = useLearningText()
  const meaningText = useMeaningText()
  const { code } = useLanguage()
  const { outcome, check } = result
  const given = typed.trim()
  const label = outcome === 'right' ? 'Right' : outcome === 'form' ? 'Right word, other form' : given ? 'Not quite' : 'The answer'
  const grammar = outcome === 'right' ? undefined : gap.note?.grammar
  const rows = outcome === 'right' ? [] : formRows(gap, code)
  return (
    <div className="flex w-full animate-fade-in flex-col items-center gap-3">
      <span
        role="status"
        className={clsx(
          'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-center text-chip font-medium',
          outcome === 'right' && 'bg-sage text-sage-ink',
          outcome === 'form' && 'bg-(--t-sand-soft) text-(--t-sand-ink)',
          outcome === 'miss' && 'bg-red-soft text-red-ink',
        )}
      >
        {outcome === 'right' && <Check size={13} strokeWidth={2.4} aria-hidden />}
        {[label, hinted && 'with a hint', ...check.notes].filter(Boolean).join(' · ')}
        <span className="sr-only">. The word is {gap.answer}.</span>
      </span>
      {given && check.verdict !== 'exact' && (
        <p className="text-body">
          <span className="text-muted">You typed </span>
          <span {...learning}>
            <Diff parts={check.diff} />
          </span>
          <span className="text-muted"> · the story has </span>
          <strong {...learning} className="font-semibold">
            {gap.answer}
          </strong>
        </p>
      )}
      {(grammar || rows.length > 0) && (
        <section aria-label="Why this form?" className="flex w-full max-w-md flex-col gap-2 rounded-row bg-field px-4 py-3 text-left">
          <h3 className="flex items-center gap-1.5 text-chip font-medium text-muted">
            <Lightbulb size={14} strokeWidth={1.8} aria-hidden className="text-(--t-sand-ink)" />
            Why this form?
          </h3>
          {grammar && (
            <div {...meaningText} className="flex flex-col gap-1 text-pretty">
              <p className="text-body font-medium">
                <Inline text={grammar.rule} />
              </p>
              <p className="text-small text-ink-2">
                <Inline text={grammar.why} />
              </p>
            </div>
          )}
          {rows.map(([name, forms]) => (
            <p key={name} className="text-small text-ink-2">
              <span className="text-muted">{name}: </span>
              <span {...learning}>{forms}</span>
            </p>
          ))}
        </section>
      )}
    </div>
  )
}

/** One round: a sentence of the story at a time. A miss comes back later, and only first answers count. */
export function RecallRound({ story, gaps, onAgain }: { story: StoryWithReading; gaps: RecallGap[]; onAgain: () => void }) {
  const learning = useLearningText()
  const { code } = useLanguage()
  const settings = useSettings()
  const navigate = useNavigate()
  const say = useSay()
  const autoSay = useAutoSay()
  const [items, setItems] = useState(() => gaps.map((gap) => ({ gap, attempt: 0 })))
  const [index, setIndex] = useState(0)
  const [typed, setTyped] = useState('')
  const [hinted, setHinted] = useState(false)
  const [result, setResult] = useState<RecallResult | null>(null)
  const [first, setFirst] = useState<FirstAnswer[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)

  const item = items[index]
  const done = !item

  useReadingTime({ storyId: story.id, title: story.title, topicId: story.topicId, enabled: settings.countReadingTime && !done })

  // Speech started here stops when you leave the round.
  useEffect(() => stopSpeaking, [])

  useEffect(() => {
    if (result) nextRef.current?.focus()
    else inputRef.current?.focus()
  }, [result, index])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) void navigate('/recall')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  const answer = useCallback(
    (value: string) => {
      if (!item || result) return
      const checked = checkRecall(value, item.gap, code)
      setResult(checked)
      if (item.attempt === 0) setFirst((list) => [...list, { gap: item.gap, outcome: checked.outcome, hinted }])
      if (checked.outcome === 'miss') setItems((list) => requeue(list, index))
      if (settings.autoPlayAudio) autoSay(item.gap.sentence)
    },
    [item, result, code, hinted, index, settings.autoPlayAudio, autoSay],
  )

  const next = () => {
    stopSpeaking()
    if (index + 1 === items.length) {
      const score = scoreOf(first)
      void saveLocalResult<RecallScore>('recall', code, story.id, () => ({ at: Date.now(), ...score }))
    }
    setIndex(index + 1)
    setTyped('')
    setHinted(false)
    setResult(null)
  }

  const progress = index / items.length
  const kind = item && kindOf(item.gap.card)

  return (
    <div className="mx-auto flex w-full max-w-160 flex-col gap-5">
      <h1 className="sr-only">Story recall: {story.title}</h1>
      <div className="flex items-center justify-between gap-3">
        <Link to="/recall" className="flex min-h-10 items-center gap-1.5 pr-2 text-small text-muted hover:text-ink">
          <X size={16} strokeWidth={1.8} aria-hidden /> {done ? 'Close' : 'End'}
        </Link>
        <span {...learning} className="min-w-0 truncate text-small font-medium">
          {story.title}
        </span>
        <span className="min-w-12 text-right text-small text-muted tabular-nums">{!done && `${index + 1} / ${items.length}`}</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-track" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Round progress">
        <div className="h-full rounded-full bg-sage-bar transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${progress * 100}%` }} />
      </div>

      {done ? (
        <Finished story={story} answers={first} onAgain={onAgain} />
      ) : (
        <>
          <article key={index} className="flex animate-flip-in flex-col items-center gap-5 rounded-flash border border-line bg-main px-4 py-6 text-center shadow-panel sm:px-6">
            {item.attempt > 0 && <p className="text-chip text-muted">Once more</p>}
            <div {...learning} className="flex flex-col gap-2">
              {item.gap.before && (
                <p className="text-body text-pretty text-muted">
                  <Sentence parts={item.gap.before} answered={!!result} />
                </p>
              )}
              <p className="text-[21px] leading-relaxed font-semibold tracking-[-0.01em] text-pretty sm:text-[24px]">
                <Sentence parts={item.gap.parts} answered={!!result} />
              </p>
            </div>
            <p id="recall-cue" className="flex flex-wrap items-baseline justify-center gap-x-2 text-body">
              <Meaning text={item.gap.card.english} className="text-section font-medium text-ink-2" />
              {kind && <span className="text-chip text-muted">{kind}</span>}
            </p>

            {result ? (
              <>
                <Feedback gap={item.gap} result={result} typed={typed} hinted={hinted} />
                <Button variant="ghost" className="min-h-10" icon={<Volume2 size={16} strokeWidth={1.8} aria-hidden />} onClick={() => say(item.gap.sentence)}>
                  Hear the sentence
                </Button>
              </>
            ) : (
              <form
                id="recall-answer"
                className="flex w-full flex-col items-center gap-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (typed.trim()) answer(typed)
                }}
              >
                <input
                  ref={inputRef}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder="Type the missing word…"
                  aria-label="The missing word"
                  aria-describedby="recall-cue"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  dir="ltr"
                  {...learning}
                  className="h-12 w-full rounded-row border border-line-strong bg-main px-4 text-center text-[18px] outline-none transition-colors focus:border-accent"
                />
                <div className="contents [&_button]:min-h-10 [&_button]:min-w-10">
                  <LetterButtons
                    onLetter={(letter) => {
                      setTyped((text) => text + letter)
                      inputRef.current?.focus()
                    }}
                  />
                </div>
              </form>
            )}
          </article>

          <div className="sticky bottom-[calc(68px+env(safe-area-inset-bottom))] z-10 -mx-1 bg-main/95 px-1 pt-3 pb-1 backdrop-blur-sm md:bottom-4">
            {result ? (
              <Button ref={nextRef} variant="primary" size="lg" className="min-h-10 w-full" onClick={next}>
                {index + 1 < items.length ? 'Next' : 'Finish'}
                <ArrowRight size={16} strokeWidth={1.8} aria-hidden />
              </Button>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr]">
                <Button type="submit" form="recall-answer" variant="primary" size="lg" className="min-h-10 max-sm:col-span-2" disabled={!typed.trim()}>
                  Check
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="min-h-10"
                  disabled={hinted}
                  onClick={() => {
                    setTyped([...item.gap.accepted.at(-1)!][0])
                    setHinted(true)
                    inputRef.current?.focus()
                  }}
                >
                  First letter
                </Button>
                <Button
                  variant="ghost"
                  size="lg"
                  className="min-h-10"
                  onClick={() => {
                    setTyped('')
                    answer('')
                  }}
                >
                  Don&apos;t know
                </Button>
              </div>
            )}
            <div className="hidden justify-center gap-1.5 pt-2.5 text-chip text-muted sm:flex">
              <Kbd>Enter</Kbd> {result ? 'next' : 'check'} · <Kbd>Esc</Kbd> end
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function scoreOf(answers: FirstAnswer[]): Omit<RecallScore, 'at'> {
  const of = (outcome: RecallOutcome) => answers.filter((a) => a.outcome === outcome).length
  return { right: of('right'), form: of('form'), total: answers.length }
}

/** How much came back, the words that did not, and one thing to do next. */
function Finished({ story, answers, onAgain }: { story: StoryWithReading; answers: FirstAnswer[]; onAgain: () => void }) {
  const learning = useLearningText()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const recall = useRecallStories(useVocabulary())
  const score = scoreOf(answers)
  const hinted = answers.filter((a) => a.outcome === 'right' && a.hinted).length
  const missed = answers.filter((a) => a.outcome !== 'right')
  const nextStory = recall?.offered.find((o) => !o.today && o.story.id !== story.id)?.story
  const step = afterRecall(score, !!nextStory)

  // The button that ended the round is gone, so the result takes the focus and is read out.
  useEffect(() => headingRef.current?.focus(), [])

  const action = {
    reread: { advice: 'Read the story again now, then try once more tomorrow.', to: `/stories/${story.id}`, label: 'Read the story again' },
    next: { advice: 'Try this story again in a few days. Next, another story you have read.', to: `/recall/${nextStory?.id}`, label: 'Next story' },
    read: { advice: 'Try this story again in a few days. Next, read a new one.', to: '/stories', label: 'Read a new story' },
  }[step]

  return (
    <div className="flex animate-rise flex-col items-center gap-5 rounded-flash border border-line bg-main px-5 py-8 text-center sm:px-6">
      <div className="flex flex-col gap-1.5">
        <h2 ref={headingRef} tabIndex={-1} className="text-[22px] font-semibold tracking-[-0.01em] outline-none">
          You recalled {score.right} of {count(score.total, 'word')}
        </h2>
        {(score.form > 0 || hinted > 0) && (
          <p className="text-body text-muted">{[score.form > 0 && `${score.form} more in another form`, hinted > 0 && `${hinted} with a hint`].filter(Boolean).join(' · ')}</p>
        )}
      </div>

      {missed.length > 0 && (
        <section className="flex w-full max-w-md flex-col gap-1.5 text-left" aria-labelledby="recall-missed">
          <h3 id="recall-missed" className="text-small text-muted">
            Look at these again
          </h3>
          <ul className="overflow-hidden rounded-row border border-line">
            {missed.map(({ gap }) => (
              <li key={gap.card.id} className="border-line not-first:border-t">
                <Link to={`/flashcards?card=${encodeURIComponent(gap.card.id)}`} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-0.5 px-4 py-2 transition-colors hover:bg-soft focus-visible:-outline-offset-2">
                  <span className="text-body">
                    <strong {...learning} className="font-semibold">
                      {gap.answer}
                    </strong>
                    <span className="text-muted"> · </span>
                    <CardGerman card={gap.card} className="text-ink-2" />
                  </span>
                  <Meaning text={gap.card.english} className="text-small text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Until the other stories are known, the advice could still change. */}
      <p className={clsx('max-w-sm text-body text-pretty text-ink-2', !recall && 'invisible')}>{action.advice}</p>
      <div className={clsx('flex w-full flex-wrap justify-center gap-2', !recall && 'invisible')}>
        <Link to={action.to} className={buttonClass({ variant: 'primary', size: 'lg', className: 'min-h-10 max-sm:w-full' })}>
          {action.label}
          <ArrowRight size={16} strokeWidth={1.8} aria-hidden />
        </Link>
        <Button variant="ghost" size="lg" className="min-h-10 max-sm:w-full" onClick={onAgain}>
          Do it again
        </Button>
      </div>
    </div>
  )
}
