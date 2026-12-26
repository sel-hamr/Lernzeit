import type { CardReview, Deck, Direction, Grade, ReviewLog } from './types'
import { inPlan, type ReviewPlan } from './practice'
import { State } from './srs'

const DIRECTION_RANK: Record<Direction, number> = { imageToDe: 0, cloze: 0, enToDe: 1, deToEn: 2 }

/** The order a new word's Directions come in: recognising it (its meaning, then its picture) before producing it. */
const NEW_WORD_RANK: Record<Direction, number> = { deToEn: 0, cloze: 0, imageToDe: 1, enToDe: 2 }

/** Learning cards due within this window are shown early instead of ending the session. */
export const LEARN_AHEAD_MS = 20 * 60_000

export interface DeckUsage {
  /** Words met for the first time today: no Direction of theirs was asked on an earlier day. */
  newCards: Set<string>
  /** Cards with a Direction asked for the first time today: `newCards`, and words met earlier that got their next Direction. */
  startedCards: Set<string>
  /** Known cards reviewed today, each direction once however often it was rated. */
  reviewsDone: number
}

/** What `logs` say was done today. `reviews` tell a word met today from one met before that got its next Direction today. */
export function usageToday(logs: ReviewLog[], today: string, reviews: Iterable<CardReview>): Map<string, DeckUsage> {
  const usage = new Map<string, DeckUsage>()
  const startedReviews = new Set(logs.filter((l) => l.day === today && l.prevState === State.New).map((l) => l.reviewId))
  const metBefore = new Set<string>()
  for (const r of reviews) if (r.state !== State.New && !startedReviews.has(r.id)) metBefore.add(r.cardId)
  const reviewed = new Set<string>()
  for (const log of logs) {
    if (log.day !== today) continue
    let u = usage.get(log.deckId)
    if (!u) usage.set(log.deckId, (u = { newCards: new Set(), startedCards: new Set(), reviewsDone: 0 }))
    if (log.prevState === State.New) {
      u.startedCards.add(log.cardId)
      if (!metBefore.has(log.cardId)) u.newCards.add(log.cardId)
    } else if (log.prevState === State.Review && !reviewed.has(log.reviewId)) {
      reviewed.add(log.reviewId)
      u.reviewsDone++
    }
  }
  return usage
}

/**
 * New words the daily review brings in, across every deck of the Learning language. The per-deck limit
 * alone does not hold with many decks: 50 decks of 15 are 750 new words a day.
 */
export const NEW_WORDS_PER_DAY = 10

/**
 * Words met on an earlier day that get their next Direction today. A word has up to three Directions, so
 * twice the new words keeps up with them, and a big deck started in one Direction does not arrive all at once.
 */
export const NEXT_DIRECTIONS_PER_DAY = 2 * NEW_WORDS_PER_DAY

/** The cards the User has met: at least one Direction was rated. */
export function metCards(reviews: Iterable<CardReview>): Set<string> {
  const met = new Set<string>()
  for (const r of reviews) if (r.state !== State.New) met.add(r.cardId)
  return met
}

/** Whether this review shows its word for the very first time, in any Direction (`met` from `metCards`). */
export function isFirstMeeting(review: Pick<CardReview, 'cardId' | 'state'>, met: ReadonlySet<string>): boolean {
  return review.state === State.New && !met.has(review.cardId)
}

/** The most cards one review round holds, so a day with many due cards still comes in short rounds. */
export const REVIEW_ROUND_SIZE = 30

export interface QueueCounts {
  /** Words the User has never met. Each is one question: a word brings in one Direction a day. */
  newWords: number
  /** Questions never asked before: the new words, and the next Direction of words met earlier. */
  newCount: number
  reviewCount: number
  learningCount: number
  total: number
}

/**
 * When a card was added, so new cards come in that order. `undefined` for a card that is gone: a review can
 * outlive its card when another device deleted it, and such a review is left out or it would stay due forever.
 */
export type CreatedAt = (cardId: string) => number | undefined

/**
 * New cards from the decks in turn (in the order of `decks`), so one themed deck does not fill a day, each
 * deck's in the order they were added, or by id when added together. `started`: the words each deck has
 * brought in today, which have had their turn.
 */
