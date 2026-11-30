import type { Card, CardReview, Deck, ReviewLog } from '@lernzeit/core/types'
import { newReview } from '@lernzeit/core/srs'
import { dayWords } from '../src/practice/days'
import { pickedRound } from '../src/practice/round'

const deck: Deck = { id: 'd', name: 'Verbs', newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: true }, order: 0, createdAt: 0 }
const card = (id: string): Card => ({ id, deckId: 'd', type: 'word', german: id, english: id, tags: [], createdAt: 0, updatedAt: 0 })
let n = 0
const log = (cardId: string, day: string, at: number): ReviewLog => ({ id: `l${n++}`, reviewId: `${cardId}:enToDe`, cardId, deckId: 'd', direction: 'enToDe', rating: 3, prevState: 2, reviewedAt: at, durationMs: 1000, day })

describe('practice days', () => {
  it('groups the words of each day, newest first, leaving out deleted cards and empty days', () => {
    const days = dayWords([log('a', '2026-11-29', 1), log('b', '2026-11-30', 2), log('gone', '2026-11-28', 3), log('a', '2026-11-30', 4)], [card('a'), card('b')])
    expect(days.map((d) => [d.day, d.words.map((c) => c.id)])).toEqual([
      ['2026-11-30', ['b', 'a']],
      ['2026-11-29', ['a']],
    ])
  })

  it('practises a day in every direction its deck asks', () => {
    const cards = [card('a'), card('b')]
    const reviews: CardReview[] = cards.flatMap((c) => (['enToDe', 'deToEn', 'imageToDe'] as const).map((d) => newReview(c, d, 0)))
    // Not the picture direction: the deck has it off. Core spaces out a card's two directions.
    expect(pickedRound(['b', 'a'], { cards, decks: [deck], reviews }).sort()).toEqual(['a:deToEn', 'a:enToDe', 'b:deToEn', 'b:enToDe'])
  })
})
