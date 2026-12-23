import { languageOf, type LanguageCode } from '../languages'
import {
  MAX_CARDS_PER_CALL,
  MAX_DECK_DELETE_CARDS,
  type CreateDeckParams,
  type CreateDeckResult,
  type DeckSummary,
  type DeleteDeckParams,
  type DeleteDeckResult,
  type ListDecksResult,
  type ListParams,
} from '../protocol'
import type { Card, Deck, Topic } from '../types'
import { deleteUnusedImages, removeProgress } from './cards'
import { byId, findDeck, findTopic, inChoice, invalid, key, languageToRead, readIn, requiredLanguage, sortedDecks, type ActionContext } from './shared'

async function describeDeck(ctx: ActionContext, deck: Deck): Promise<DeckSummary> {
  const [topic, cards] = await Promise.all([
    deck.topicId ? ctx.store.get<Topic>('topics', deck.topicId) : undefined,
    ctx.store.count('cards', { deckId: deck.id }),
  ])
  return { id: deck.id, name: deck.name, language: languageOf(deck), topic: topic?.name, cards }
}

export async function listDecks({ language: asked }: ListParams, ctx: ActionContext): Promise<ListDecksResult> {
  const language = await languageToRead(ctx, asked)
  const [all, topics] = await Promise.all([sortedDecks(ctx), ctx.store.list<Topic>('topics')])
  const decks = all.filter(inChoice(language))
  const topicName = new Map(topics.map((t) => [t.id, t.name]))
  const counts = await Promise.all(decks.map((d) => ctx.store.count('cards', { deckId: d.id })))
  return {
    ...readIn(language, all),
    decks: decks.map((d, i) => ({ id: d.id, name: d.name, language: languageOf(d), topic: d.topicId ? topicName.get(d.topicId) : undefined, cards: counts[i] })),
  }
}

export async function createDeck({ language: asked, name, topic }: CreateDeckParams, ctx: ActionContext): Promise<CreateDeckResult> {
  const language: LanguageCode = requiredLanguage(asked)
  const trimmed = name.trim()
  if (!trimmed) throw invalid('A deck needs a name.')
  // A Deck is a Library item: it counts toward a Library Topic, never a Private topic.
  const linked = topic ? await findTopic(ctx, topic, { library: true }) : undefined
  const decks = await sortedDecks(ctx)
  // Names are unique inside one language: "Food" can be a German Deck and a French one.
  const existing = [...decks].sort(byId).find((d) => languageOf(d) === language && key(d.name) === key(trimmed))
  if (existing) return { deck: await describeDeck(ctx, existing), created: false }
  const deck: Deck = {
    id: ctx.newId(),
    name: trimmed,
    language,
    topicId: linked?.id,
    newPerDay: 15,
    reviewsPerDay: 150,
    directions: { imageToDe: true, enToDe: true, deToEn: false },
    order: (decks.at(-1)?.order ?? -1) + 1,
    createdAt: ctx.now,
  }
  ctx.store.put('decks', deck)
  return { deck: { id: deck.id, name: deck.name, language, topic: linked?.name, cards: 0 }, created: true }
}

/** Deletes a deck with its cards and their progress, the way the deck dialog does. */
export async function deleteDeck({ deck: deckRef, cardCount }: DeleteDeckParams, ctx: ActionContext): Promise<DeleteDeckResult> {
  if (!Number.isInteger(cardCount) || cardCount < 0) throw invalid('cardCount must be the number of cards in the deck, from list_decks.')
  const deck = await findDeck(ctx, deckRef)
  const cards = await ctx.store.list<Card>('cards', { deckId: deck.id })
  // One commit stores every tombstone at once, so a call deletes a deck of at most so many cards.
  if (cards.length > MAX_DECK_DELETE_CARDS) {
    throw invalid(
      `"${deck.name}" has ${cards.length} cards, more than delete_deck deletes at once (${MAX_DECK_DELETE_CARDS}). Nothing was deleted. Delete its cards first with delete_cards, up to ${MAX_CARDS_PER_CALL} per call, then delete the deck.`,
    )
  }
  if (cards.length !== cardCount) {
    throw invalid(`"${deck.name}" has ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}, not ${cardCount}. Nothing was deleted; tell the user the real number and ask again.`)
  }
  await removeProgress(ctx, cards.map((c) => c.id))
  for (const card of cards) ctx.store.remove('cards', card.id)
  ctx.store.remove('decks', deck.id)
  await deleteUnusedImages(ctx, cards.map((c) => c.imageId))
  return { deck: deck.name, deletedCards: cards.length }
}
