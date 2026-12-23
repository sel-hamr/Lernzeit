import { CARD_PROGRESS_TABLES, cardTextKey, packCardRows, reviewChanges, type CardPackCard } from '../cardPack'
import { unusedImages } from '../docs'
import { splitArticle } from '../german'
import { crossLanguageMove, languageOf, type LanguageCode } from '../languages'
import {
  BridgeError,
  MAX_CARDS_PER_CALL,
  MAX_CARDS_PER_LIST,
  type CardDetails,
  type CreateCardsParams,
  type CreateCardsResult,
  type DeleteCardsParams,
  type DeleteCardsResult,
  type ListCardsParams,
  type ListCardsResult,
  type MoveCardsParams,
  type MoveCardsResult,
  type NewCard,
} from '../protocol'
import type { Card, CardReview, CardType, Deck, Doc } from '../types'
import { cardProblems, meaningProblem, normalizeWord } from '../wordCards'
import { AI_TAG, byId, findDeck, inChoice, invalid, key, languageToRead, readIn, sortedDecks, type ActionContext } from './shared'

/**
 * Card `n` (from 1) of a create_cards call as it is stored in a Deck of `language`, or an
 * `invalid_input` that names it and the fix. The card rules are core's (wordCards.ts), the same the
 * editors and CSV import use. An AI app could send anything; the type only covers well-formed calls.
 */
function storedCard(card: NewCard, n: number, language: LanguageCode): Omit<CardPackCard, 'deckId'> {
  const text = typeof card?.text === 'string' ? card.text.trim() : ''
  const refuse = (problem: string): never => {
    throw invalid(`Card ${n}${text ? ` (${text})` : ''}: ${problem} Nothing was saved.`)
  }
  const meaning = typeof card?.meaning === 'string' ? card.meaning.trim() : ''
  if (!text || !meaning) refuse('it needs both text (in the language being learned) and meaning.')
  const type: CardType = card.type ?? (text.includes('{{') ? 'cloze' : 'word')
  if (type === 'word' && !card.partOfSpeech?.trim()) refuse('a word card needs partOfSpeech: noun, verb, adjective, or another kind of word such as adverb.')
  // A German noun's article moves into gender, as it always has, whatever its Kind.
  const split = type === 'word' && language === 'de' ? splitArticle(text) : undefined
  const fields = {
    type,
    german: split?.word ?? text,
    english: meaning,
    gender: card.gender ?? split?.gender,
    nounGender: card.nounGender,
    plural: card.plural,
    feminine: card.feminine,
    verbForms: card.verbForms,
    conjugation: card.conjugation,
    partOfSpeech: card.partOfSpeech?.trim(),
  }
  // Claude may send any gender; cardProblems refuses one the language does not have.
  const normal = normalizeWord(fields as Parameters<typeof normalizeWord>[0], language)
  const problem = cardProblems(normal, language)[0]?.message ?? meaningProblem(language, normal.english ?? meaning)
  if (problem) refuse(problem)
  return {
    type,
    german: normal.german,
    english: normal.english ?? meaning,
    gender: normal.gender,
    nounGender: normal.nounGender,
    plural: card.plural,
    feminine: card.feminine,
    verbForms: card.verbForms,
    conjugation: card.conjugation,
    partOfSpeech: normal.partOfSpeech,
    exampleDe: card.example,
    exampleEn: card.exampleMeaning,
    tags: card.tags,
    emoji: card.emoji,
    imageQuery: card.imageQuery,
  }
}

export async function createCards({ deck: deckRef, cards }: CreateCardsParams, ctx: ActionContext): Promise<CreateCardsResult> {
  if (!Array.isArray(cards) || !cards.length) throw invalid('Send at least one card.')
  if (cards.length > MAX_CARDS_PER_CALL) throw invalid(`Send at most ${MAX_CARDS_PER_CALL} cards per call.`)

  const deck = await findDeck(ctx, deckRef)
  // A card takes its Deck's language; one that does not fit it refuses the whole call.
  const stored = cards.map((card, i) => storedCard(card, i + 1, languageOf(deck)))
  const seen = new Set((await ctx.store.list<Card>('cards', { deckId: deck.id })).map((c) => cardTextKey(c.german)))
  const skipped: string[] = []
  let added = 0
  for (const card of stored) {
    if (seen.has(cardTextKey(card.german))) {
      skipped.push(card.german)
      continue
    }
    seen.add(cardTextKey(card.german))
    const pc = { ...card, deckId: deck.id, tags: [...new Set([...(card.tags ?? []), AI_TAG])] }
    const rows = packCardRows(pc, deck, { id: ctx.newId(), now: ctx.now, index: added++ })
    ctx.store.put('cards', rows.card)
    for (const review of rows.reviews) ctx.store.put('reviews', review)
  }
  return { deck: deck.name, added, skipped }
}

