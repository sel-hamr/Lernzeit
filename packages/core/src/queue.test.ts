import { describe, expect, it } from 'vitest'
import { buildPracticeQueue, buildQueue, isFirstMeeting, metCards, NEW_WORDS_PER_DAY, NEXT_DIRECTIONS_PER_DAY, startedToday, usageToday } from './queue'
import { answersFor, applyGrade, newReview, State } from './srs'
import { DAY, dateKey } from './time'
import type { CardReview, Deck, Direction, Grade, ReviewLog } from './types'

const morning = new Date(2026, 10, 14, 9).getTime()
const ALL: Direction[] = ['imageToDe', 'enToDe', 'deToEn']
const deck: Deck = { id: 'd', name: 'Words', newPerDay: 15, reviewsPerDay: 150, directions: { imageToDe: true, enToDe: true, deToEn: true }, order: 0, createdAt: 1 }

/** A User's cards and ratings, and what a day of review does to them. */
function learner(words: number, directions = ALL) {
  let reviews = Array.from({ length: words }, (_, i) => directions.map((d) => newReview({ id: `w${String(i).padStart(3, '0')}`, deckId: 'd' }, d, 1))).flat()
  const logs: ReviewLog[] = []
  const usage = (now: number) => usageToday(logs, dateKey(now), reviews)
  return {
    get reviews() {
      return reviews
    },
    usage,
    today: (now: number, plan?: { deckIds: string[]; directions: Direction[] }) => buildQueue({ reviews, decks: [deck], usage: usage(now), now, newLimit: NEW_WORDS_PER_DAY, plan }),
    rate(id: string, now: number, rating: Grade = 4) {
      const was = reviews.find((r) => r.id === id)!
      const fsrs = applyGrade(was.fsrs, rating, now)
      reviews = reviews.map((r) => (r === was ? { ...r, fsrs, due: fsrs.due, state: fsrs.state } : r))
      logs.push({ id: String(logs.length), reviewId: id, cardId: was.cardId, deckId: 'd', direction: was.direction, rating, prevState: was.state, reviewedAt: now, durationMs: 1, day: dateKey(now) })
    },
  }
}
const cardsOf = (queue: CardReview[]) => queue.map((r) => r.cardId)

describe('one new Direction of a word a day', () => {
  it('makes 10 new words 10 questions, the word to its meaning first, then the picture', () => {
    const { queue, counts } = learner(40).today(morning)
    expect(counts).toMatchObject({ newWords: 10, newCount: 10, total: 10 })
    expect(new Set(cardsOf(queue)).size).toBe(10)
    expect(queue.every((r) => r.direction === 'deToEn')).toBe(true)
    expect(learner(1, ['enToDe', 'imageToDe']).today(morning).queue.map((r) => r.direction)).toEqual(['imageToDe'])
    expect(learner(1, ['enToDe']).today(morning).queue.map((r) => r.direction)).toEqual(['enToDe'])
  })

  it('is done for the day after those 10, also when one Direction is asked for', () => {
    const me = learner(40)
    for (const r of me.today(morning).queue) me.rate(r.id, morning)
    expect(me.today(morning + 1000).queue).toEqual([])
    expect(me.today(morning + 1000, { deckIds: [], directions: ['imageToDe'] }).queue).toEqual([])
  })

  it('brings the next Direction the day after, beside 10 more new words, and the last a day later', () => {
    const me = learner(40)
    for (const r of me.today(morning).queue) me.rate(r.id, morning)
    const second = me.today(morning + DAY)
    expect(second.counts).toMatchObject({ newWords: 10, newCount: 20 })
    expect(second.queue.filter((r) => r.direction === 'imageToDe')).toHaveLength(10)
    for (const r of second.queue) me.rate(r.id, morning + DAY)
    // The next Directions do not use up the new words of that day, and nothing more comes that day.
    expect([...me.usage(morning + DAY).values()][0]!.newCards.size).toBe(10)
    expect(me.today(morning + DAY + 1000).counts).toMatchObject({ newWords: 0, newCount: 0 })
    const third = me.today(morning + 2 * DAY)
    expect(third.counts).toMatchObject({ newWords: 10, newCount: 30 })
    expect(third.queue.filter((r) => r.direction === 'enToDe')).toHaveLength(10)
  })

  it('asks what is due before any next Direction, and holds back a deck started in one Direction only', () => {
    const me = learner(100)
    for (const r of me.reviews.filter((r) => r.direction === 'deToEn')) me.rate(r.id, morning, 3)
    const now = morning + 5 * DAY
    const { queue, counts } = me.today(now)
    expect(counts).toMatchObject({ newWords: 0, newCount: NEXT_DIRECTIONS_PER_DAY })
    expect(queue.slice(0, 100).every((r) => r.state !== State.New)).toBe(true)
    // Half of them now, the other half still waits later that day.
    for (const r of queue.slice(100, 110)) me.rate(r.id, now)
    expect(me.today(now + 1000).counts.newCount).toBe(NEXT_DIRECTIONS_PER_DAY - 10)
  })
})