function inDeckTurns(fresh: CardReview[], decks: Deck[], createdAt?: CreatedAt, started?: Map<string, DeckUsage>): CardReview[] {
  const order = (r: CardReview) => createdAt?.(r.cardId) ?? 0
  const byCard = (a: CardReview, b: CardReview) => (a.cardId === b.cardId ? 0 : a.cardId < b.cardId ? -1 : 1)
  const added = [...fresh].sort((a, b) => order(a) - order(b) || byCard(a, b) || NEW_WORD_RANK[a.direction] - NEW_WORD_RANK[b.direction])
  const deckRank = new Map(decks.map((d, i) => [d.id, i]))
  const taken = new Map<string, number>()
  const turn = new Map<string, number>()
  for (const { cardId, deckId } of added) {
    if (turn.has(cardId)) continue
    const n = (taken.get(deckId) ?? started?.get(deckId)?.newCards.size ?? 0) + 1
    taken.set(deckId, n)
    turn.set(cardId, n)
  }
  return added.sort((a, b) => turn.get(a.cardId)! - turn.get(b.cardId)! || deckRank.get(a.deckId)! - deckRank.get(b.deckId)!)
}

/** Each card's first review in the list. */
function oneEach(items: CardReview[]): CardReview[] {
  const seen = new Set<string>()
  return items.filter((r) => !seen.has(r.cardId) && seen.add(r.cardId))
}

/** The cards that got a Direction for the first time today, over every deck. */
export function startedToday(usage: Map<string, DeckUsage>): Set<string> {
  return new Set([...usage.values()].flatMap((u) => [...u.startedCards]))
}

/**
 * Builds today's queue. Learning cards are always included when due; review
 * and new cards are capped by each deck's daily limits. New cards come from
 * the decks in turn. A word brings in one Direction a day: a new word its first,
 * a word met earlier its next one, after everything that is due.
 */
export function buildQueue(opts: {
  reviews: CardReview[]
  decks: Deck[]
  usage: Map<string, DeckUsage>
  now: number
  createdAt?: CreatedAt
  /** The most new words today over all of `decks`, on top of each deck's own limit. */
  newLimit?: number
  /** Only the reviews of these decks and directions. New words started today still count over all of `decks`. */
  plan?: Pick<ReviewPlan, 'deckIds' | 'directions'>
}): { queue: CardReview[]; counts: QueueCounts } {
  const { reviews, decks, usage, now, createdAt, newLimit = Infinity, plan } = opts
  const deckById = new Map(decks.map((d) => [d.id, d]))
  const learning: CardReview[] = []
  const due: CardReview[] = []
  const newWords: CardReview[] = []
  const nextDirections: CardReview[] = []
  const met = metCards(reviews)
  const started = startedToday(usage)

  for (const r of reviews) {
    if (!deckById.has(r.deckId) || (createdAt && createdAt(r.cardId) === undefined) || (plan && !inPlan(r, plan))) continue
    if (r.state === State.New) {
      if (!met.has(r.cardId)) newWords.push(r)
      else if (!started.has(r.cardId)) nextDirections.push(r)
    } else if (r.state === State.Learning || r.state === State.Relearning) {
      if (r.due <= now + LEARN_AHEAD_MS) learning.push(r)
    } else if (r.due <= now) due.push(r)
  }

  due.sort((a, b) => a.due - b.due)
  learning.sort((a, b) => a.due - b.due)

  const pickedDue: CardReview[] = []
  const pickedNew: CardReview[] = []
  const left = new Map<string, { n: number; r: number }>()
  for (const deck of decks) {
    const u = usage.get(deck.id)
    left.set(deck.id, {
      n: Math.max(0, deck.newPerDay - (u?.newCards.size ?? 0)),
      r: Math.max(0, deck.reviewsPerDay - (u?.reviewsDone ?? 0)),
    })
  }
  for (const r of due) {
    const l = left.get(r.deckId)!
    if (l.r > 0) {
      l.r--
      pickedDue.push(r)
    }
  }
  let newLeft = newLimit - decks.reduce((sum, d) => sum + (usage.get(d.id)?.newCards.size ?? 0), 0)
  for (const r of oneEach(inDeckTurns(newWords, decks, createdAt, usage))) {
    const l = left.get(r.deckId)!
    if (l.n > 0 && newLeft > 0) {
      l.n--
      newLeft--
      pickedNew.push(r)
    }
  }
  const nextDone = decks.reduce((sum, d) => {
    const u = usage.get(d.id)
    return u ? sum + u.startedCards.size - u.newCards.size : sum
  }, 0)
  const pickedNext = oneEach(inDeckTurns(nextDirections, decks, createdAt)).slice(0, Math.max(0, NEXT_DIRECTIONS_PER_DAY - nextDone))

  const queue = [...interleave([...learning, ...pickedDue], pickedNew), ...pickedNext]
  return {
    queue,
    counts: {
      newWords: pickedNew.length,
      newCount: pickedNew.length + pickedNext.length,
      reviewCount: pickedDue.length,
      learningCount: learning.length,
      total: queue.length,
    },
  }
}

