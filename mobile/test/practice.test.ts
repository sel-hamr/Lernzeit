import { newReview, State } from '@lernzeit/core/srs'
import type { Card, Deck } from '@lernzeit/core/types'
import { markExample } from '../src/practice/example'
import { dueQueue, dueReview, roundFor } from '../src/practice/round'
import { flyDuration, leanFor, liftFor, MAX_TILT, ratingHaptic, TAP_FLY_SPEED, tiltFor } from '../src/practice/swipe'
import { pictureHeights } from '../src/practice/layout'
import { doneLine, progressLabel, practiceTime, roundSummary, sideCounts } from '../src/practice/summary'

const t = { x: 120, y: 110 }

describe('the swipe', () => {
  it('tilts with the drag, up to 12 degrees either way', () => {
    expect(tiltFor(0, 400)).toBe(0)
    expect(tiltFor(100, 400)).toBeCloseTo(6)
    expect(tiltFor(-100, 400)).toBeCloseTo(-6)
    expect(tiltFor(900, 400)).toBe(MAX_TILT)
    expect(tiltFor(-900, 400)).toBe(-MAX_TILT)
    expect(tiltFor(50, 0)).toBe(0)
  })

  it('leans toward one rating at a time, full at the threshold', () => {
    expect(leanFor(60, 0, t)).toEqual({ good: 0.5, again: 0, easy: 0 })
    expect(leanFor(-240, 10, t)).toEqual({ good: 0, again: 1, easy: 0 })
    expect(leanFor(20, -55, t)).toEqual({ good: 0, again: 0, easy: 0.5 })
    expect(leanFor(0, 80, t)).toEqual({ good: 0, again: 0, easy: 0 })
  })

  it('flies faster after a harder fling, within bounds', () => {
    expect(flyDuration(600, 0)).toBe(260)
    expect(flyDuration(600, 6000)).toBe(140)
    expect(flyDuration(600, 4000)).toBe(150)
    expect(flyDuration(-600, -4000)).toBe(150)
  })

  it('buzzes a warning for Again and a light tap for Good and Easy', () => {
    expect(ratingHaptic(1)).toBe('warning')
    expect(ratingHaptic(2)).toBe('select')
    expect(ratingHaptic(3)).toBe('tap')
    expect(ratingHaptic(4)).toBe('tap')
  })
})

describe('the round numbers', () => {
  it('counts Again on the left and Good or Easy on the right', () => {
    expect(sideCounts({})).toEqual({ again: 0, good: 0 })
    expect(sideCounts({ a: 1, b: 2, c: 3, d: 4, e: 1 })).toEqual({ again: 2, good: 2 })
  })

  it('shows the card being practised out of the round', () => {
    expect(progressLabel(0, 40)).toBe('0 done · 40 left')
    expect(progressLabel(11, 29)).toBe('11 done · 29 left')
    expect(progressLabel(40, 0)).toBe('40 done · 0 left')
    expect(doneLine(1, 1, 45_000)).toBe('1 review in 45 s · 100% correct')
    expect(doneLine(12, 10, 4 * 60_000)).toMatch(/^12 reviews in .+ · 83% correct$/)
  })

  it('says the time in seconds under a minute, then minutes', () => {
    expect(practiceTime(0)).toBe('0 s')
    expect(practiceTime(45_400)).toBe('45 s')
    expect(practiceTime(4 * 60_000 + 20_000)).toBe('4 min')
    expect(practiceTime(65 * 60_000)).toBe('1:05 h')
  })

  it('splits the ring by rating and leaves empty ratings out', () => {
    const s = roundSummary({ a: 1, b: 3, c: 3, d: 4 })
    expect(s.total).toBe(4)
    expect(s.segments.map((x) => [x.grade, x.count, x.start, x.size])).toEqual([
      [1, 1, 0, 0.25],
      [3, 2, 0.25, 0.5],
      [4, 1, 0.75, 0.25],
    ])
    expect(s.share).toBe(0.75)
  })

  it('picks a headline from how the round went', () => {
    expect(roundSummary({}).headline).toBe('Round done')
    expect(roundSummary({ a: 3, b: 4 }).headline).toBe('Perfect round')
    expect(roundSummary({ a: 3, b: 4, c: 3, d: 3, e: 2 }).headline).toBe('Great work')
    expect(roundSummary({ a: 3, b: 1 }).headline).toBe('Nice going')
    expect(roundSummary({ a: 1, b: 1, c: 3 }).headline).toBe('Good practice')
  })
})