/** What the card shows: "der Hund" for a German noun, the text otherwise. */
const shownText = (card: Card) => (card.gender ? `${card.gender} ${card.german}` : card.german)

function describeCard(card: Card, deck: Deck): CardDetails {
  const { id, type, gender, nounGender, plural, feminine, verbForms, conjugation, partOfSpeech, tags, emoji, imageQuery } = card
  return {
    id,
    deck: deck.name,
    language: languageOf(deck),
    type,
    text: card.german,
    meaning: card.english,
    gender,
    nounGender,
    plural,
    feminine,
    verbForms,
    conjugation,
    partOfSpeech,
    example: card.exampleDe,
    exampleMeaning: card.exampleEn,
    tags,
    emoji,
    imageQuery,
    hasImage: !!card.imageId,
  }
}

/**
 * Cards of the language read, or of the one Deck named: then its language is the one read, and a
 * Deck name used in several languages is refused unless `language` picks one.
 */
export async function listCards({ deck: deckRef, language: asked, search, tag, limit = MAX_CARDS_PER_LIST, offset = 0 }: ListCardsParams, ctx: ActionContext): Promise<ListCardsResult> {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_CARDS_PER_LIST) throw invalid(`limit must be a whole number from 1 to ${MAX_CARDS_PER_LIST}.`)
  if (!Number.isInteger(offset) || offset < 0) throw invalid('offset must be a whole number, 0 or more.')

  const allDecks = await sortedDecks(ctx)
  const choice = await languageToRead(ctx, asked)
  const named = deckRef ? await findDeck(ctx, deckRef, asked !== undefined && choice !== 'all' ? choice : undefined) : undefined
  const language = named ? languageOf(named) : choice
  const decks = named ? [named] : allDecks.filter(inChoice(language))
  const place = new Map(decks.map((d, i) => [d.id, i]))
  const query = key(search ?? '')
  const wanted = key(tag ?? '')
  const all = await ctx.store.list<Card>('cards')
  const cards = all
    .filter((c) => place.has(c.deckId))
    .filter((c) => !wanted || c.tags.some((t) => key(t) === wanted))
    .filter((c) => !query || key(shownText(c)).includes(query) || key(c.english).includes(query))
    .sort((a, b) => place.get(a.deckId)! - place.get(b.deckId)! || a.createdAt - b.createdAt || byId(a, b))
  const deckOf = new Map(allDecks.map((d) => [d.id, d]))
  return {
    // A card takes its Deck's language, and German once the Deck is gone.
    ...readIn(language, all.map((c) => ({ language: languageOf(deckOf.get(c.deckId)) }))),
    total: cards.length,
    offset,
    cards: cards.slice(offset, offset + limit).map((c) => describeCard(c, deckOf.get(c.deckId)!)),
  }
}

function checkCardRefs(refs: string[]) {
  if (!refs.length) throw invalid('Send at least one card: its id from list_cards or its text.')
  if (refs.length > MAX_CARDS_PER_CALL) throw invalid(`Send at most ${MAX_CARDS_PER_CALL} cards per call.`)
  if (refs.some((ref) => !ref.trim())) throw invalid('Each card needs its id from list_cards or its text.')
}

/**
 * The cards a ref names: a card id, or the text in any case. When no
 * card has that text, "der Hund" also finds the word card "Hund".
 */
function cardsNamed(cards: Card[], ref: string): Card[] {
  const byRefId = cards.filter((c) => c.id === ref.trim())
  if (byRefId.length) return byRefId
  const exact = cards.filter((c) => key(c.german) === key(ref))
  if (exact.length) return exact
  const word = key(splitArticle(ref).word)
  return cards.filter((c) => c.type === 'word' && key(c.german) === word)
}

/** Looks up every ref in a deck's cards; a card named twice comes back once. */
function resolveCards(cards: Card[], refs: string[]): { found: Card[]; notFound: string[] } {
  const found = new Map<string, Card>()
  const notFound: string[] = []
  const sorted = [...cards].sort(byId)
  for (const ref of refs) {
    const matches = cardsNamed(sorted, ref)
    if (!matches.length) notFound.push(ref.trim())
    for (const card of matches) found.set(card.id, card)
  }
  return { found: [...found.values()], notFound }
}