/** How many cards one practice round holds. */
export const PRACTICE_SIZE = 20

/** A card rated this recently is left for last in a practice round, so another round brings other words. */
export const PRACTICE_REST_MS = 60 * 60_000

/**
 * Cards to practise when nothing is due, so a session never starts empty.
 * Studied cards come first, soonest due first (so cards held back by the
 * daily review limit lead), then new cards beyond the daily new limit, from
 * the decks in turn, then cards rated within PRACTICE_REST_MS, longest ago first.
 * Grading them still updates the schedule, like reviewing ahead in Anki.
 * `started` (see `startedToday`) keeps the rule of one new Direction a day; without it, as when
 * practising a deck, a card brings in every Direction.
 */
export function buildPracticeQueue(opts: {
  reviews: CardReview[]
  decks: Deck[]
  now: number
  createdAt?: CreatedAt
  size?: number
  started?: ReadonlySet<string>
}): CardReview[] {
  const { reviews, decks, now, createdAt, size = PRACTICE_SIZE, started } = opts
  const deckIds = new Set(decks.map((d) => d.id))
  const studied: CardReview[] = []
  const fresh: CardReview[] = []
  const recent: CardReview[] = []
  for (const r of reviews) {
    if (!deckIds.has(r.deckId) || (createdAt && createdAt(r.cardId) === undefined)) continue
    if (r.state === State.New) fresh.push(r)
    else if ((r.fsrs.last_review ?? 0) > now - PRACTICE_REST_MS) recent.push(r)
    else studied.push(r)
  }
  studied.sort((a, b) => a.due - b.due)
  recent.sort((a, b) => (a.fsrs.last_review ?? 0) - (b.fsrs.last_review ?? 0))
  const inTurn = inDeckTurns(fresh, decks, createdAt)
  const wanted = started ? oneEach(inTurn.filter((r) => !started.has(r.cardId))) : inTurn
  // Cut before spreading, so a short round asks a few new words in every Direction and not many in one.
  const known = studied.slice(0, size)
  const round = [...spreadSiblings(known), ...spreadSiblings(wanted.slice(0, size - known.length)), ...spreadSiblings(recent)].slice(0, size)
  // Only Directions that should wait for tomorrow are left: better those than an empty round.
  return round.length ? round : spreadSiblings(inTurn).slice(0, size)
}

/**
 * The cards you picked in Flashcards, as one round: each card's practised
 * directions (`directions`), in the order you picked them, one direction of
 * every card before the second direction of any. Deleted cards are skipped.
 */
export function buildPickedQueue(opts: { reviews: CardReview[]; cardIds: string[]; directions: (cardId: string) => Direction[] }): CardReview[] {
  const { reviews, cardIds, directions } = opts
  const byCard = new Map<string, CardReview[]>()
  for (const r of reviews) {
    const list = byCard.get(r.cardId)
    if (list) list.push(r)
    else byCard.set(r.cardId, [r])
  }
  const picked: CardReview[] = []
  for (const id of new Set(cardIds)) {
    const dirs = directions(id)
    const own = (byCard.get(id) ?? []).filter((r) => dirs.includes(r.direction))
    picked.push(...own.sort((a, b) => DIRECTION_RANK[a.direction] - DIRECTION_RANK[b.direction]))
  }
  return spreadSiblings(picked)
}

/**
 * Whether rating this review now studies it ahead of schedule: a known card
 * that is not due yet. Such a rating is capped like a practice round's.
 */
export function studiesAhead(review: Pick<CardReview, 'state' | 'due'>, now: number): boolean {
  return review.state === State.Review && review.due > now
}

