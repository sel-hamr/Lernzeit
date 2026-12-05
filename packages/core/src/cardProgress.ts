/*
 * A User's card Progress for the shared Library. A card's review records (one per direction) are
 * Progress, so every User needs their own. The device that makes a card makes its maker's reviews;
 * every other User's devices make theirs after a pull, for cards pulled from the cloud and for
 * directions an Admin turns on later (GLOSSARY.md, docs/adr/0001).
 */
import { reviewChanges } from './cardPack'
import type { Card, CardReview, Deck } from './types'

/**
 * The review records to write so the User has one for every card and direction its Deck practises,
 * each on its card's Deck: a new review where there is none, and the User's own review moved to the
 * card's Deck when an Admin moved the card (its Progress kept). A card whose Deck is not here, or
 * came from the cloud without its directions, gets none.
 */
export function reviewsToWrite({ cards, decks, reviews, now }: { cards: Card[]; decks: Deck[]; reviews: CardReview[]; now: number }): CardReview[] {
  const deckById = new Map(decks.map((deck) => [deck.id, deck]))
  const byCard = new Map<string, CardReview[]>()
  for (const review of reviews) {
    const list = byCard.get(review.cardId)
    if (list) list.push(review)
    else byCard.set(review.cardId, [review])
  }
  return cards.flatMap((card) => {
    const deck = deckById.get(card.deckId)
    if (!deck?.directions) return []
    const { add, put } = reviewChanges(card, deck, byCard.get(card.id) ?? [], now)
    return [...add, ...put]
  })
}
