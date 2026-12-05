import { describe, expect, it } from 'vitest'
import { reviewsToWrite } from './cardProgress'
import { applyGrade, newReview } from './srs'
import type { Card, CardReview, Deck } from './types'

const NOW = Date.UTC(2026, 11, 5)

function deck(id: string, directions: Partial<Deck['directions']> = {}): Deck {
  return { id, name: id, newPerDay: 10, reviewsPerDay: 100, order: 0, createdAt: 0, directions: { imageToDe: false, enToDe: true, deToEn: false, ...directions } }
}

function card(id: string, deckId: string, extra: Partial<Card> = {}): Card {
  return { id, deckId, type: 'word', english: id, german: id, tags: [], createdAt: 0, updatedAt: 0, ...extra }
}

const ids = (reviews: CardReview[]) => reviews.map((r) => r.id).sort()

describe('reviewsToWrite', () => {
  it('makes a new review for every card and direction its Deck practises when the User has none', () => {
    const decks = [deck('d1', { enToDe: true, deToEn: true }), deck('d2')]
    const cards = [card('c1', 'd1'), card('c2', 'd2'), card('c3', 'd2', { type: 'cloze', german: 'Ich {{bin}} hier.' })]

    const made = reviewsToWrite({ cards, decks, reviews: [], now: NOW })

    expect(ids(made)).toEqual(['c1:deToEn', 'c1:enToDe', 'c2:enToDe', 'c3:cloze'])
    expect(made.find((r) => r.id === 'c2:enToDe')).toEqual({ ...newReview(cards[1], 'enToDe', NOW) })
  })

  it('leaves the reviews the User has alone and makes only the missing ones, such as a direction turned on later', () => {
    const cards = [card('c1', 'd1'), card('c2', 'd1')]
    const practised: CardReview = { ...newReview(cards[0], 'enToDe', 0), fsrs: applyGrade(newReview(cards[0], 'enToDe', 0).fsrs, 3, 0) }
    const reviews = [practised, newReview(cards[1], 'enToDe', 0)]

    expect(reviewsToWrite({ cards, decks: [deck('d1')], reviews, now: NOW })).toEqual([])
    expect(ids(reviewsToWrite({ cards, decks: [deck('d1', { deToEn: true })], reviews, now: NOW }))).toEqual(['c1:deToEn', 'c2:deToEn'])
  })

  it('moves a review to its card’s Deck when an Admin moved the card, keeping its Progress', () => {
    const moved = card('c1', 'd2')
    const practised: CardReview = { ...newReview(card('c1', 'd1'), 'enToDe', 0), fsrs: applyGrade(newReview(moved, 'enToDe', 0).fsrs, 3, 0) }

    expect(reviewsToWrite({ cards: [moved], decks: [deck('d1'), deck('d2')], reviews: [practised], now: NOW })).toEqual([{ ...practised, deckId: 'd2' }])
  })

  it('makes nothing for a card whose Deck is not here', () => {
    expect(reviewsToWrite({ cards: [card('c1', 'gone')], decks: [], reviews: [], now: NOW })).toEqual([])
  })

  it('makes nothing for a card whose Deck came without its directions, rather than failing the sync', () => {
    const bare = { id: 'd1', name: 'Bare' } as Deck
    expect(reviewsToWrite({ cards: [card('c1', 'd1')], decks: [bare], reviews: [], now: NOW })).toEqual([])
  })
})
