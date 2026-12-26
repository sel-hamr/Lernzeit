import { createEmptyCard, fsrs, generatorParameters, Rating, State, StrategyMode, type Card as FsrsCard, type Grade as FsrsGrade } from 'ts-fsrs'
import type { Card, CardReview, Deck, Direction, Grade, StoredFsrs } from './types'
import { isNoun } from './german'
import type { LearningLanguage } from './languages'
import { DAY, dateKey, HOUR, MINUTE } from './time'

export { State }

/**
 * The longest wait FSRS may give a card, in days. Practising a whole deck again and again rates cards far
 * more often than FSRS expects and makes them look known for years; this still brings each one back.
 */
export const MAX_INTERVAL_DAYS = 180

/**
 * FSRS varies each wait a little, so cards learned together do not all come back together. The variation
 * comes from the card's last rating and not from the clock, so a rating saves the wait its button showed.
 */
const scheduler = fsrs(generatorParameters({ enable_fuzz: true, enable_short_term: true, maximum_interval: MAX_INTERVAL_DAYS })).useStrategy(StrategyMode.SEED, function () {
  // ts-fsrs has already moved the card's `last_review` to now; `last` is the card as it was given.
  const card = Reflect.get(this, 'last') as FsrsCard
  return `${(card.last_review ?? card.due).getTime()}_${card.reps}_${card.difficulty * card.stability}`
})

export function toFsrs(s: StoredFsrs): FsrsCard {
  return {
    ...s,
    due: new Date(s.due),
    last_review: s.last_review !== undefined ? new Date(s.last_review) : undefined,
  }
}

export function fromFsrs(c: FsrsCard): StoredFsrs {
  return {
    due: c.due.getTime(),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsed_days,
    scheduled_days: c.scheduled_days,
    learning_steps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    last_review: c.last_review ? c.last_review.getTime() : undefined,
  }
}

export function newFsrs(now: number = Date.now()): StoredFsrs {
  return fromFsrs(createEmptyCard(new Date(now)))
}

/** Every rating a review can have. Hard is no longer offered, but reviews rated before still hold it. */
export const GRADES: Grade[] = [1, 2, 3, 4]

/** The ratings a card offers, in the order of their number keys: 1, 2 and 3. */
export const OFFERED_GRADES = [1, 3, 4] as const satisfies readonly Grade[]
export type OfferedGrade = (typeof OFFERED_GRADES)[number]

export const GRADE_LABEL: Record<Grade, string> = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' }

/**
 * The answers to a word met for the first time: the same three ratings (Again, Good and Easy), in words
 * that fit a word never asked before.
 */
export const FIRST_ANSWERS: { grade: OfferedGrade; label: string }[] = [
  { grade: 1, label: 'New to me' },
  { grade: 3, label: 'I knew it' },
  { grade: 4, label: 'Too easy' },
]

/** The answers a card offers, in the order of their number keys. */
export function answersFor(firstMeeting: boolean): { grade: OfferedGrade; label: string }[] {
  return firstMeeting ? FIRST_ANSWERS : OFFERED_GRADES.map((grade) => ({ grade, label: GRADE_LABEL[grade] }))
}

const RATING: Record<Grade, FsrsGrade> = {
  1: Rating.Again,
  2: Rating.Hard,
  3: Rating.Good,
  4: Rating.Easy,
}

/**
 * Longest wait after a rating in a practice round (cards studied ahead of
 * schedule). Practising ahead brings a card back soon instead of pushing it
 * weeks out; its next due review is scheduled by FSRS as usual.
 */
export const PRACTICE_MAX_INTERVAL: Record<Grade, number> = { 1: 10 * MINUTE, 2: HOUR, 3: DAY, 4: 2 * DAY }

/** The card due after `wait` at the latest. Never makes it later than it is. */
function dueWithin(next: StoredFsrs, wait: number, now: number): StoredFsrs {
  const due = Math.min(next.due, now + wait)
  return { ...next, due, scheduled_days: Math.floor((due - now) / DAY) }
}

/**
 * When a card is rated, for FSRS: it refuses a time before the card's last rating, which a device whose
 * clock runs ahead can have saved.
 */
function ratingTime(state: StoredFsrs, now: number): Date {
  return new Date(Math.max(now, state.last_review ?? 0))
}

/** What FSRS gives for a rating, within the maximum (FSRS itself goes a day or two over it) and a practice round's cap. */
function scheduled(card: FsrsCard, grade: Grade, now: number, practice: boolean): StoredFsrs {
  const next = dueWithin(fromFsrs(card), MAX_INTERVAL_DAYS * DAY, now)
  return practice ? dueWithin(next, PRACTICE_MAX_INTERVAL[grade], now) : next
}

/**
 * Whether a card has had its rating for today: it is known, not due, and was rated earlier the same day.
 * Rating it again then teaches FSRS nothing (`ratedAgain`), or going through a deck several times in one day
 * would make FSRS think it is known for years. Again still counts: a word forgotten since must come back soon.
 */
