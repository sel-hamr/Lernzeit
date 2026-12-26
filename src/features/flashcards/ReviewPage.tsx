import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import clsx from 'clsx'
import { Check, Ellipsis, Headphones, Keyboard, Pencil, Undo2, Volume2, VolumeX, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { LetterButtons } from '@/components/LetterButtons'
import { EmptyState, Kbd } from '@/components/ui/primitives'
import { CardImage } from '@/components/CardImage'
import { CardGerman } from '@/components/GermanWord'
import { Diff } from '@/components/Diff'
import { Meaning } from '@/components/Meaning'
import { Inline } from '@/features/grammar/RuleText'
import { useUI } from '@/app/ui'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { KeepPageLanguage } from '@/app/learningLanguage'
import { db, newId, updateSettings } from '@/db/db'
import type { Card, CardReview, Deck, Grade, PracticeDeckTime, PracticeKind, PracticeRun } from '@lernzeit/core/types'
import { gradeReview, undoGrade } from '@/data/cards'
import { savePracticeRun } from '@/data/practice'
import { useActiveTimer, useReviews, useCards, useDecks, useLanguage, useMeaningText, useSettings, useStudyQueue } from '@/data/hooks'
import { recordReviewTime } from '@/data/timer'
import { checkCardAnswer, expectedAnswer, type CheckResult } from '@lernzeit/core/answer'
import { isTypingTarget } from '@/lib/browser'
import { parseCloze, stripCloze, wordKind } from '@lernzeit/core/german'
import { cardText, cardTitle, isPluralOnly } from '@lernzeit/core/wordCards'
import type { LanguageCode } from '@lernzeit/core/languages'
import { readPicked } from '@lernzeit/core/picked'
import { addDeckTime, addMissed, addRating, countRatings, inPlan, readPlan, type RoundRatings } from '@lernzeit/core/practice'
import { buildPickedQueue, buildPracticeQueue, comesBackSoon, deckReturn, isFirstMeeting, metCards, pickNextReview, requeueAfterRating, returnLabel, REVIEW_ROUND_SIZE, studiesAhead } from '@lernzeit/core/queue'
import { stopSpeaking } from '@/data/voice'
import { useAutoSay, useSay } from '@/components/useSay'
import { answersFor, directionLabel, directionsFor, GRADE_LABEL, intervalLabel, keepsSlipping, OFFERED_GRADES, previewGrades, type OfferedGrade } from '@lernzeit/core/srs'
import { dateKey, MINUTE } from '@lernzeit/core/time'
import { count } from '@lernzeit/core/text'
import { roundProgress } from './labels'
import { NextPlanStep, WordsToRepeat } from './RoundSummary'

interface Progress {
  /** The round's id, which its saved practice session keeps. */
  roundId: string
  /**
   * `practice`: nothing was due, so the round studies cards ahead of schedule.
   * `picked` and `all`: the cards among them that are not due yet are rated like practice.
   */
  kind: PracticeKind
  main: string[]
  learning: { id: string; due: number }[]
  current: string | null
  reviewed: number
  correct: number
  activeMs: number
  startedAt: number
  /** When the last card was rated; the start until then. */
  lastAt: number
  decks: Record<string, PracticeDeckTime>
  ratings: RoundRatings
  /** The cards rated Again or Hard at any time in the round, for its summary. */
  missed: string[]
}

/** A new round before its first card is picked. */
function startRound(kind: PracticeKind, main: string[], now: number): Omit<Progress, 'current'> {
  return { roundId: newId(), kind, main, learning: [], reviewed: 0, correct: 0, activeMs: 0, startedAt: now, lastAt: now, decks: {}, ratings: {}, missed: [] }
}

interface HistoryEntry {
  progress: Progress
  previous: CardReview
  logId: string
  topicId?: string
  durationMs: number
}

function ClozeSentence({ text, reveal }: { text: string; reveal: boolean }) {
  const cloze = parseCloze(text)
  if (!cloze) return <span>{stripCloze(text)}</span>
  return (
    <span>
      {cloze.before}
      {reveal ? (
        <span className="rounded-md bg-sage px-1.5 py-0.5 text-sage-ink">{cloze.answer}</span>
      ) : (
        <span className="inline-block min-w-[3.5em] border-b-2 border-ink/60 align-baseline" aria-label="hidden word">
          &nbsp;
        </span>
      )}
      {cloze.after}
    </span>
  )
}

function hasPicture(card: Pick<Card, 'imageId' | 'emoji'>): boolean {
  return !!card.imageId || !!card.emoji
}

/**
 * The phone rating bar's height, shared by the bar and the spacer that keeps its room, so they cannot drift.
 * 97px = 1px top border + 8px top padding + 28px Undo row + 4px gap + 56px buttons; below them the safe area (at least 8px).
 * The bar is border-box, so this height includes its padding.
 */
const PHONE_BAR_HEIGHT = 'h-[calc(97px+max(8px,env(safe-area-inset-bottom)))]'

/**
 * A picture's height: `phone` below `md`, `desktop` from there. Once the answer shows (`compact`),
 * phones shrink it so the answer fits above the rating buttons.
 */
const pictureHeight = (compact: boolean, phone: string, desktop: string) => clsx('transition-[height] duration-200', compact ? 'h-20' : phone, desktop)

/**
 * "What is this in German?" with an optional hint, for when a picture could mean more than one word.
 * `compact` (the answer shows): phones hide the question and the hint.
 */
function PictureQuestion({ card, compact }: { card: Card; compact: boolean }) {
  const language = useLanguage()
  const [hint, setHint] = useState(false)
  return (
    <div className="flex flex-col gap-4">
      <CardImage imageId={card.imageId} emoji={card.emoji} label={card.german} seed={card.id} alt="What is this?" className={pictureHeight(compact, 'h-44', 'md:h-65')} />
      <div className={clsx('flex flex-col items-center gap-1.5 text-center text-body text-muted', compact && 'max-md:hidden')}>
        <span>What is this in {language.name}?</span>
        {hint ? (
          <span className="animate-fade-in text-small">
            {wordKind(card)} · <Meaning text={card.english} />
          </span>
        ) : (
          <button type="button" onClick={() => setHint(true)} className="text-small text-accent-ink underline-offset-2 hover:underline">
            Show a hint
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * The question. `compact` (the answer shows): phones shrink the picture and hide the lines the answer
 * repeats, so the answer and the rating buttons fit on the screen.
 */
function Prompt({ card, review, listening, compact, onPlay }: { card: Card; review: CardReview; listening: boolean; compact: boolean; onPlay: () => void }) {
  const language = useLanguage()
  const meaningText = useMeaningText()
  if (listening) {
    return (
      // The card's speaker plays it again once the answer shows.
      <div className={clsx('flex flex-col items-center gap-4 py-6', compact && 'max-md:hidden')}>
        <button
          type="button"
          onClick={onPlay}
          aria-label="Play again"
          className="flex size-20 items-center justify-center rounded-full bg-sage text-sage-ink transition-transform hover:scale-105 active:scale-95"
        >
          <Volume2 size={32} strokeWidth={1.6} />
        </button>
        <div className="text-body text-muted">Type what you hear</div>
      </div>
    )
  }
  switch (review.direction) {
    case 'imageToDe':
      return <PictureQuestion card={card} compact={compact} />
    case 'enToDe':
      return (
        <div className="flex flex-col gap-4">
          {card.type === 'sentence' && hasPicture(card) && (
            <CardImage imageId={card.imageId} emoji={card.emoji} label={card.german} seed={card.id} alt="" className={pictureHeight(compact, 'h-36', 'md:h-55')} />
          )}
          {card.type === 'word' && hasPicture(card) && (
            <CardImage imageId={card.imageId} emoji={card.emoji} label={card.german} seed={card.id} alt="" className={pictureHeight(compact, 'h-36', 'md:h-55')} />
          )}
          {/* The answer repeats a word's English, so phones drop it; a sentence keeps it. */}
          <div className={clsx('flex flex-col items-center gap-2 px-2 py-4 text-center', compact && (card.type === 'word' ? 'max-md:hidden' : 'max-md:py-0'))}>
            <div className={clsx('font-semibold tracking-[-0.01em]', card.type === 'word' ? 'text-[30px]' : 'text-[22px] leading-snug')} {...meaningText}>
              <Meaning text={card.english} />
            </div>
            <div className={clsx('text-small text-muted', compact && 'max-md:hidden')}>{card.type === 'word' ? `${wordKind(card)} · in ${language.name}` : `Say it in ${language.name}`}</div>
          </div>
        </div>
      )
    case 'deToEn':
      return (
        <div className={clsx('flex flex-col items-center gap-2 px-2 py-6 text-center', compact && 'max-md:py-1')}>
          <div className={clsx('font-semibold tracking-[-0.01em]', card.type === 'word' ? 'text-[30px]' : 'text-[22px] leading-snug')} lang={language.speech} dir="auto">
            <CardGerman card={card} />
          </div>
          <div className={clsx('text-small text-muted', compact && 'max-md:hidden')}>What does it mean?</div>
        </div>
      )
    case 'cloze':
      return (
        <div className="flex flex-col gap-4">
          {hasPicture(card) && <CardImage imageId={card.imageId} emoji={card.emoji} label={card.german} seed={card.id} alt="Hint" className={pictureHeight(compact, 'h-36', 'md:h-55')} />}
          {/* The answer repeats the whole sentence and its English, so phones drop them. */}
          <div className={clsx('flex flex-col items-center gap-2 px-2 py-2 text-center', compact && 'max-md:hidden')}>
            <div className="text-[22px] leading-snug font-semibold tracking-[-0.01em]" lang={language.speech} dir="auto">
              <ClozeSentence text={card.german} reveal={false} />
            </div>
            {card.english && (
              <div className="text-small text-muted" {...meaningText}>
                <Meaning text={card.english} />
              </div>
            )}
          </div>
        </div>
      )
  }
}

const SPEEDS = [0.6, 0.8, 1, 1.2]

/** Speed buttons beside the speaker. A speed set with the Settings slider (e.g. 0.95) lights up the closest one. */
function SpeedButtons({ rate, onChange }: { rate: number; onChange: (rate: number) => void }) {
  const active = SPEEDS.reduce((best, s) => (Math.abs(s - rate) < Math.abs(best - rate) ? s : best))
  return (
    <div role="radiogroup" aria-label="Speaking speed" className="flex items-center gap-0.5 rounded-full bg-field p-0.5">
      {SPEEDS.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={s === active}
          title={s === 1 ? 'Normal speed' : `${s}× speed`}
          onClick={(e) => {
            onChange(s)
            // After a mouse click, hand focus back so Space keeps revealing and rating.
            if (e.detail > 0) e.currentTarget.blur()
          }}
          className={clsx(
            'h-7 min-w-9 rounded-full px-2 text-chip font-medium tabular-nums transition-[background-color,color,box-shadow] duration-150',
            s === active ? 'bg-main text-ink shadow-tab' : 'text-muted hover:text-ink',
          )}
        >
          {s}×
        </button>
      ))}
    </div>
  )
}

/** Phones: the speed buttons and Edit card in a small menu on the card. Escape or a tap outside closes it. */
/** The phone's menu on the card: the speaking speed, and Edit card when `onEdit` is given. */
function CardMenu({ rate, onRate, onEdit }: { rate: number; onRate: (rate: number) => void; onEdit?: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  return (
    <div
      ref={ref}
      className="relative md:hidden"
      onKeyDown={(e) => {
        // Escape closes the menu, not the round.
        if (e.key === 'Escape' && open) {
          e.stopPropagation()
          setOpen(false)
        }
      }}
    >
      <button
        type="button"
        aria-label={onEdit ? 'Speed and edit' : 'Speaking speed'}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={clsx('flex size-8 items-center justify-center rounded-full hover:bg-field hover:text-ink', open && 'bg-field text-ink')}
      >
        <Ellipsis size={16} strokeWidth={1.8} />
      </button>
      {open && (
        <div id={panelId} className="absolute top-full right-0 z-20 mt-1 flex w-max animate-fade-in flex-col gap-1.5 rounded-row border border-line bg-main p-1.5 shadow-popup">
          <span className="px-1.5 pt-0.5 text-chip text-muted">Speaking speed</span>
          <SpeedButtons rate={rate} onChange={onRate} />
          {onEdit && (
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onEdit()
              }}
              className="flex h-9 items-center gap-2 rounded-img px-2 text-small text-ink-2 hover:bg-field hover:text-ink"
            >
              <Pencil size={15} strokeWidth={1.8} aria-hidden /> Edit card
            </button>
          )}
        </div>
      )}
    </div>
  )
}

const sameText = (a: string, b: string) => a.trim().toLowerCase().replace(/[.!?]+$/, '') === b.trim().toLowerCase().replace(/[.!?]+$/, '')

/**
 * The card's word inside its example sentence, marked so it stands out.
 * The mark covers the whole word it sits in, so "Saft" marks all of "Orangensaft".
 */
function Highlighted({ sentence, word }: { sentence: string; word: string }) {
  const at = word ? sentence.toLowerCase().indexOf(word.toLowerCase()) : -1
  if (at < 0) return <>{sentence}</>
  const letter = /[\p{L}\p{M}-]/u
  let start = at
  let end = at + word.length
  while (start > 0 && letter.test(sentence[start - 1])) start--
  while (end < sentence.length && letter.test(sentence[end])) end++
  return (
    <>
      {sentence.slice(0, start)}
      <mark className="rounded-sm bg-sage px-0.5 text-sage-ink">{sentence.slice(start, end)}</mark>
      {sentence.slice(end)}
    </>
  )
}

const repeatsCard = (card: Card, text: string, language: LanguageCode) => [card.german, card.english, cardText(card, language)].some((t) => sameText(text, t))

/** The card's example sentence, unless it only repeats the card. */
function exampleOf(card: Card, language: LanguageCode): string | undefined {
  const example = card.exampleDe?.trim()
  return example && !repeatsCard(card, example, language) ? example : undefined
}

/** The example sentence under a word's answer. */
function Example({ card, onSpeak }: { card: Card; onSpeak: (text: string) => void }) {
  const language = useLanguage()
  const meaningText = useMeaningText()
  const de = exampleOf(card, language.code)
  const en = card.exampleEn?.trim()
  if (!de) return null
  return (
    <figure className="mt-1 flex w-full flex-col gap-1.5 rounded-row border border-line bg-soft px-4 py-3.5 text-start">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <figcaption className="text-chip font-medium text-muted">Example</figcaption>
          <p lang={language.speech} dir="auto" className="text-[18px] leading-snug text-pretty">
            <Highlighted sentence={de} word={cardTitle(card, language.code).word} />
          </p>
          {en && !repeatsCard(card, en, language.code) && (
            <p {...meaningText} className="text-[15px] leading-snug text-pretty text-muted">
              <Inline text={en} />
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onSpeak(de)}
          aria-label="Play the example"
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-field hover:text-ink"
        >
          <Volume2 size={16} strokeWidth={1.8} />
        </button>
      </div>
    </figure>
  )
}

function Answer({ card, review, listening, firstMeeting, onSpeak }: { card: Card; review: CardReview; listening: boolean; firstMeeting: boolean; onSpeak: (text: string) => void }) {
  const language = useLanguage()
  const meaningText = useMeaningText()
  const showImage = (listening || review.direction === 'deToEn') && hasPicture(card) && card.type === 'word'
  // A card that keeps slipping always shows its example: a word in a sentence sticks better than alone.
  const slipping = keepsSlipping(review)
  if (review.direction === 'deToEn' && !listening) {
    // So does a word met for the first time.
    const withExample = (slipping || firstMeeting) && !!exampleOf(card, language.code)
    return (
      <>
        <div className="flex flex-col items-center gap-1.5 text-center" {...meaningText}>
          <div className={clsx('font-semibold tracking-[-0.01em]', card.type === 'word' ? 'text-[26px]' : 'text-[20px] leading-snug')}>
            <Meaning text={card.english} />
          </div>
          {/* The word and its meaning are centred; the example's translation starts at its language's edge. */}
          {card.exampleEn && !withExample && (
            <div className="w-full text-start text-[15px] leading-snug text-pretty text-muted">
              <Inline text={card.exampleEn} />
            </div>
          )}
        </div>
        {withExample && <Example card={card} onSpeak={onSpeak} />}
      </>
    )
  }
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      {showImage && <CardImage imageId={card.imageId} emoji={card.emoji} label={card.german} seed={card.id} alt="" className="h-20 w-full md:h-55" />}
      <div className={clsx('font-semibold tracking-[-0.01em]', card.type === 'word' ? 'text-[30px]' : 'text-[22px] leading-snug')} lang={language.speech} dir="auto">
        {card.type === 'cloze' ? <ClozeSentence text={card.german} reveal /> : <CardGerman card={card} />}
      </div>
      <div className="flex flex-col gap-1 text-[16px] leading-snug text-muted">
        {card.type === 'word' && (
          <span>
            <Meaning text={card.english} />
            {card.plural && !isPluralOnly(card, language.code) && (
              <>
                {' · plural '}
                {card.plural}
              </>
            )}
            {card.feminine && (
              <>
                {' · feminine '}
                <span lang={language.speech}>{card.feminine}</span>
              </>
            )}
          </span>
        )}
        {card.type !== 'word' && (listening || review.direction === 'cloze') && (
          <span>
            <Meaning text={card.english} />
          </span>
        )}
        {card.verbForms && <span lang={language.speech}>{card.verbForms}</span>}
      </div>
      {(card.type === 'word' || slipping) && <Example card={card} onSpeak={onSpeak} />}
    </div>
  )
}

/** A round of practice. It runs to its end in the Learning language it started in, whatever another device switches to. */
export default function ReviewPage() {
  return (
    <KeepPageLanguage>
      <Round />
    </KeepPageLanguage>
  )
}

function Round() {
  const [params] = useSearchParams()
  const { state: locationState } = useLocation()
  const navigate = useNavigate()
  const { openCardEditor } = useUI()
  const canEdit = useCanEditLibrary()
  const cardParam = params.get('card') ?? undefined
  // The decks, directions and cards chosen in the Review dialog. Kept by value, so it changes only with the address.
  const query = params.toString()
  const plan = useMemo(() => readPlan(new URLSearchParams(query)), [query])
  const picked = useMemo(() => readPicked(locationState), [locationState])
  const study = useStudyQueue(plan, 3_600_000)
  const cards = useCards()
  const decks = useDecks()
  const allReviews = useReviews()
  const settings = useSettings()
  const language = useLanguage()
  const meaningText = useMeaningText()
  const timer = useActiveTimer()

  const [progress, setProgress] = useState<Progress | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [revealed, setRevealed] = useState(false)
  const [typed, setTyped] = useState('')
  const [check, setCheck] = useState<CheckResult | null>(null)
  const [busy, setBusy] = useState(false)
  // When the answer was shown, for the waits under the rating buttons.
  const [previewAt, setPreviewAt] = useState(0)
  const shownAt = useRef(0)
  const runId = useRef(newId())
  const topicTime = useRef(new Map<string, { start: number; ms: number }>())
  const inputRef = useRef<HTMLInputElement>(null)

  const cardById = useMemo(() => new Map((cards ?? []).map((c) => [c.id, c])), [cards])
  const deckById = useMemo(() => new Map(decks.map((d) => [d.id, d])), [decks])
  const reviewById = useMemo(() => new Map((allReviews ?? []).map((r) => [r.id, r])), [allReviews])

  // The next card, never the word just shown (`lastId`) while another word is left.
  const pickNext = useCallback(
    (p: Omit<Progress, 'current'>, now: number, lastId?: string | null): Progress =>
      pickNextReview(p, now, (id) => reviewById.get(id)?.cardId, lastId),
    [reviewById],
  )

  // A round of cards to study ahead of schedule, so there is always a word to practise.
  // With `every`, the round takes the plan's decks and directions whole, or `plan.size` questions of them.
  const practiceIds = useCallback(
    (every = false) => {
      const reviews = (allReviews ?? []).filter((r) => inPlan(r, plan))
      const createdAt = (id: string) => cardById.get(id)?.createdAt
      return buildPracticeQueue({ reviews, decks, now: Date.now(), createdAt, ...(every ? { size: plan.size ?? Infinity } : { started: study.started }) }).map((r) => r.id)
    },
    [allReviews, decks, plan, cardById, study.started],
  )

  // The cards picked in Flashcards, in each direction their deck practises.
  const pickedIds = useCallback(() => {
    if (!picked) return []
    const directions = (id: string) => {
      const card = cardById.get(id)
      const deck = card ? deckById.get(card.deckId) : undefined
      return card && deck ? directionsFor(card, deck) : []
    }
    return buildPickedQueue({ reviews: allReviews ?? [], cardIds: picked, directions }).map((r) => r.id)
  }, [picked, allReviews, cardById, deckById])

  // What is due today of the plan's decks and directions, with the day's new words.
  const dueIds = useMemo(() => study.queue.map((r) => r.id), [study.queue])

  // Take a snapshot of the queue once, so the session does not shift under you.
  useEffect(() => {
    if (progress || !study.loaded || !cards || !allReviews) return
    // useDecks gives an empty list until the decks load, and every card has a deck: without
    // this wait a round opened before then leaves out every card and says there are none.
    if (cards.length && !decks.length) return
    let ids: string[]
    let kind: PracticeKind
    if (picked) {
      ids = pickedIds()
      kind = 'picked'
    } else if (cardParam) {
      const card = cards.find((c) => c.id === cardParam)
      const deck = card ? deckById.get(card.deckId) : undefined
      const dirs = card && deck ? directionsFor(card, deck) : []
      ids = allReviews.filter((r) => r.cardId === cardParam && dirs.includes(r.direction)).map((r) => r.id)
      kind = 'card'
    } else if (plan.scope === 'all') {
      ids = practiceIds(true)
      kind = 'all'
    } else if (dueIds.length) {
      ids = dueIds.slice(0, REVIEW_ROUND_SIZE)
      kind = 'due'
    } else {
      ids = practiceIds()
      kind = 'practice'
    }
    const now = Date.now()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time snapshot once data has loaded
    setProgress(pickNext(startRound(kind, ids, now), now))
    shownAt.current = now
  }, [progress, study.loaded, dueIds, plan, cards, allReviews, decks, picked, pickedIds, cardParam, deckById, practiceIds, pickNext])

  // Starts another round once a session ends: the picked cards or every card again, what is still due, or a practice round.
  // Undo history belongs to the round before. The round opens with a different word from the one that ended the last.
  const again: PracticeKind = picked ? 'picked' : plan.scope === 'all' ? 'all' : dueIds.length ? 'due' : 'practice'
  const nextRound = useCallback(() => {
    if (again === 'picked') return pickedIds()
    return again === 'due' ? dueIds.slice(0, REVIEW_ROUND_SIZE) : practiceIds(again === 'all')
  }, [again, pickedIds, practiceIds, dueIds])
  const practiseMore = useCallback(() => {
    const lastId = history.at(-1)?.previous.id
    setHistory([])
    const now = Date.now()
    setProgress(pickNext(startRound(again, nextRound(), now), now, lastId))
  }, [again, nextRound, pickNext, history])
  const canPractise = useMemo(() => !cardParam && nextRound().length > 0, [cardParam, nextRound])

  // Saves the round for Practice history. Picked cards and a single card practise each card's own directions.
  const saveRound = useCallback(
    (p: Omit<Progress, 'current'>) => {
      const run: PracticeRun = {
        id: p.roundId,
        language: language.code,
        kind: p.kind,
        start: p.startedAt,
        end: p.lastAt,
        activeMs: p.activeMs,
        reviewed: p.reviewed,
        correct: p.correct,
        directions: p.kind === 'picked' || p.kind === 'card' ? [] : plan.directions,
        decks: p.decks,
        day: dateKey(p.startedAt),
      }
      return savePracticeRun(run)
    },
    [plan, language],
  )

  const review = progress?.current ? reviewById.get(progress.current) : undefined
  const card = review ? cardById.get(review.cardId) : undefined
  const deck: Deck | undefined = card ? deckById.get(card.deckId) : undefined
  // The very first time a word is shown: it says so, and asks only whether the word is known. Kept still
  // while a rating is saved, or the answers would change under the finger once the card is no longer new.
  const met = useMemo(() => metCards(allReviews ?? []), [allReviews])
  const isFirst = !!review && isFirstMeeting(review, met)
  const [firstMeeting, setFirstMeeting] = useState(isFirst)
  if (!busy && firstMeeting !== isFirst) setFirstMeeting(isFirst)
  const answers = useMemo(() => answersFor(firstMeeting), [firstMeeting])
  const listening = settings.listeningMode
  const typing = settings.typingMode || listening

  // Skip reviews whose card was deleted mid-session.
  useEffect(() => {
    if (progress?.current && allReviews && cards && (!review || !card)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- advance past a missing card
      setProgress((p) => (p ? pickNext(p, Date.now(), p.current) : p))
    }
  }, [progress, review, card, allReviews, cards, pickNext])

  const say = useSay()
  const play = useCallback(() => {
    if (card) say(cardText(card, language.code))
  }, [card, say, language.code])
  const autoSay = useAutoSay()
  const autoPlay = useCallback(() => {
    if (card) autoSay(cardText(card, language.code))
  }, [card, autoSay, language.code])

  // Saves the speed (the same setting as in Settings) and replays the word so the change is heard,
  // but only when the German is already on screen or is the question, so it never gives the answer away.
  const changeRate = (rate: number) => {
    void updateSettings({ speechRate: rate })
    const germanShown = revealed || listening || review?.direction === 'deToEn'
    if (card && germanShown) say(cardText(card, language.code), rate)
  }

  // A new card, or the same card back again: its turn in the round, as on Android. The answer state resets
  // while rendering, so the card is never drawn with the answer of its last turn showing.
  const turnKey = progress?.current ? `${progress.current}:${progress.reviewed}` : null
  const [shownTurn, setShownTurn] = useState(turnKey)
  if (shownTurn !== turnKey) {
    setShownTurn(turnKey)
    setRevealed(false)
    setTyped('')
    setCheck(null)
  }
  // Then its time starts, and in listening mode it plays.
  // Leaving a card stops its audio, so a word still being read never plays over the next question.
  useEffect(() => {
    shownAt.current = Date.now()
    const listen = turnKey && listening ? setTimeout(autoPlay, 250) : undefined
    if (turnKey && typing) setTimeout(() => inputRef.current?.focus(), 30)
    return () => {
      clearTimeout(listen)
      stopSpeaking()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnKey])

  const reveal = useCallback(() => {
    if (!card || !review || revealed) return
    if (typing) {
      const result = checkCardAnswer(typed, expectedAnswer(card, review.direction, listening, language.code), language.code)
      setCheck(result)
    }
    setPreviewAt(Date.now())
    setRevealed(true)
    if (settings.autoPlayAudio && !listening) autoPlay()
    inputRef.current?.blur()
  }, [card, review, revealed, typing, typed, listening, settings.autoPlayAudio, autoPlay, language.code])

  // A practice round caps every rating; a round of picked or all cards caps only the cards it studies ahead of schedule.
  const capped = useCallback(
    (r: CardReview, now: number) => !!progress && (progress.kind === 'practice' || ((progress.kind === 'picked' || progress.kind === 'all') && studiesAhead(r, now))),
    [progress],
  )

  const grade = useCallback(
    async (g: Grade) => {
      if (!progress || !review || !card || busy || !revealed) return
      setBusy(true)
      try {
        const now = Date.now()
        const durationMs = Math.min(now - shownAt.current, 120_000)
        const result = await gradeReview(review.id, g, durationMs, db, capped(review, now))
        if (!result) return
        const topicId = deck?.topicId
        setHistory((h) => [...h.slice(-30), { progress, previous: result.previous, logId: result.logId, topicId, durationMs }])

        // Practising a deck or picked cards brings a card back by its rating (Again soon, Good later);
        // other rounds bring back cards still being learned when FSRS has them due within minutes.
        const learning = [...progress.learning]
        let main = progress.main
        if (practisesDeck(progress.kind)) main = requeueAfterRating(main, review.id, g)
        else {
          if (comesBackSoon(result.next, now)) learning.push({ id: review.id, due: result.next.due })
        }
        const next = {
          ...progress,
          main,
          learning,
          reviewed: progress.reviewed + 1,
          correct: progress.correct + (g > 1 ? 1 : 0),
          ratings: addRating(progress.ratings, review.id, g),
          missed: addMissed(progress.missed, review.cardId, g),
          activeMs: progress.activeMs + durationMs,
          lastAt: now,
          decks: addDeckTime(progress.decks, review.deckId, durationMs, g > 1),
        }
        setProgress(pickNext(next, now, review.id))
        void saveRound(next)

        // Review time counts toward the deck's topic, unless a timer is already counting it.
        if (settings.countReviewTime && topicId && timer?.topicId !== topicId) {
          const entry = topicTime.current.get(topicId) ?? { start: now - durationMs, ms: 0 }
          entry.ms += durationMs
          topicTime.current.set(topicId, entry)
          if (entry.ms >= MINUTE) {
            void recordReviewTime({ runId: `${runId.current}:${topicId}`, topicId, start: entry.start, end: now, minutes: entry.ms / MINUTE })
          }
        }
      } finally {
        setBusy(false)
      }
    },
    [progress, review, card, busy, revealed, capped, deck, settings.countReviewTime, timer, pickNext, saveRound],
  )

  const undo = useCallback(async () => {
    const last = history.at(-1)
    if (!last || busy) return
    setBusy(true)
    try {
      await undoGrade(last.previous, last.logId)
      if (last.topicId) {
        const entry = topicTime.current.get(last.topicId)
        if (entry) {
          entry.ms = Math.max(0, entry.ms - last.durationMs)
          if (entry.ms >= MINUTE) void recordReviewTime({ runId: `${runId.current}:${last.topicId}`, topicId: last.topicId, start: entry.start, end: Date.now(), minutes: entry.ms / MINUTE })
          else await db.sessions.where('runId').equals(`${runId.current}:${last.topicId}`).delete()
        }
      }
      setHistory((h) => h.slice(0, -1))
      setProgress(last.progress)
      await saveRound(last.progress)
    } finally {
      setBusy(false)
    }
  }, [history, busy, saveRound])

  // What Space and Enter save: what the typed answer earned, else the main button (a new word is new to you).
  const suggested: Grade | null = check ? (check.verdict === 'wrong' ? 1 : 3) : null
  const mainGrade: Grade = suggested ?? (firstMeeting ? 1 : 3)

  // Space shows the answer, the numbers rate, Z undoes, Escape leaves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.altKey) return
      // An open dialog (Edit card, Search) has the keys: Escape closes it, not the round.
      if (document.querySelector('dialog[open]')) return
      if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || !isTypingTarget(e.target))) {
        if (isTypingTarget(e.target) && !e.ctrlKey) return
        e.preventDefault()
        void undo()
        return
      }
      if (e.ctrlKey) return
      if (e.key === 'Escape') {
        navigate('/flashcards')
        return
      }
      if (isTypingTarget(e.target)) return
      if (e.code === 'Space' || (e.key === 'Enter' && !revealed)) {
        if ((e.target as HTMLElement).closest('button') && e.code === 'Space') return
        e.preventDefault()
        if (!revealed) reveal()
        else void grade(mainGrade)
        return
      }
      if (e.key === 'Enter' && revealed && check) {
        e.preventDefault()
        void grade(mainGrade)
        return
      }
      const answer = answers[Number(e.key) - 1]
      if (revealed && answer) {
        e.preventDefault()
        void grade(answer.grade)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [reveal, grade, undo, revealed, check, answers, mainGrade, navigate])

  if (!progress) return <div className="h-60" aria-busy="true" />

  const remaining = (progress.current ? 1 : 0) + progress.main.length + progress.learning.length
  const pct = progress.reviewed + remaining ? progress.reviewed / (progress.reviewed + remaining) : 1
  // More is due today than one round holds: the round says so, or it would not match the number on Today.
  const waiting = progress.kind === 'due' ? dueIds.filter((id) => !inRound(progress, id)).length : 0
  // A review says when FSRS brings the card back; `previewAt` keeps the times still while the answer shows.
  const intervals = review && revealed && progress.kind === 'due' ? previewGrades(review.fsrs, previewAt) : null
  // The blue button: Good, or for a word never seen, that it is new.
  const main: Grade = firstMeeting ? 1 : 3
  const answerInMeaning = !!card && !!review && !expectedAnswer(card, review.direction, listening, language.code).inLearningLanguage

  // Mute turns off the audio that plays when the answer is shown (the same switch as in Settings).
  // Listening mode keeps its sound, since hearing the word is the question.
  const muted = !settings.autoPlayAudio
  const toggleMute = () => {
    if (!muted) stopSpeaking()
    void updateSettings({ autoPlayAudio: muted })
  }

  const toggles = (
    <div className="flex items-center gap-1">
      {!listening && <ModeToggle on={muted} label="Mute" icon={<VolumeX size={16} strokeWidth={1.7} />} onClick={toggleMute} />}
      <ModeToggle
        on={settings.typingMode}
        label="Typing"
        icon={<Keyboard size={16} strokeWidth={1.7} />}
        onClick={() => void updateSettings({ typingMode: !settings.typingMode })}
      />
      <ModeToggle
        on={listening}
        label="Listening"
        icon={<Headphones size={16} strokeWidth={1.7} />}
        onClick={() => void updateSettings({ listeningMode: !listening })}
      />
    </div>
  )

  return (
    <div className="mx-auto flex w-full max-w-160 flex-col gap-3 md:gap-5">
      {/* One line: End, the questions left, and the toggles. Desktop counts the ratings under the bar. */}
      <div className="flex items-center justify-between gap-3">
        <Link to="/flashcards" className="flex shrink-0 items-center gap-1.5 text-small text-muted hover:text-ink">
          <X size={16} strokeWidth={1.8} /> End
        </Link>
        {progress.current && (
          <>
            <span className="text-small font-medium whitespace-nowrap text-muted tabular-nums md:hidden">{roundProgress(progress.reviewed, remaining)}<span className="sr-only"> questions</span></span>
            <span className="hidden text-small font-medium text-muted tabular-nums md:inline">{count(remaining, 'question')} left</span>
          </>
        )}
        {toggles}
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-track" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Session progress">
        <div className="h-full rounded-full bg-sage-bar transition-[width] duration-300" style={{ width: `${pct * 100}%` }} />
      </div>
      {progress.current && (
        <div className={clsx('items-center justify-between gap-3 text-chip text-muted tabular-nums md:-mt-2 md:flex', waiting ? 'flex' : 'hidden')}>
          <div className="hidden gap-3 font-medium md:flex">
            <RatingCounts ratings={progress.ratings} />
          </div>
          {waiting > 0 && <span>{count(waiting, 'more question')} today after this round</span>}
        </div>
      )}

      {!progress.current || !card || !review ? (
        <SessionDone
          reviewed={progress.reviewed}
          correct={progress.correct}
          activeMs={progress.activeMs}
          missed={progress.missed.flatMap((id) => cardById.get(id) ?? [])}
          kind={progress.kind}
          filtered={plan.deckIds.length > 0 || plan.directions.length > 0}
          onUndo={history.length ? () => void undo() : undefined}
          stillDue={again === 'due' ? dueIds.length : 0}
          onPractise={canPractise ? practiseMore : undefined}
        />
      ) : (
        <>
          <article key={review.id + progress.reviewed} data-tour="practice-card" className="flex animate-flip-in flex-col gap-3 rounded-flash border border-line bg-main p-3 pb-4 shadow-panel md:gap-5 md:p-4 md:pb-7">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-1 text-chip text-muted">
              <span className="min-w-0 max-md:flex-1 max-md:truncate">
                {deck?.name} · {listening ? 'Listening' : directionLabel(review.direction, language)}
              </span>
              <div className="ml-auto flex items-center gap-1">
                <button type="button" onClick={play} aria-label={`Play ${language.name} audio`} className="flex size-8 items-center justify-center rounded-full hover:bg-field hover:text-ink">
                  <Volume2 size={16} strokeWidth={1.8} />
                </button>
                <div className="hidden items-center gap-1 md:flex">
                  <SpeedButtons rate={settings.speechRate} onChange={changeRate} />
                  {canEdit && (
                    <>
                      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
                      <button type="button" onClick={() => openCardEditor({ cardId: card.id })} aria-label="Edit card" className="flex size-8 items-center justify-center rounded-full hover:bg-field hover:text-ink">
                        <Pencil size={15} strokeWidth={1.8} />
                      </button>
                    </>
                  )}
                </div>
                <CardMenu rate={settings.speechRate} onRate={changeRate} onEdit={canEdit ? () => openCardEditor({ cardId: card.id }) : undefined} />
              </div>
            </div>

            {firstMeeting && (
              <p className="flex items-center gap-2 px-1 text-small text-muted">
                <span className="rounded-full bg-sage px-2.5 py-0.5 text-chip font-medium text-sage-ink">New word</span>
                {!revealed && 'Guess, then look'}
              </p>
            )}

            <Prompt card={card} review={review} listening={listening} compact={revealed} onPlay={play} />

            {typing && (
              <form
                className="flex flex-col gap-2 px-1"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!revealed) reveal()
                  else if (suggested) void grade(suggested)
                }}
              >
                <input
                  ref={inputRef}
                  value={typed}
                  readOnly={revealed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder={answerInMeaning ? `Type in ${language.meaning.name}` : `Type in ${language.name}${TYPING_EXAMPLE[language.code]}`}
                  aria-label="Your answer"
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  {...(answerInMeaning ? meaningText : { lang: language.speech, dir: 'auto' })}
                  className={clsx(
                    'h-12 rounded-row border bg-main px-4 text-[17px] outline-none transition-colors',
                    // Arabic starts at the right edge, as it is read.
                    answerInMeaning && meaningText.dir ? 'text-right' : 'text-center',
                    !check && 'border-line-strong focus:border-accent',
                    check?.verdict === 'exact' && 'border-sage-border bg-sage',
                    check?.verdict === 'close' && 'border-(--t-sand-border) bg-(--t-sand-soft)',
                    check?.verdict === 'wrong' && 'border-red-soft bg-red-soft',
                  )}
                />
                {!revealed && (
                  <LetterButtons
                    onLetter={(ch) => {
                      setTyped((t) => t + ch)
                      inputRef.current?.focus()
                    }}
                  />
                )}
              </form>
            )}

            {/* There before the answer is checked, so a screen reader hears the verdict arrive. */}
            {typing && (
              <div role="status" className={clsx(!check && 'sr-only')}>
                {check && <Verdict check={check} typed={typed} inMeaning={answerInMeaning} />}
              </div>
            )}

            {revealed && (
              <div className="flex animate-fade-in flex-col gap-3 border-t border-line pt-3 md:gap-4 md:pt-5">
                {keepsSlipping(review) && <span className="self-center rounded-full bg-(--t-sand-soft) px-3 py-1 text-chip font-medium text-(--t-sand-ink)">Keeps slipping</span>}
                <Answer card={card} review={review} listening={listening} firstMeeting={firstMeeting} onSpeak={say} />
              </div>
            )}
          </article>

          {/* Phones: fixed to the bottom above the safe area, Undo just above the buttons; the spacer below keeps its room. */}
          <div
            className={clsx(
              'fixed inset-x-0 bottom-0 z-30 border-t border-line bg-main/95 px-4 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] backdrop-blur-sm',
              PHONE_BAR_HEIGHT,
              'md:sticky md:inset-x-auto md:bottom-4 md:z-10 md:-mx-1 md:h-auto md:border-t-0 md:px-1 md:pt-3 md:pb-1',
            )}
          >
            <div className="mx-auto flex w-full max-w-160 flex-col gap-1 md:gap-0">
              {!revealed ? (
                <Button data-tour="practice-show" variant="primary" size="lg" className="w-full max-md:h-14" onClick={reveal}>
                  {typing ? 'Check' : 'Show answer'}
                  <span className="hidden font-normal sm:inline">{typing ? 'Enter' : 'Space'}</span>
                </Button>
              ) : (
                <div data-tour="practice-rate" className="grid grid-cols-3 gap-2">
                  {answers.map(({ grade: g, label }, i) => (
                    <button
                      key={g}
                      type="button"
                      disabled={busy}
                      onClick={() => void grade(g)}
                      className={clsx(
                        'flex h-14 flex-col items-center justify-center gap-0.5 rounded-row border text-body font-medium transition-[background-color,transform] active:scale-[0.98]',
                        g === main ? 'border-accent bg-accent text-on-accent hover:border-accent-hover hover:bg-accent-hover' : 'border-line-strong bg-main hover:bg-soft',
                        g === 1 && !firstMeeting && 'text-red-ink',
                        suggested === g && 'ring-2 ring-accent ring-offset-2 ring-offset-main',
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        {label}
                        <span className={clsx('hidden text-chip sm:inline', g !== main && 'text-muted')}>{i + 1}</span>
                      </span>
                      {practisesDeck(progress.kind) && <span className={clsx('text-chip', g !== main && 'text-muted')}>{returnLabel(deckReturn(progress.main, review.id, g))}</span>}
                      {intervals && <span className={clsx('text-chip tabular-nums', g !== main && 'text-muted')}>{intervalLabel(intervals[g].due, previewAt)}</span>}
                    </button>
                  ))}
                </div>
              )}
              <div className="-order-1 flex h-7 items-center justify-between text-chip text-muted md:order-none md:h-auto md:pt-2.5">
                <span className="hidden gap-1.5 md:flex">
                  <Kbd>Space</Kbd> show / {answers.find((a) => a.grade === mainGrade)!.label.toLowerCase()} · <Kbd>1</Kbd>–<Kbd>{answers.length}</Kbd> rate · <Kbd>Z</Kbd> undo
                </span>
                {history.length > 0 && (
                  <button type="button" onClick={() => void undo()} className="ml-auto flex h-7 items-center gap-1 px-1 hover:text-ink md:h-auto md:px-0">
                    <Undo2 size={14} strokeWidth={1.8} /> Undo
                  </button>
                )}
              </div>
            </div>
          </div>
          <div aria-hidden className={clsx(PHONE_BAR_HEIGHT, 'shrink-0 md:hidden')} />
        </>
      )}
    </div>
  )
}

function ModeToggle({ on, label, icon, onClick }: { on: boolean; label: string; icon: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      title={`${label} mode`}
      className={clsx(
        'flex h-8 items-center gap-1.5 rounded-full px-2.5 text-chip font-medium transition-colors',
        on ? 'bg-sage text-sage-ink' : 'text-muted hover:bg-field hover:text-ink',
      )}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}

/** `inMeaning`: the answer was typed in the Meaning language, so Arabic letters are marked from the right. */
function Verdict({ check, typed, inMeaning }: { check: CheckResult; typed: string; inMeaning: boolean }) {
  const meaningText = useMeaningText()
  const label = check.verdict === 'exact' ? 'Correct' : check.verdict === 'close' ? 'Almost' : 'Not quite'
  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <span
        className={clsx(
          'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-chip font-medium',
          check.verdict === 'exact' && 'bg-sage text-sage-ink',
          check.verdict === 'close' && 'bg-(--t-sand-soft) text-(--t-sand-ink)',
          check.verdict === 'wrong' && 'bg-red-soft text-red-ink',
        )}
      >
        {check.verdict !== 'wrong' && <Check size={13} strokeWidth={2.4} />}
        {label}
        {check.notes.length > 0 && ` · ${check.notes.join(' · ')}`}
      </span>
      {typed.trim() && check.verdict !== 'exact' && (
        <div className="text-body">
          <span className="text-muted">You typed </span>
          <bdi {...(inMeaning ? meaningText : {})}>
            <Diff parts={check.diff} />
          </bdi>
        </div>
      )}
    </div>
  )
}

/** Whether a review is still to come in this round, or on screen. */
const inRound = (p: Progress, id: string) => p.current === id || p.main.includes(id) || p.learning.some((l) => l.id === id)

/** How a typed word looks, in the placeholder: with its article, or bare in English. */
const TYPING_EXAMPLE: Record<LanguageCode, string> = { de: ', e.g. der Hund', fr: ', e.g. le chien', en: '' }

/** Practising a deck or picked cards: a rating says when the card comes back in the session. */
const practisesDeck = (kind: PracticeKind) => kind === 'all' || kind === 'picked'

const RATING_COLOR: Record<OfferedGrade, string> = { 1: 'text-red-ink', 3: 'text-sage-ink', 4: 'text-blue-ink' }

/** "Again 2 · Good 9 · Easy 3": the cards at each latest rating. */
function RatingCounts({ ratings }: { ratings: RoundRatings }) {
  const counts = countRatings(ratings)
  return OFFERED_GRADES.map((g) => (
    <span key={g} className={RATING_COLOR[g]} title={GRADE_LABEL[g]}>
      {GRADE_LABEL[g]} {counts[g]}
    </span>
  ))
}

const DONE_TITLE: Record<PracticeKind, string> = {
  due: 'Review done',
  practice: 'Practice round done',
  all: 'Deck done',
  picked: 'Your cards are done',
  card: 'Card reviewed',
}

function SessionDone({
  reviewed,
  correct,
  activeMs,
  missed,
  kind,
  filtered,
  stillDue,
  onUndo,
  onPractise,
}: {
  reviewed: number
  correct: number
  activeMs: number
  /** The words rated Again or Hard, in the order they were missed. */
  missed: Card[]
  kind: PracticeKind
  /** The Review dialog chose some of the decks or directions. */
  filtered: boolean
  /** Cards still due today, which another round brings. */
  stillDue: number
  onUndo?: () => void
  onPractise?: () => void
}) {
  const navigate = useNavigate()
  const language = useLanguage()
  const { openCardEditor } = useUI()
  const canEdit = useCanEditLibrary()
  // The last answer's button is gone, so the keyboard and a screen reader go on from the summary's title.
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  // Picked cards that were all deleted before the round began.
  if (reviewed === 0 && kind === 'picked') {
    return (
      <div className="rounded-flash border border-line bg-main">
        <EmptyState
          icon={<Check size={20} strokeWidth={1.8} />}
          title="Nothing to practise"
          action={
            <Button variant="outline" onClick={() => navigate('/flashcards')}>
              Pick cards
            </Button>
          }
        >
          The cards you picked were deleted.
        </EmptyState>
      </div>
    )
  }
  // The decks and directions chosen in the Review dialog have no cards together.
  if (reviewed === 0 && filtered) {
    return (
      <div className="rounded-flash border border-line bg-main">
        <EmptyState
          icon={<Check size={20} strokeWidth={1.8} />}
          title="Nothing to practise"
          action={
            <Button variant="outline" onClick={() => navigate('/flashcards')}>
              Back to flashcards
            </Button>
          }
        >
          No cards in the decks you chose practise these directions.
        </EmptyState>
      </div>
    )
  }
  // Otherwise only reached with no cards at all: anything else gets a practice round.
  if (reviewed === 0) {
    return (
      <div className="rounded-flash border border-line bg-main">
        <EmptyState
          icon={<Check size={20} strokeWidth={1.8} />}
          title={`No ${language.name} cards yet`}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={() => navigate('/flashcards')}>
                Back to flashcards
              </Button>
              {canEdit && (
                <Button variant="primary" onClick={() => openCardEditor()}>
                  Add card
                </Button>
              )}
            </div>
          }
        >
          {canEdit ? 'Add a word to start practising.' : 'Once an Admin adds cards, they are here to practise.'}
        </EmptyState>
      </div>
    )
  }
  const minutes = Math.max(1, Math.round(activeMs / MINUTE))
  return (
    <div className="flex animate-rise flex-col items-center gap-4 rounded-flash border border-line bg-main px-6 py-10 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-sage text-sage-ink">
        <Check size={26} strokeWidth={2} />
      </div>
      <div className="flex flex-col gap-1">
        <h2 ref={title} tabIndex={-1} className="text-[22px] font-semibold tracking-[-0.01em] outline-none">{DONE_TITLE[kind]}</h2>
        <p className="text-body text-muted tabular-nums">
          {reviewed} {reviewed === 1 ? 'review' : 'reviews'} in {minutes} min · {Math.round((correct / reviewed) * 100)}% correct
        </p>
        {kind === 'due' && !stillDue && <p className="text-body text-pretty text-muted">Nothing else is due today. Each card comes back just before you would forget it.</p>}
      </div>
      {missed.length > 0 && <WordsToRepeat cards={missed} />}
      <div className="flex flex-wrap justify-center gap-2 pt-2">
        {onUndo && (
          <Button variant="ghost" icon={<Undo2 size={15} strokeWidth={1.8} />} onClick={onUndo}>
            Undo last
          </Button>
        )}
        {kind === 'due' ? (
          <>
            {!stillDue && onPractise && (
              <Button variant="outline" onClick={onPractise}>
                Practise more
              </Button>
            )}
            {stillDue && onPractise ? (
              <Button variant="primary" onClick={onPractise}>
                Keep going · {count(stillDue, 'question')} left
              </Button>
            ) : (
              <NextPlanStep />
            )}
          </>
        ) : (
          <>
            {onPractise && (
              <Button variant="outline" onClick={() => navigate('/flashcards')}>
                Flashcards
              </Button>
            )}
            <Button variant="primary" onClick={onPractise ?? (() => navigate('/flashcards'))}>
              {!onPractise ? 'Back to flashcards' : kind === 'practice' ? 'Practise more' : 'Practise again'}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
