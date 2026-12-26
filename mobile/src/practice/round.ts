/*
 * The rules of a practice round, as the web's ReviewPage has them (pure, so they are tested): which
 * reviews a round holds and how a rating moves the round on. Typed answers are checked in core's answer.ts.
 */
import { inPlan, type ReviewPlan } from '@lernzeit/core/practice'
import { buildPickedQueue, buildPracticeQueue, buildQueue, NEW_WORDS_PER_DAY, REVIEW_ROUND_SIZE, startedToday, usageToday, type QueueCounts } from '@lernzeit/core/queue'
import { directionsFor } from '@lernzeit/core/srs'
import type { Card, CardReview, Deck, PracticeDeckTime, PracticeKind, ReviewLog } from '@lernzeit/core/types'
import type { RoundRatings } from '@lernzeit/core/practice'
import { newId } from '../data/ids'

export interface Progress {
  roundId: string
  kind: PracticeKind
  main: string[]
  learning: { id: string; due: number }[]
  current: string | null
  reviewed: number
  correct: number
  activeMs: number
  startedAt: number
  lastAt: number
  decks: Record<string, PracticeDeckTime>
  ratings: RoundRatings
  /** The cards rated Again or Hard at any time in the round, for its summary. */
  missed: string[]
}

export function startRound(kind: PracticeKind, main: string[], now: number): Omit<Progress, 'current'> {
  return { roundId: newId(), kind, main, learning: [], reviewed: 0, correct: 0, activeMs: 0, startedAt: now, lastAt: now, decks: {}, ratings: {}, missed: [] }
}

/** Practising a deck or picked cards: a rating says when the card comes back in the round. */
export const practisesDeck = (kind: PracticeKind) => kind === 'all' || kind === 'picked'

export interface RoundData {
  cards: Card[]
  decks: Deck[]
  reviews: CardReview[]
  logs: ReviewLog[]
  today: string
  now: number
}

/** When each card was added; `undefined` for a card that is gone, so its reviews are left out. */
const createdAtOf = (cards: Card[]) => {
  const created = new Map(cards.map((c) => [c.id, c.createdAt]))
  return (id: string) => created.get(id)
}

/** Everything a Review has waiting for `plan`, with its counts: what is due, the day's new words, and the next Direction of words met before. */
export function dueReview(plan: Pick<ReviewPlan, 'deckIds' | 'directions'>, { cards, decks, reviews, logs, today, now }: RoundData): { queue: CardReview[]; counts: QueueCounts } {
  return buildQueue({ reviews, decks, usage: usageToday(logs, today, reviews), now, createdAt: createdAtOf(cards), newLimit: NEW_WORDS_PER_DAY, plan })
}

/** The questions of `dueReview`, in order. */
export function dueQueue(plan: Pick<ReviewPlan, 'deckIds' | 'directions'>, data: RoundData): CardReview[] {
  return dueReview(plan, data).queue
}

/** The review ids and the kind of a round for `plan` (or one card). */
export function roundFor(plan: ReviewPlan, data: RoundData, cardId?: string): { ids: string[]; kind: PracticeKind } {
  const { cards, decks, reviews, logs, today, now } = data
  const createdAt = createdAtOf(cards)
  const deckById = new Map(decks.map((d) => [d.id, d]))
  const practice = (every: boolean) =>
    buildPracticeQueue({ reviews: reviews.filter((r) => inPlan(r, plan)), decks, now, createdAt, ...(every ? { size: plan.size ?? Infinity } : { started: startedToday(usageToday(logs, today, reviews)) }) }).map((r) => r.id)
  if (cardId) {
    const card = cards.find((c) => c.id === cardId)
    const deck = card ? deckById.get(card.deckId) : undefined
    const dirs = card && deck ? directionsFor(card, deck) : []
    return { ids: reviews.filter((r) => r.cardId === cardId && dirs.includes(r.direction)).map((r) => r.id), kind: 'card' }
  }
  if (plan.scope === 'all') return { ids: practice(true), kind: 'all' }
  const due = dueQueue(plan, data).slice(0, REVIEW_ROUND_SIZE).map((r) => r.id)
  return due.length ? { ids: due, kind: 'due' } : { ids: practice(false), kind: 'practice' }
}

export { buildPickedQueue }

/** The review ids of picked cards (a practice day's words), in each direction their deck practises. */
export function pickedRound(cardIds: string[], data: Pick<RoundData, 'cards' | 'decks' | 'reviews'>): string[] {
  const cardById = new Map(data.cards.map((c) => [c.id, c]))
  const deckById = new Map(data.decks.map((d) => [d.id, d]))
  const directions = (id: string) => {
    const card = cardById.get(id)
    const deck = card ? deckById.get(card.deckId) : undefined
    return card && deck ? directionsFor(card, deck) : []
  }
  return buildPickedQueue({ reviews: data.reviews, cardIds, directions }).map((r) => r.id)
}

