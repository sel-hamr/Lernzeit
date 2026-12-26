import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import clsx from 'clsx'
import { ArrowRight, Check, Languages, Lightbulb, MessageCircleQuestionMark, Pencil, Volume2, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { LetterButtons } from '@/components/LetterButtons'
import { PillToggle } from '@/components/ui/form'
import { EmptyState, Kbd } from '@/components/ui/primitives'
import { Diff } from '@/components/Diff'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { KeepLanguage } from '@/app/learningLanguage'
import { Meaning } from '@/components/Meaning'
import { Inline } from '@/features/grammar/RuleText'
import { useLanguage, useLearningText, useMeaningText, useQuestions, useResponses, useSettings } from '@/data/hooks'
import { saveResponse } from '@/data/questions'
import { useActiveStudyTime, useStudyTopicId, type ActiveRun } from '@/data/studyTime'
import { recordQuestionTime } from '@/data/timer'
import type { QuestionResponse, QuestionWithAnswer } from '@lernzeit/core/types'
import { isTypingTarget, useStoredToggle } from '@/lib/browser'
import {
  compareWithAnswer,
  hintWords,
  lastAnswered,
  markDifferences,
  OUTCOME_LABEL,
  questionRound,
  questionRoundSummary,
  type Comparison,
  type MarkedWord,
  type QuestionOutcome,
  type QuestionResult,
} from '@lernzeit/core/questions'
import { stopSpeaking } from '@/data/voice'
import { useSay } from '@/components/useSay'
import { dateKey, formatDayMonthShort } from '@lernzeit/core/time'
import { QuestionEditorDialog } from './QuestionEditor'

/** How many old responses show before "Show all". */
const OLD_SHOWN = 3

type Phase = 'ask' | 'answered' | 'shown'

/** What a typed answer is compared with: the User's own saved answer, or the example while they have none. */
interface Compared {
  own: boolean
  comparison: Comparison
  marks: ReturnType<typeof markDifferences>
}

/** The User's own judgement of a typed answer, in the order of the keys 1, 2 and 3. */
const JUDGEMENTS: { outcome: QuestionOutcome; label: string }[] = [
  { outcome: 'right', label: 'Yes' },
  { outcome: 'almost', label: 'Almost' },
  { outcome: 'wrong', label: 'Not yet' },
]

/** A round of questions. It runs to its end in the Learning language it started in, whatever another device switches to. */
export default function PracticePage() {
  return (
    <KeepLanguage>
      <Rounds />
    </KeepLanguage>
  )
}

function Rounds() {
  const [params] = useSearchParams()
  const set = params.get('set') ?? undefined
  const questions = useQuestions()
  const responses = useResponses()
  // Each round keeps the questions it asks, and the ones before it in this visit are not asked again.
  const [round, setRound] = useState<{ n: number; ids?: string[]; done: string[] }>({ n: 0, done: [] })

  if (!questions || !responses) return <div className="h-60" aria-busy="true" />
  const inSet = set ? questions.filter((q) => q.set === set) : questions
  return (
    <Practice
      // A new round takes a fresh order, with the answers just given.
      key={`${set ?? ''}:${round.n}`}
      set={set}
      questions={questions}
      responses={responses}
      start={round.ids ?? questionRound(inSet, lastAnswered(responses), new Set(round.done)).map((q) => q.id)}
      left={(asked) => questionRound(inSet, lastAnswered(responses), new Set([...round.done, ...asked])).length}
      onMore={(asked) => setRound((r) => ({ n: r.n + 1, done: [...r.done, ...asked] }))}
      onAgain={(ids) => setRound((r) => ({ n: r.n + 1, ids, done: r.done }))}
    />
  )
}

function Practice({
  set,
  questions,
  responses,
  start,
  left,
  onMore,
  onAgain,
}: {
  set?: string
  questions: QuestionWithAnswer[]
  responses: QuestionResponse[]
  /** The questions of this round, by id, as it starts. */
  start: string[]
  /** How many questions a round after this one would have. */
  left: (asked: string[]) => number
  onMore: (asked: string[]) => void
  onAgain: (ids: string[]) => void
}) {
  const learning = useLearningText()
  const meaningText = useMeaningText()
  const language = useLanguage()
  const navigate = useNavigate()
  const settings = useSettings()
  // The order is fixed when the round starts; edits still show, because questions are looked up live.
  const [order] = useState(start)
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>('ask')
  const [typed, setTyped] = useState('')
  const [response, setResponse] = useState<QuestionResponse | null>(null)
  const [compared, setCompared] = useState<Compared>()
  const [results, setResults] = useState<QuestionResult[]>([])
  const saving = useRef(false)
  const [editing, setEditing] = useState(false)
  const canEdit = useCanEditLibrary()
  const [showEnglish, setShowEnglish] = useStoredToggle('lernzeit-questions-english', false)
  const [showWords, setShowWords] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const judgeRef = useRef<HTMLParagraphElement>(null)

  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions])
  // A question deleted during the round is passed over.
  let at = index
  while (at < order.length && !byId.has(order[at])) at++
  const question = byId.get(order[at] ?? '')

  const topicId = useStudyTopicId()
  const saveTime = useCallback((run: ActiveRun) => recordQuestionTime({ ...run, set }), [set])
  useActiveStudyTime({ kind: 'questions', id: set ?? 'all', topicId, enabled: settings.countQuestionTime, save: saveTime })

  // Speech started here stops when you leave practice.
  useEffect(() => stopSpeaking, [])

  // An answer that matches needs no judgement; neither does one that was only shown.
  const judging = phase === 'answered' && compared?.comparison.kind !== 'same'

  useEffect(() => {
    if (phase === 'ask') inputRef.current?.focus()
    // The question rather than "Yes", so a second Enter does not judge the answer.
    else if (judging) judgeRef.current?.focus()
    else nextRef.current?.focus()
  }, [phase, judging, at])

  const say = useSay()

  const reset = useCallback(() => {
    setPhase('ask')
    setTyped('')
    setResponse(null)
    setCompared(undefined)
    setShowWords(false)
    stopSpeaking()
  }, [])

  const next = useCallback(
    (outcome: QuestionOutcome) => {
      const id = order[at]
      setResults((done) => [...done, { id, outcome }])
      setIndex(at + 1)
      reset()
    },
    [at, order, reset],
  )

  const answer = async () => {
    if (!question || !typed.trim() || saving.current) return
    saving.current = true
    try {
      const saved = await saveResponse(question.id, typed)
      // Fixed now, so an answer saved after looking does not change how this one compares.
      const target = question.myAnswer ?? question.suggested
      setCompared(
        saved && target
          ? { own: !!question.myAnswer, comparison: compareWithAnswer(saved.text, target, language.code), marks: markDifferences(saved.text, target, language.code) }
          : undefined,
      )
      setResponse(saved ?? null)
      setPhase('answered')
    } finally {
      saving.current = false
    }
  }

  const show = () => setPhase('shown')

  const addWord = (word: string) => {
    setTyped((t) => (t.trimEnd() ? `${t.trimEnd()} ${word}` : word))
    inputRef.current?.focus()
  }

  // Enter goes on to the next question, 1 to 3 judge an answer, Escape leaves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') {
        navigate('/questions')
        return
      }
      const judgement = judging && !isTypingTarget(e.target) ? JUDGEMENTS[Number(e.key) - 1] : undefined
      if (judgement) {
        e.preventDefault()
        next(judgement.outcome)
        return
      }
      if (e.key === 'Enter' && phase !== 'ask' && !judging && !isTypingTarget(e.target) && !(e.target as HTMLElement).closest('button')) {
        e.preventDefault()
        next(phase === 'shown' ? 'shown' : 'right')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, phase, judging, next, navigate])

  const old = useMemo(
    () => (question ? responses.filter((r) => r.questionId === question.id && r.id !== response?.id).sort((a, b) => b.at - a.at) : []),
    [responses, question, response],
  )
  const hints = useMemo(() => (question ? hintWords(question) : []), [question])

  const title = set ?? 'Questions'

  if (!order.length) {
    return (
      <Shell title={title} progress={0}>
        <div className="rounded-flash border border-line bg-main">
          <EmptyState
            icon={<MessageCircleQuestionMark size={20} strokeWidth={1.6} />}
            title="No questions here"
            action={
              <Button variant="primary" onClick={() => navigate('/questions')}>
                Back to questions
              </Button>
            }
          >
            {set ? `The set "${set}" has no questions.` : 'Add a question first.'}
          </EmptyState>
        </div>
      </Shell>
    )
  }

  if (!question) {
    return (
      <Shell title={title} progress={1}>
        <Finished results={results} questions={byId} left={left(order)} onMore={() => onMore(order)} onAgain={onAgain} />
      </Shell>
    )
  }

  // Small slips against your own answer show letter by letter. Against an example, whole words do: another name is no spelling mistake.
  const slip = compared?.own && compared.comparison.kind === 'close' ? compared.comparison : undefined
  // With no word in common there is nothing to line up, and marking every word would only shout.
  const marks = compared && !slip && compared.marks.typed.some((w) => !w.differs) ? compared.marks : undefined
  const marked = !!marks && [...marks.typed, ...marks.answer].some((w) => w.differs)
  const used = new Set(typed.toLowerCase().split(/\s+/))

  return (
    <Shell title={title} progress={at / order.length} position={`${at + 1} of ${order.length}`}>
      <article key={question.id + at} className="flex animate-flip-in flex-col gap-5 rounded-flash border border-line bg-main p-3 pb-6 shadow-panel sm:p-4 sm:pb-7">
        <div className="flex items-center justify-between gap-3 px-1 text-chip text-muted">
          <span {...learning} className="min-w-0 truncate">
            {[question.set, question.level].filter(Boolean).join(' · ')}
          </span>
          <div className="flex items-center gap-1">
            <IconButton label="Play the question" onClick={() => say(question.question)}>
              <Volume2 size={16} strokeWidth={1.8} />
            </IconButton>
            {canEdit && (
              <IconButton label="Edit question" onClick={() => setEditing(true)}>
                <Pencil size={15} strokeWidth={1.8} />
              </IconButton>
            )}
          </div>
        </div>

        <div className="flex flex-col items-center gap-1.5 px-2 pt-2 text-center">
          <h2 {...learning} className="text-[26px] leading-tight font-semibold tracking-[-0.01em] text-balance sm:text-[30px]">
            {question.question}
          </h2>
          {phase === 'ask' && showEnglish && question.english && (
            <p {...meaningText} className="text-body text-muted">
              <Inline text={question.english} />
            </p>
          )}
        </div>

        {phase === 'ask' ? (
          <form
            className="flex flex-col gap-2 px-1"
            onSubmit={(e) => {
              e.preventDefault()
              void answer()
            }}
          >
            {(question.english || hints.length > 0) && (
              <div className="flex flex-wrap justify-center gap-2 pb-1">
                {question.english && (
                  <PillToggle pressed={showEnglish} onChange={setShowEnglish} icon={<Languages size={15} strokeWidth={1.8} aria-hidden />}>
                    {language.meaning.name}
                  </PillToggle>
                )}
                {hints.length > 0 && (
                  <PillToggle pressed={showWords} onChange={setShowWords} icon={<Lightbulb size={15} strokeWidth={1.8} aria-hidden />}>
                    Words
                  </PillToggle>
                )}
              </div>
            )}
            {showWords && (
              <div className="flex animate-fade-in flex-wrap justify-center gap-1.5 pb-1" aria-label="Words you can use">
                {hints.map((word) => (
                  <button
                    key={word}
                    type="button"
                    {...learning}
                    onClick={() => addWord(word)}
                    className={clsx(
                      'h-10 rounded-full border px-3.5 text-small transition-colors',
                      word.toLowerCase().split(/\s+/).every((w) => used.has(w)) ?'border-line text-muted' : 'border-sage-border bg-sage text-sage-ink hover:brightness-[0.97]',
                    )}
                  >
                    {word}
                  </button>
                ))}
              </div>
            )}
            <textarea
              ref={inputRef}
              value={typed}
              rows={2}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                // Enter answers; Shift+Enter starts a new line.
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void answer()
                }
              }}
              placeholder="Type your answer…"
              aria-label="Your answer"
              autoComplete="off"
              autoCapitalize="sentences"
              spellCheck={false}
              {...learning}
              className="resize-none rounded-row border border-line-strong bg-main px-4 py-3 text-center text-[17px] leading-normal outline-none transition-colors focus:border-accent"
            />
            <LetterButtons
              onLetter={(ch) => {
                setTyped((t) => t + ch)
                inputRef.current?.focus()
              }}
            />
          </form>
        ) : (
          <div className="flex animate-fade-in flex-col gap-4 border-t border-line px-1 pt-5">
            <dl className="flex flex-col gap-4">
              {phase === 'answered' && response && (
                <Row label="You wrote">
                  <div className="flex flex-col items-start gap-1.5">
                    <p {...learning}>{slip ? <Diff parts={slip.diff} /> : marks ? <Marked words={marks.typed} /> : response.text}</p>
                    {compared && <ComparisonChip compared={compared} />}
                  </div>
                </Row>
              )}
              <Row label="Your saved answer">
                {question.myAnswer ? (
                  <Spoken text={question.myAnswer} marks={compared?.own ? marks?.answer : undefined} onPlay={say} />
                ) : (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-muted">None yet.</span>
                    <button type="button" onClick={() => setEditing(true)} className="-my-2 min-h-10 font-medium text-accent-ink hover:text-ink">
                      Write your answer
                    </button>
                  </div>
                )}
              </Row>
              {question.suggested && (
                <Row label="Example">
                  <Spoken text={question.suggested} marks={compared && !compared.own ? marks?.answer : undefined} onPlay={say} />
                </Row>
              )}
              {question.english && (
                <Row label={language.meaning.name}>
                  <Meaning text={question.english} className="text-muted" />
                </Row>
              )}
            </dl>
            {compared && !compared.own && compared.comparison.kind !== 'same' && (
              <p className="text-small text-pretty text-muted">
                {marked ? 'Marked words differ from the example. A name or fact of your own is fine.' : 'Another answer can be right too. Compare the words and their order with the example.'}
              </p>
            )}
            {old.length > 0 && <OldResponses responses={old} />}
          </div>
        )}
      </article>

      <div className="sticky bottom-[calc(68px+env(safe-area-inset-bottom))] z-10 -mx-1 bg-main/95 px-1 pt-3 pb-1 backdrop-blur-sm md:bottom-4">
        {phase === 'ask' ? (
          <div className="grid grid-cols-[2fr_1.5fr_1fr] gap-2">
            <Button variant="primary" size="lg" disabled={!typed.trim()} onClick={() => void answer()}>
              Answer
            </Button>
            <Button variant="outline" size="lg" onClick={show}>
              Show answer
            </Button>
            <Button variant="ghost" size="lg" onClick={() => next('skipped')}>
              Skip
            </Button>
          </div>
        ) : judging ? (
          <div role="group" aria-labelledby="judge-answer" className="flex flex-col gap-2">
            <p ref={judgeRef} id="judge-answer" tabIndex={-1} className="text-center text-small font-medium outline-none">
              Was your answer right?
            </p>
            <div className="grid grid-cols-3 gap-2">
              {JUDGEMENTS.map(({ outcome, label }) => (
                <Button key={outcome} variant="outline" size="lg" onClick={() => next(outcome)}>
                  {label}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <Button ref={nextRef} variant="primary" size="lg" className="w-full" onClick={() => next(phase === 'shown' ? 'shown' : 'right')}>
            {at + 1 < order.length ? 'Next' : 'Finish'}
            <ArrowRight size={16} strokeWidth={1.8} />
          </Button>
        )}
        <div className="hidden justify-center gap-1.5 pt-2.5 text-chip text-muted sm:flex">
          {phase === 'ask' ? (
            <>
              <Kbd>Enter</Kbd> answer · <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> new line · <Kbd>Esc</Kbd> end
            </>
          ) : judging ? (
            <>
              <Kbd>1</Kbd> <Kbd>2</Kbd> <Kbd>3</Kbd> choose · <Kbd>Esc</Kbd> end
            </>
          ) : (
            <>
              <Kbd>Enter</Kbd> next · <Kbd>Esc</Kbd> end
            </>
          )}
        </div>
      </div>

      <QuestionEditorDialog open={editing} question={question} answerOnly={!canEdit} onClose={() => setEditing(false)} onDeleted={reset} />
    </Shell>
  )
}

function Shell({ title, progress, position, children }: { title: string; progress: number; position?: string; children: ReactNode }) {
  const learning = useLearningText()
  return (
    <div className="mx-auto flex w-full max-w-160 flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <Link to="/questions" className="flex min-h-10 items-center gap-1.5 text-small text-muted hover:text-ink">
          <X size={16} strokeWidth={1.8} /> End
        </Link>
        <h1 {...learning} className="min-w-0 truncate text-small font-medium">
          {title}
        </h1>
        <span className="min-w-12 text-right text-small text-muted tabular-nums">{position}</span>
      </div>
      <div
        className="h-1 overflow-hidden rounded-full bg-track"
        role="progressbar"
        aria-valuenow={Math.round(progress * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Practice progress"
      >
        <div className="h-full rounded-full bg-sage-bar transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
      </div>
      {children}
    </div>
  )
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="flex size-10 items-center justify-center rounded-full hover:bg-field hover:text-ink">
      {children}
    </button>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 text-body sm:grid-cols-[128px_1fr] sm:gap-4">
      <dt className="text-small text-muted sm:pt-0.5">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** An answer with the words that differ from the other one marked, also for a screen reader. */
function Marked({ words }: { words: MarkedWord[] }) {
  return words.map((word, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      {word.differs ? (
        <mark className="rounded-[3px] bg-(--t-sand-soft) px-0.5 text-(--t-sand-ink) underline decoration-dotted underline-offset-4">
          {word.text}
          <span lang="en" className="sr-only">
            {' '}
            (differs)
          </span>
        </mark>
      ) : (
        word.text
      )}
    </Fragment>
  ))
}

function Spoken({ text, marks, onPlay }: { text: string; marks?: MarkedWord[]; onPlay: (text: string) => void }) {
  const learning = useLearningText()
  return (
    <div className="flex items-start gap-2">
      <p {...learning} className="font-medium">
        {marks ? <Marked words={marks} /> : text}
      </p>
      <button
        type="button"
        onClick={() => onPlay(text)}
        aria-label="Play"
        title="Play"
        className="-my-2.5 flex size-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-field hover:text-ink"
      >
        <Volume2 size={14} strokeWidth={1.8} />
      </button>
    </div>
  )
}

function ComparisonChip({ compared: { own, comparison } }: { compared: Compared }) {
  const other = own ? 'your saved answer' : 'the example'
  const label = comparison.kind === 'same' ? `Same as ${other}` : comparison.kind === 'close' ? `Close to ${other}` : `Different from ${other}`
  const notes = comparison.kind === 'close' ? comparison.notes : []
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.75 text-chip font-medium',
        comparison.kind === 'same' && 'bg-sage text-sage-ink',
        comparison.kind === 'close' && 'bg-(--t-sand-soft) text-(--t-sand-ink)',
        comparison.kind === 'different' && 'bg-neutral-chip text-muted',
      )}
    >
      {comparison.kind === 'same' && <Check size={13} strokeWidth={2.4} />}
      {[label, ...notes].join(' · ')}
    </span>
  )
}

function OldResponses({ responses }: { responses: QuestionResponse[] }) {
  const learning = useLearningText()
  const [all, setAll] = useState(false)
  const shown = all ? responses : responses.slice(0, OLD_SHOWN)
  return (
    <section className="flex flex-col gap-2 border-t border-line pt-4" aria-label="Old responses">
      <h3 className="text-small text-muted">Old responses</h3>
      <ul className="flex flex-col gap-1.5">
        {shown.map((r) => (
          <li key={r.id} className="grid grid-cols-[56px_1fr] gap-3 text-body">
            <span className="pt-px text-small text-muted tabular-nums">{formatDayMonthShort(dateKey(r.at))}</span>
            <span {...learning}>{r.text}</span>
          </li>
        ))}
      </ul>
      {responses.length > OLD_SHOWN && (
        <button type="button" onClick={() => setAll(!all)} className="self-start text-small font-medium text-accent-ink hover:text-ink">
          {all ? 'Show fewer' : `Show all (${responses.length})`}
        </button>
      )}
    </section>
  )
}

/** What the round came to, the questions to look at again, and the way on. */
function Finished({
  results,
  questions,
  left,
  onMore,
  onAgain,
}: {
  results: QuestionResult[]
  questions: Map<string, QuestionWithAnswer>
  left: number
  onMore: () => void
  onAgain: (ids: string[]) => void
}) {
  const learning = useLearningText()
  const navigate = useNavigate()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const { answered, mostAnswered, title, detail, again } = questionRoundSummary(results)
  // A question deleted since is left out.
  const retry = again.filter((r) => questions.has(r.id))

  useEffect(() => headingRef.current?.focus(), [])

  return (
    <div className="flex animate-rise flex-col gap-6 rounded-flash border border-line bg-main px-5 py-8 sm:px-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className={clsx('flex size-14 items-center justify-center rounded-full', mostAnswered ? 'bg-sage text-sage-ink' : 'bg-field text-muted')}>
          {mostAnswered ? <Check size={26} strokeWidth={2} aria-hidden /> : <MessageCircleQuestionMark size={24} strokeWidth={1.8} aria-hidden />}
        </div>
        <div className="flex flex-col gap-1">
          <h2 ref={headingRef} tabIndex={-1} className="text-[22px] font-semibold tracking-[-0.01em] outline-none">
            {title}
          </h2>
          <p className="text-body text-muted tabular-nums">{detail}</p>
        </div>
      </div>

      {retry.length > 0 && (
        <section aria-label="Look at these again" className="flex flex-col gap-1">
          <h3 className="text-small font-medium text-ink-2">Look at these again</h3>
          <ul className="divide-y divide-line">
            {retry.map(({ id, outcome }) => {
              const question = questions.get(id)!
              const answer = question.myAnswer ?? question.suggested
              return (
                <li key={id} className="flex flex-col gap-0.5 py-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <span {...learning} className="min-w-0 text-body font-medium">
                      {question.question}
                    </span>
                    <span className="shrink-0 pt-0.5 text-chip text-muted">{OUTCOME_LABEL[outcome]}</span>
                  </div>
                  {answer && (
                    <span {...learning} className="text-small text-muted">
                      {answer}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap justify-center gap-2">
        {retry.length > 0 && (
          <Button variant={answered ? 'outline' : 'primary'} size="lg" onClick={() => onAgain(retry.map((r) => r.id))}>
            Try {retry.length === 1 ? 'it' : `these ${retry.length}`} again
          </Button>
        )}
        {left > 0 && (
          <Button variant="outline" size="lg" onClick={onMore}>
            {left} more
          </Button>
        )}
        <Button variant={answered ? 'primary' : 'outline'} size="lg" onClick={() => navigate('/')}>
          Back to Today
        </Button>
      </div>
    </div>
  )
}