/** Moves a card to another deck with its progress, as picking another deck in the editor does. */
async function moveCard(ctx: ActionContext, card: Card, deck: Deck) {
  if (card.deckId === deck.id) return
  const moved: Card = { ...card, deckId: deck.id, updatedAt: ctx.now }
  ctx.store.put('cards', moved)
  const { add, remove, put } = reviewChanges(moved, deck, await ctx.store.list<CardReview>('reviews', { cardId: card.id }), ctx.now)
  for (const review of add) ctx.store.put('reviews', review)
  for (const id of remove) ctx.store.remove('reviews', id)
  for (const review of put) ctx.store.put('reviews', review)
}

/**
 * Moves cards with their progress, between decks of the same Learning language only; a card whose
 * text the target deck already has stays put.
 * The cards' reviews are read together, so the store can fetch them in one go.
 */
export async function moveCards({ deck: fromRef, to: toRef, cards: refs }: MoveCardsParams, ctx: ActionContext): Promise<MoveCardsResult> {
  checkCardRefs(refs)
  const from = await findDeck(ctx, fromRef)
  // A name is looked up in the cards' own language first, so a namesake in another one does not get in the way.
  const to = await findDeck(ctx, toRef, languageOf(from)).catch((error: unknown) => {
    if (error instanceof BridgeError && error.code === 'deck_not_found') return findDeck(ctx, toRef)
    throw error
  })
  if (from.id === to.id) throw invalid(`The cards are in "${from.name}" already. Name another deck in to.`)
  const crossing = crossLanguageMove(from, to)
  if (crossing) throw invalid(crossing)
  const { found, notFound } = resolveCards(await ctx.store.list<Card>('cards', { deckId: from.id }), refs)
  const taken = new Set((await ctx.store.list<Card>('cards', { deckId: to.id })).map((c) => cardTextKey(c.german)))
  const moving: Card[] = []
  const skipped: string[] = []
  for (const card of found) {
    if (taken.has(cardTextKey(card.german))) {
      skipped.push(card.german)
      continue
    }
    taken.add(cardTextKey(card.german))
    moving.push(card)
  }
  await Promise.all(moving.map((card) => moveCard(ctx, card, to)))
  return { from: from.name, to: to.name, moved: moving.map((c) => c.german), skipped, notFound }
}

/**
 * Removes the cards' progress: their rows in every table of CARD_PROGRESS_TABLES (core cardPack.ts).
 * Only the rows' ids are read, all together, so the store can fetch them in one go and need not
 * parse a deck's worth of progress.
 */
export async function removeProgress(ctx: ActionContext, cardIds: string[]) {
  const reads = cardIds.flatMap((cardId) => CARD_PROGRESS_TABLES.map((tbl) => ({ tbl, cardId })))
  const ids = await Promise.all(reads.map(({ tbl, cardId }) => ctx.store.listIds(tbl, { cardId })))
  reads.forEach(({ tbl }, i) => {
    for (const id of ids[i]) ctx.store.remove(tbl, id)
  })
}

/**
 * Removes the images in `imageIds` that nothing uses any more: no card left, and no doc (see
 * `unusedImages`). Call it once the cards are removed. Reads the cards of each image together,
 * and the docs once, only when some image has no card left.
 */
export async function deleteUnusedImages(ctx: ActionContext, imageIds: (string | undefined)[]) {
  const candidates = [...new Set(imageIds.filter((id): id is string => !!id))]
  if (!candidates.length) return
  const cards = (await Promise.all(candidates.map((imageId) => ctx.store.list<Card>('cards', { imageId })))).flat()
  // Docs are only read when some image has no card using it any more.
  const docs = unusedImages(candidates, cards, []).length ? await ctx.store.list<Doc>('docs') : []
  for (const imageId of unusedImages(candidates, cards, docs)) ctx.store.remove('images', imageId)
}

/** Deletes cards with their progress and the images nothing else uses, the way the card editor does. */
export async function deleteCards({ deck: deckRef, cards: refs }: DeleteCardsParams, ctx: ActionContext): Promise<DeleteCardsResult> {
  checkCardRefs(refs)
  const deck = await findDeck(ctx, deckRef)
  const { found, notFound } = resolveCards(await ctx.store.list<Card>('cards', { deckId: deck.id }), refs)
  for (const card of found) ctx.store.remove('cards', card.id)
  await removeProgress(ctx, found.map((c) => c.id))
  await deleteUnusedImages(ctx, found.map((c) => c.imageId))
  return { deck: deck.name, deleted: found.map((c) => c.german), notFound }
}