describe('the example sentence', () => {
  const hits = (s: string, card: { german: string; plural?: string }) =>
    markExample(s, card)
      .filter((p) => p.hit)
      .map((p) => p.text)

  it('marks the noun and its forms, not its article', () => {
    expect(hits('Der Hund bellt. Die Hunde spielen.', { german: 'Hund', plural: 'die Hunde' })).toEqual(['Hund', 'Hunde'])
  })

  it('marks a verb in another person', () => {
    expect(hits('Er geht nach Hause.', { german: 'gehen' })).toEqual(['geht'])
    expect(hits('Ich spiele gern.', { german: 'spielen' })).toEqual(['spiele'])
  })

  it('keeps every character and leaves an unrelated sentence unmarked', () => {
    const s = 'Wir essen Äpfel, oder?'
    expect(markExample(s, { german: 'Apfel', plural: 'Äpfel' }).map((p) => p.text).join('')).toBe(s)
    expect(hits('Das ist gut.', { german: 'Katze' })).toEqual([])
  })
})

describe('the stack and the layout', () => {
  it('lifts the next card as the top one goes, in any direction', () => {
    expect(liftFor(0, 0, t)).toBe(0)
    expect(liftFor(60, 0, t)).toBe(0.5)
    expect(liftFor(0, -55, t)).toBe(0.5)
    expect(liftFor(0, 600, t)).toBe(1)
    expect(liftFor(0, 0, t, 0.4)).toBe(0.4)
  })

  it('flies a tapped rating off briskly', () => {
    expect(flyDuration(600, TAP_FLY_SPEED)).toBeLessThan(200)
  })

  it('fits the picture to small phones and to typing', () => {
    expect(pictureHeights(900, false)).toEqual({ large: 220, small: 170 })
    expect(pictureHeights(640, false)).toEqual({ large: 173, small: 134 })
    expect(pictureHeights(640, true).large).toBeLessThan(130)
    expect(pictureHeights(400, true)).toEqual({ large: 120, small: 96 })
  })
})

describe('the cards a review holds', () => {
  const now = Date.now()
  const deck = (id: string, order: number): Deck => ({ id, name: id, newPerDay: 15, reviewsPerDay: 150, directions: { imageToDe: false, enToDe: true, deToEn: false }, order, createdAt: 1 })
  const card = (id: string, deckId: string): Card => ({ id, deckId, type: 'word', german: id, english: id, tags: [], createdAt: 1, updatedAt: 1 })
  const cards = [...Array.from({ length: 12 }, (_, i) => card(`a${i}`, 'a')), ...Array.from({ length: 12 }, (_, i) => card(`b${i}`, 'b'))]
  const data = { cards, decks: [deck('a', 0), deck('b', 1)], reviews: cards.map((c) => newReview(c, 'enToDe', 1)), logs: [], today: '2026-11-19', now }

  it('brings one deck its new words, and all decks theirs in turn', () => {
    expect(dueQueue({ deckIds: ['b'], directions: [] }, data).map((r) => r.deckId)).toEqual(Array(10).fill('b'))
    expect(dueQueue({ deckIds: [], directions: [] }, data).map((r) => r.deckId)).toEqual(Array(5).fill(['a', 'b']).flat())
  })

  it('asks one new Direction of a word a day, and a deck you practise in every Direction', () => {
    const both = { ...data, reviews: cards.flatMap((c) => [newReview(c, 'enToDe', 1), newReview(c, 'deToEn', 1)]) }
    const { queue, counts } = dueReview({ deckIds: [], directions: [] }, both)
    expect(counts).toMatchObject({ newWords: 10, newCount: 10, total: 10 })
    expect(queue.every((r) => r.direction === 'deToEn')).toBe(true)
    expect(roundFor({ deckIds: ['a'], directions: [], scope: 'all' }, both).ids).toHaveLength(24)
    const short = roundFor({ deckIds: ['a'], directions: [], scope: 'all', size: 6 }, both).ids
    expect(short.filter((id) => id.endsWith(':enToDe'))).toHaveLength(3)
  })

  it('leaves out a review whose card was deleted on another device', () => {
    const gone = { ...newReview(card('gone', 'a'), 'enToDe', 1), state: State.Review }
    const left = { ...data, cards: [], reviews: [gone] }
    expect(dueQueue({ deckIds: [], directions: [] }, left)).toEqual([])
    expect(roundFor({ deckIds: [], directions: [], scope: 'due' }, left)).toEqual({ ids: [], kind: 'practice' })
  })
})
