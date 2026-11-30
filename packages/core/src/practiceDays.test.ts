import { describe, expect, it } from 'vitest'
import type { ReviewLog } from './types'
import { formatPracticeDay, livingCards, matchesWord, monthOf, practiceDays, wordCount } from './practiceDays'

let n = 0
const log = (cardId: string, day: string, reviewedAt: number, direction: ReviewLog['direction'] = 'enToDe'): ReviewLog => ({
  id: `l${n++}`,
  reviewId: `${cardId}:${direction}`,
  cardId,
  deckId: 'd',
  direction,
  rating: 3,
  prevState: 2,
  reviewedAt,
  durationMs: 1000,
  day,
})

describe('practice days', () => {
  it('groups logs by day, newest first, each card once in first-practised order', () => {
    const days = practiceDays([
      log('b', '2026-11-29', 20),
      log('a', '2026-11-30', 30),
      log('c', '2026-11-30', 10),
      log('a', '2026-11-29', 10),
      log('c', '2026-11-30', 40, 'deToEn'),
    ])
    expect(days).toEqual([
      { day: '2026-11-30', cardIds: ['c', 'a'] },
      { day: '2026-11-29', cardIds: ['a', 'b'] },
    ])
  })

  it('is empty without logs', () => {
    expect(practiceDays([])).toEqual([])
  })

  it('leaves out deleted cards', () => {
    expect(livingCards({ cardIds: ['a', 'b', 'c'] }, (id) => id !== 'b')).toEqual(['a', 'c'])
  })
})

describe('labels', () => {
  it('names today and yesterday, then the weekday and date', () => {
    expect(formatPracticeDay('2026-11-30', '2026-11-30')).toBe('Today')
    expect(formatPracticeDay('2026-11-29', '2026-11-30')).toBe('Yesterday')
    expect(formatPracticeDay('2026-11-28', '2026-11-30')).toBe('Sat, 28 Nov')
  })

  it('counts words', () => {
    expect(wordCount(1)).toBe('1 word')
    expect(wordCount(1204)).toBe('1,204 words')
  })

  it('groups by month', () => {
    expect(monthOf('2026-11-30')).toBe('2026-11')
  })
})

describe('word filter', () => {
  it('finds a word by its German, article or meaning', () => {
    const haus = { german: 'Haus', english: 'house', gender: 'das' }
    expect(matchesWord(haus, 'hau')).toBe(true)
    expect(matchesWord(haus, 'das haus')).toBe(true)
    expect(matchesWord(haus, 'HOUSE')).toBe(true)
    expect(matchesWord(haus, 'tisch')).toBe(false)
    expect(matchesWord(haus, '  ')).toBe(true)
    expect(matchesWord({ german: 'Ich {{gehe}} nach Hause', english: 'I go home' }, 'gehe nach')).toBe(true)
  })
})