/** What is left of a review session, as review ids. */
export interface SessionQueue {
  main: string[]
  learning: { id: string; due: number }[]
}

/**
 * Picks the next review of a session: learning cards that are due, then the
 * queue in order, then learning cards early rather than ending the session.
 * The word just shown (`lastId`, any direction) is passed over while another
 * word is left, so the same word never comes twice in a row.
 */
export function pickNextReview<T extends SessionQueue>(
  session: T,
  now: number,
  cardOf: (reviewId: string) => string | undefined,
  lastId?: string | null,
): T & { current: string | null } {
  const learning = [...session.learning].sort((a, b) => a.due - b.due)
  const candidates = [
    ...learning.filter((l) => l.due <= now).map((l) => ({ id: l.id, fromMain: false })),
    ...session.main.map((id) => ({ id, fromMain: true })),
    ...learning.filter((l) => l.due > now).map((l) => ({ id: l.id, fromMain: false })),
  ]
  const lastCard = lastId ? cardOf(lastId) : undefined
  const next = candidates.find((c) => lastCard === undefined || cardOf(c.id) !== lastCard) ?? candidates[0]
  if (!next) return { ...session, learning, current: null }
  return next.fromMain
    ? { ...session, learning, main: session.main.filter((id) => id !== next.id), current: next.id }
    : { ...session, learning: learning.filter((l) => l.id !== next.id), current: next.id }
}

/**
 * How many cards later a rated card comes back when practising a deck:
 * Again soon, Hard later, Good later still. Only Easy finishes a card, so the
 * session ends when every card is rated Easy.
 */
export const PRACTICE_RETURN: Record<Grade, number | null> = { 1: 3, 2: 8, 3: 15, 4: null }

/** The rest of a deck practice after rating `id`: Again, Hard and Good put it back that many cards ahead, or last when fewer are left. */
export function requeueAfterRating(main: string[], id: string, grade: Grade): string[] {
  const gap = PRACTICE_RETURN[grade]
  if (gap === null) return main
  const rest = main.filter((m) => m !== id)
  return [...rest.slice(0, gap - 1), id, ...rest.slice(gap - 1)]
}

/**
 * When a rated card comes back in this round, as the rating buttons say it: so many cards on, later
 * (a card still being learned, back when FSRS has it due), or done (it leaves the round).
 */
export type RoundReturn = { cards: number } | 'later' | 'done'

/**
 * Practising a deck: where `requeueAfterRating` puts the card, counted in cards from now. `main` is
 * the rest of the round without the card being rated; with fewer left than the gap it comes last.
 */
export function deckReturn(main: string[], id: string, grade: Grade): RoundReturn {
  const gap = PRACTICE_RETURN[grade]
  if (gap === null) return 'done'
  return { cards: Math.min(gap, main.filter((m) => m !== id).length + 1) }
}

/** Any other round: a card still being learned and due within the learn-ahead window comes back later in it. */
export function comesBackSoon(next: { state: number; due: number }, now: number): boolean {
  return (next.state === State.Learning || next.state === State.Relearning) && next.due - now <= LEARN_AHEAD_MS
}

/** "in 3 cards", "next", "later" or "done", under a rating button. */
export function returnLabel(r: RoundReturn): string {
  if (r === 'later' || r === 'done') return r
  return r.cards <= 1 ? 'next' : `in ${r.cards} cards`
}

/** Keeps two directions of the same card from appearing back to back. */
export function spreadSiblings(items: CardReview[]): CardReview[] {
  const firsts: CardReview[] = []
  const rest: CardReview[] = []
  const seen = new Set<string>()
  for (const r of items) {
    if (seen.has(r.cardId)) rest.push(r)
    else {
      seen.add(r.cardId)
      firsts.push(r)
    }
  }
  return [...firsts, ...rest]
}

/** Mixes new cards in among reviews (one new after every few reviews). */
function interleave(reviews: CardReview[], fresh: CardReview[]): CardReview[] {
  if (!fresh.length) return reviews
  if (!reviews.length) return fresh
  const out: CardReview[] = []
  const step = Math.max(1, Math.floor(reviews.length / fresh.length))
  let f = 0
  reviews.forEach((r, i) => {
    out.push(r)
    if ((i + 1) % step === 0 && f < fresh.length) out.push(fresh[f++])
  })
  while (f < fresh.length) out.push(fresh[f++])
  return out
}