describe('a User who started cards when a word brought in every Direction at once', () => {
  it('loses nothing: cards being learned stay, and the Directions left come one a day from tomorrow', () => {
    const me = learner(30)
    // Yesterday: two words in every Direction, one of them forgotten in one Direction; one word stopped half-way.
    for (const d of ALL) me.rate(`w000:${d}`, morning - DAY, 3)
    for (const d of ALL) me.rate(`w001:${d}`, morning - DAY, d === 'enToDe' ? 1 : 3)
    me.rate('w002:imageToDe', morning - DAY)
    // This morning, before the update: one more word in two of its Directions.
    me.rate('w003:imageToDe', morning)
    me.rate('w003:enToDe', morning)
    const { queue, counts } = me.today(morning + 1000)
    const ids = queue.map((r) => r.id)
    for (const d of ALL) expect(ids).toEqual(expect.arrayContaining([`w000:${d}`, `w001:${d}`]))
    expect(counts.learningCount).toBe(6)
    expect(ids.filter((id) => id.startsWith('w002'))).toEqual(['w002:deToEn'])
    expect(ids.filter((id) => id.startsWith('w003'))).toEqual([])
    // w003 was met today, so nine new words are left.
    expect(counts.newWords).toBe(9)
    expect(me.today(morning + DAY).queue.map((r) => r.id)).toContain('w003:deToEn')
  })
})

describe('the first meeting with a word', () => {
  it('is its first question ever, not the first question of a later Direction', () => {
    const me = learner(1)
    const of = (d: Direction) => me.reviews.find((r) => r.direction === d)!
    expect(isFirstMeeting(of('deToEn'), metCards(me.reviews))).toBe(true)
    me.rate('w000:deToEn', morning, 1)
    expect(isFirstMeeting(of('deToEn'), metCards(me.reviews))).toBe(false)
    expect(isFirstMeeting(of('imageToDe'), metCards(me.reviews))).toBe(false)
  })

  it('has three answers, as any other card, saved as Again, Good and Easy', () => {
    expect(answersFor(true)).toEqual([{ grade: 1, label: 'New to me' }, { grade: 3, label: 'I knew it' }, { grade: 4, label: 'Too easy' }])
    expect(answersFor(false).map((a) => a.label)).toEqual(['Again', 'Good', 'Easy'])
  })
})

describe('practice', () => {
  it('of a deck asks a few new words in every Direction, in a short round too', () => {
    const me = learner(40)
    const round = buildPracticeQueue({ reviews: me.reviews, decks: [deck], now: morning, size: 6 })
    expect(new Set(cardsOf(round)).size).toBe(2)
    expect(new Set(round.map((r) => r.direction)).size).toBe(3)
    expect(buildPracticeQueue({ reviews: me.reviews, decks: [deck], now: morning, size: Infinity })).toHaveLength(120)
  })

  it('after the review keeps to one new Direction of a word a day, but is never empty', () => {
    const me = learner(12)
    for (const r of me.today(morning).queue) me.rate(r.id, morning)
    const started = startedToday(me.usage(morning))
    const more = buildPracticeQueue({ reviews: me.reviews, decks: [deck], now: morning + 1000, started })
    // The two words left, then the ten of today again.
    expect(more.filter((r) => r.state === State.New).map((r) => r.id)).toEqual(['w010:deToEn', 'w011:deToEn'])
    expect(more).toHaveLength(12)
    const pictures = me.reviews.filter((r) => r.direction === 'imageToDe' && started.has(r.cardId))
    expect(buildPracticeQueue({ reviews: pictures, decks: [deck], now: morning + 1000, started })).toHaveLength(10)
  })
})