function ratedToday(state: StoredFsrs, now: number): boolean {
  return state.state === State.Review && state.due > now && state.last_review !== undefined && dateKey(state.last_review) === dateKey(now)
}

/**
 * A second rating on the same day, other than Again: how well the card is known stays as it is, and a better
 * rating only moves the next review out, or a card rated Hard and then Easy would be due again within the hour.
 * It moves as far as practising ahead allows, and never past the wait FSRS gives the card: with the default
 * retention of 90% that is its stability in days.
 */
function ratedAgain(state: StoredFsrs, grade: Grade, now: number): StoredFsrs {
  const interval = Math.min(Math.max(1, Math.round(state.stability)), MAX_INTERVAL_DAYS) * DAY
  const due = Math.min(now + PRACTICE_MAX_INTERVAL[grade], state.last_review! + interval)
  return due > state.due ? { ...state, due, scheduled_days: Math.floor((due - now) / DAY) } : state
}

/** What each button would do, without saving anything. */
export function previewGrades(state: StoredFsrs, now: number, practice = false): Record<Grade, StoredFsrs> {
  const preview = scheduler.repeat(toFsrs(state), ratingTime(state, now))
  const settled = ratedToday(state, now)
  const card = (g: Grade) => (settled && g !== 1 ? ratedAgain(state, g, now) : scheduled(preview[RATING[g]].card, g, now, practice))
  return { 1: card(1), 2: card(2), 3: card(3), 4: card(4) }
}

/** How far away a card's next review is, as a rating button says it: "10 min", "3 h", "5 days", "2 months". */
export function intervalLabel(due: number, now: number): string {
  const ms = Math.max(MINUTE, due - now)
  const unit = (n: number, one: string, many = one) => `${n} ${n === 1 ? one : many}`
  if (ms < HOUR) return unit(Math.round(ms / MINUTE), 'min')
  if (ms < DAY) return unit(Math.round(ms / HOUR), 'h')
  const days = Math.round(ms / DAY)
  return days < 60 ? unit(days, 'day', 'days') : unit(Math.round(days / 30), 'month', 'months')
}

export function applyGrade(state: StoredFsrs, grade: Grade, now: number, practice = false): StoredFsrs {
  if (grade !== 1 && ratedToday(state, now)) return ratedAgain(state, grade, now)
  return scheduled(scheduler.next(toFsrs(state), ratingTime(state, now), RATING[grade]).card, grade, now, practice)
}

/** A known card forgotten this often does not stick by repeating it alone. */
const SLIPPING_LAPSES = 8

/** Whether a card keeps being forgotten, so its answer shows the example sentence and says so. */
export function keepsSlipping(review: Pick<CardReview, 'fsrs'>): boolean {
  return review.fsrs.lapses >= SLIPPING_LAPSES
}

/**
 * Whether the card's picture alone can ask for the word: any uploaded image,
 * or an emoji on a noun (an emoji for a verb or adjective is too ambiguous).
 */
export function canPractiseFromPicture(card: Pick<Card, 'type' | 'imageId' | 'emoji' | 'gender' | 'partOfSpeech'>): boolean {
  if (card.type !== 'word') return false
  return !!card.imageId || (!!card.emoji && isNoun(card))
}

/** Directions a card should practise, given its deck settings. */
export function directionsFor(card: Pick<Card, 'type' | 'imageId' | 'emoji' | 'gender' | 'partOfSpeech'>, deck: Pick<Deck, 'directions'>): Direction[] {
  if (card.type === 'cloze') return ['cloze']
  const dirs: Direction[] = []
  const { imageToDe, enToDe, deToEn } = deck.directions
  const picture = canPractiseFromPicture(card)
  // A sentence front always shows its English text with the picture.
  if (imageToDe && picture) dirs.push('imageToDe')
  if (enToDe || card.type === 'sentence') dirs.push('enToDe')
  if (deToEn) dirs.push('deToEn')
  // Never leave a card with nothing to practise.
  if (!dirs.length) dirs.push(picture ? 'imageToDe' : 'enToDe')
  return dirs
}

/**
 * "English → German", or "Arabic → English" for someone learning English; the picture and the gap say what to do. The ids say German and
 * English from before there were several; they stand for the Learning language and its Meaning language.
 */
export function directionLabel(direction: Direction, { name, meaning }: Pick<LearningLanguage, 'name' | 'meaning'>): string {
  return {
    imageToDe: 'See a picture, say the word',
    enToDe: `${meaning.name} → ${name}`,
    deToEn: `${name} → ${meaning.name}`,
    cloze: 'Fill the gap',
  }[direction]
}

export function reviewId(cardId: string, direction: Direction): string {
  return `${cardId}:${direction}`
}

export function newReview(card: Pick<Card, 'id' | 'deckId'>, direction: Direction, now: number): CardReview {
  const state = newFsrs(now)
  return {
    id: reviewId(card.id, direction),
    cardId: card.id,
    deckId: card.deckId,
    direction,
    fsrs: state,
    due: state.due,
    state: state.state,
  }
}

