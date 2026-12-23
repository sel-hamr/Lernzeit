import { beforeEach, describe, expect, it } from 'vitest'
import type { Card, CardReview, Deck } from '../types'
import { expectCode, makeStore, NOW } from './fixture.test-utils'
import { AI_TAG, runAction } from './index'

let store: ReturnType<typeof makeStore>

beforeEach(() => {
  store = makeStore()
})

const directions = async (cardId: string) => (await store.list<CardReview>('reviews', { cardId })).map((r) => r.direction).sort()
const findCard = async (german: string, deckId?: string) =>
  (await store.list<Card>('cards', deckId ? { deckId } : undefined)).find((c) => c.german === german)

describe('create_cards', () => {
  it('adds cards with the ai tag, FSRS reviews and the article moved into gender', async () => {
    const result = await runAction(store, 'create_cards', {
      deck: 'My Words',
      cards: [
        { meaning: 'spoon', text: 'der Löffel', plural: 'die Löffel', partOfSpeech: 'noun', emoji: '🥄' },
        { meaning: 'I {{cook}} pasta.', text: 'Ich {{koche}} Nudeln.', tags: ['kitchen'] },
      ],
    })
    expect(result).toEqual({ deck: 'My Words', added: 2, skipped: [] })

    const spoon = (await findCard('Löffel'))!
    expect(spoon).toMatchObject({ deckId: 'my-words', type: 'word', gender: 'der', plural: 'die Löffel', tags: [AI_TAG], createdAt: NOW, updatedAt: NOW })
    const cloze = (await findCard('Ich {{koche}} Nudeln.'))!
    expect(cloze).toMatchObject({ type: 'cloze', tags: ['kitchen', AI_TAG], createdAt: NOW + 1 })
    expect(cloze.gender).toBeUndefined()

    expect(await directions(spoon.id)).toEqual(['deToEn', 'enToDe', 'imageToDe'])
    expect(await directions(cloze.id)).toEqual(['cloze'])
    const [review] = await store.list<CardReview>('reviews', { cardId: cloze.id })
    expect(review).toMatchObject({ id: `${cloze.id}:cloze`, deckId: 'my-words', state: 0, due: NOW, fsrs: { reps: 0, state: 0, due: NOW } })
  })

  it('commits the cards and their reviews in one go', async () => {
    await runAction(store, 'create_cards', { deck: 'My Words', cards: [{ meaning: 'spoon', text: 'der Löffel', emoji: '🥄', partOfSpeech: 'noun' }] })
    const spoon = (await findCard('Löffel'))!
    expect(store.committed.map((c) => `${c.tbl}/${c.id}`)).toEqual([
      `cards/${spoon.id}`,
      `reviews/${spoon.id}:imageToDe`,
      `reviews/${spoon.id}:enToDe`,
      `reviews/${spoon.id}:deToEn`,
    ])
    expect(store.committed.every((c) => !c.deleted && c.updatedAt === NOW)).toBe(true)
  })

  it('skips words already in the deck and repeats within the call', async () => {
    const result = await runAction(store, 'create_cards', {
      deck: 'german-top-words',
      cards: [
        { meaning: 'dog', text: 'der Hund', partOfSpeech: 'noun' },
        { meaning: 'fork', text: 'Gabel', gender: 'die', partOfSpeech: 'noun' },
        { meaning: 'fork', text: 'gabel', partOfSpeech: 'noun' },
      ],
    })
    expect(result).toEqual({ deck: 'German Top Words', added: 1, skipped: ['Hund', 'gabel'] })
  })

  it('matches duplicates as today: trimmed, any case, the article split off words only', async () => {
    const result = await runAction(store, 'create_cards', {
      deck: 'My Words',
      cards: [
        { meaning: 'house', text: '  DAS haus ', partOfSpeech: 'noun' },
        { meaning: 'cat', text: 'katze', type: 'sentence' },
        { meaning: 'the cat', text: 'die Katze', type: 'sentence' },
        { meaning: 'run', text: 'Laufen', partOfSpeech: 'noun' },
      ],
    })
    // A sentence keeps its article, so "die Katze" is new text; "katze" is the word card's text.
    expect(result).toEqual({ deck: 'My Words', added: 1, skipped: ['haus', 'katze', 'Laufen'] })
    expect(await findCard('die Katze', 'my-words')).toMatchObject({ type: 'sentence' })
    expect(store.committed.filter((c) => c.tbl === 'cards')).toHaveLength(1)
  })

  it('rejects an unknown deck and lists the real ones', async () => {
    const error = await expectCode(runAction(store, 'create_cards', { deck: 'Food', cards: [{ meaning: 'a', text: 'b', partOfSpeech: 'noun' }] }), 'deck_not_found')
    expect(error.message).toContain('My Words, German Top Words')
  })

  it('rejects empty calls, blank cards and too many cards without saving anything', async () => {
    const before = await store.count('cards')
    await expectCode(runAction(store, 'create_cards', { deck: 'My Words', cards: [] }), 'invalid_input')
    await expectCode(runAction(store, 'create_cards', { deck: 'My Words', cards: [{ meaning: 'ok', text: 'gut', partOfSpeech: 'noun' }, { meaning: ' ', text: 'x', partOfSpeech: 'noun' }] }), 'invalid_input')
    const many = Array.from({ length: 101 }, (_, i) => ({ meaning: `w${i}`, text: `W${i}` }))
    await expectCode(runAction(store, 'create_cards', { deck: 'My Words', cards: many }), 'invalid_input')
    expect(await store.count('cards')).toBe(before)
  })

  it('writes nothing when one card of many is invalid, and says which', async () => {
    const cards = [
      { meaning: 'spoon', text: 'Löffel', partOfSpeech: 'noun' },
      { meaning: 'fork', text: 'Gabel', partOfSpeech: 'noun' },
      { meaning: 'knife', text: '  ', partOfSpeech: 'noun' },
      { meaning: 'plate', text: 'Teller', partOfSpeech: 'noun' },
    ]
    const error = await expectCode(runAction(store, 'create_cards', { deck: 'My Words', cards }), 'invalid_input')
    expect(error.message).toBe('Card 3: it needs both text (in the language being learned) and meaning. Nothing was saved.')
    expect(store.committed).toEqual([])
    expect(await findCard('Löffel')).toBeUndefined()
  })
})

describe('list_cards, move_cards and delete_cards', () => {
  beforeEach(async () => {
    await runAction(store, 'create_deck', { language: 'de', name: 'Food' })
    await runAction(store, 'create_cards', {
      deck: 'Food',
      cards: [
        { meaning: 'spoon', text: 'der Löffel', partOfSpeech: 'noun' },
        { meaning: 'fork', text: 'die Gabel', partOfSpeech: 'noun' },
        { meaning: 'I {{cook}} pasta.', text: 'Ich {{koche}} Nudeln.' },
        { meaning: 'Spoon?', text: 'Löffel?', type: 'sentence' },
      ],
    })
    await runAction(store, 'create_cards', { deck: 'My Words', cards: [{ meaning: 'spoon', text: 'Löffel', partOfSpeech: 'noun' }] })
  })

  const foodDeck = async () => (await store.list<Deck>('decks')).find((d) => d.name === 'Food')!
  const foodCards = async () => store.list<Card>('cards', { deckId: (await foodDeck()).id })

  it('reads a deck in order with every field and an id, and no progress', async () => {
    const { total, offset, cards } = await runAction(store, 'list_cards', { deck: 'food' })
    expect({ total, offset }).toEqual({ total: 4, offset: 0 })
    expect(cards.map((c) => c.text)).toEqual(['Löffel', 'Gabel', 'Ich {{koche}} Nudeln.', 'Löffel?'])
    const spoon = (await foodCards()).find((c) => c.german === 'Löffel')!
    expect(cards[0]).toEqual({ id: spoon.id, deck: 'Food', language: 'de', type: 'word', text: 'Löffel', meaning: 'spoon', gender: 'der', partOfSpeech: 'noun', tags: [AI_TAG], hasImage: false })
  })

  it('finds cards in every deck by German with its article, English or tag, and pages through them', async () => {
    const spoons = await runAction(store, 'list_cards', { search: 'Spoon', tag: 'ai' })
    expect(spoons.cards.map((c) => `${c.deck}: ${c.text}`)).toEqual(['My Words: Löffel', 'Food: Löffel', 'Food: Löffel?'])
    // The My Words spoon was added without an article.
    expect((await runAction(store, 'list_cards', { search: 'DER LÖF', tag: 'ai' })).cards.map((c) => `${c.deck}: ${c.text}`)).toEqual(['Food: Löffel'])
    expect((await runAction(store, 'list_cards', { search: 'cook', tag: 'AI' })).cards.map((c) => c.text)).toEqual(['Ich {{koche}} Nudeln.'])
    const page = await runAction(store, 'list_cards', { tag: 'ai', limit: 2, offset: 2 })
    expect(page.total).toBe(5)
    expect(page.cards.map((c) => c.text)).toEqual(['Gabel', 'Ich {{koche}} Nudeln.'])
    expect((await runAction(store, 'list_cards', { search: 'Messer', tag: 'ai' })).total).toBe(0)
  })

  it('rejects a bad limit, offset or deck', async () => {
    await expectCode(runAction(store, 'list_cards', { limit: 0 }), 'invalid_input')
    await expectCode(runAction(store, 'list_cards', { limit: 201 }), 'invalid_input')
    await expectCode(runAction(store, 'list_cards', { offset: -1 }), 'invalid_input')
    await expectCode(runAction(store, 'list_cards', { offset: 1.5 }), 'invalid_input')
    await expectCode(runAction(store, 'list_cards', { deck: 'Küche' }), 'deck_not_found')
  })

  it('moves cards by id or text with their progress, and skips text the target deck has', async () => {
    const fork = (await foodCards()).find((c) => c.german === 'Gabel')!
    const [review] = await store.list<CardReview>('reviews', { cardId: fork.id })
    store.put('reviews', { ...review, state: 2 })
    await store.commit()

    const result = await runAction(store, 'move_cards', { deck: 'Food', to: 'my words', cards: [fork.id, 'die Gabel', 'der Löffel', 'Messer'] })
    expect(result).toEqual({ from: 'Food', to: 'My Words', moved: ['Gabel'], skipped: ['Löffel'], notFound: ['Messer'] })
    expect((await store.get<Card>('cards', fork.id))?.deckId).toBe('my-words')
    expect(await store.get<CardReview>('reviews', review.id)).toMatchObject({ deckId: 'my-words', state: 2 })
    // My Words also practises German → English, so the card gets that review new.
    expect(await directions(fork.id)).toEqual(['deToEn', 'enToDe'])
    expect((await foodCards()).map((c) => c.german).sort()).toEqual(['Ich {{koche}} Nudeln.', 'Löffel', 'Löffel?'])
  })

  it('refuses to move cards to their own deck or an unknown one', async () => {
    await expectCode(runAction(store, 'move_cards', { deck: 'Food', to: 'food', cards: ['Gabel'] }), 'invalid_input')
    await expectCode(runAction(store, 'move_cards', { deck: 'Food', to: 'Küche', cards: ['Gabel'] }), 'deck_not_found')
    await expectCode(runAction(store, 'move_cards', { deck: 'Food', to: 'My Words', cards: [] }), 'invalid_input')
    expect(await foodCards()).toHaveLength(4)
  })

  it('refuses to move cards to a deck of another Learning language', async () => {
    const food = (await store.list<Deck>('decks')).find((d) => d.name === 'Food')!
    store.put('decks', { ...food, id: 'mots', name: 'Mots', language: 'fr' })
    await expect(runAction(store, 'move_cards', { deck: 'Food', to: 'Mots', cards: ['Gabel'] })).rejects.toThrow('Cards move only between decks of the same language: "Mots" is French, and the card is German.')
    await expectCode(runAction(store, 'move_cards', { deck: 'Food', to: 'Mots', cards: ['Gabel'] }), 'invalid_input')
    expect(await foodCards()).toHaveLength(4)
  })

  it('deletes a card by its id', async () => {
    const fork = (await foodCards()).find((c) => c.german === 'Gabel')!
    expect(await runAction(store, 'delete_cards', { deck: 'Food', cards: [fork.id] })).toEqual({ deck: 'Food', deleted: ['Gabel'], notFound: [] })
    // An id only counts in its own deck.
    const spoon = (await foodCards()).find((c) => c.german === 'Löffel')!
    expect(await runAction(store, 'delete_cards', { deck: 'My Words', cards: [spoon.id] })).toEqual({ deck: 'My Words', deleted: [], notFound: [spoon.id] })
  })

  it('deletes cards by German text in any case or with their article, and their reviews', async () => {
    const spoon = (await foodCards()).find((c) => c.german === 'Löffel')!
    const result = await runAction(store, 'delete_cards', { deck: 'food', cards: ['DER löffel', ' ich {{koche}} nudeln. '] })
    expect(result).toEqual({ deck: 'Food', deleted: ['Löffel', 'Ich {{koche}} Nudeln.'], notFound: [] })
    expect((await foodCards()).map((c) => c.german).sort()).toEqual(['Gabel', 'Löffel?'])
    expect(await store.count('reviews', { cardId: spoon.id })).toBe(0)
    // The same word in another deck stays.
    expect((await store.list<Card>('cards', { deckId: 'my-words' })).filter((c) => c.german === 'Löffel')).toHaveLength(1)
  })

  it('lists texts that match no card, and deletes a card once when named twice', async () => {
    const result = await runAction(store, 'delete_cards', { deck: 'Food', cards: ['Gabel', 'die Gabel', 'Messer', 'Löffel!'] })
    expect(result).toEqual({ deck: 'Food', deleted: ['Gabel'], notFound: ['Messer', 'Löffel!'] })
    expect(await runAction(store, 'delete_cards', { deck: 'Food', cards: ['Gabel'] })).toEqual({ deck: 'Food', deleted: [], notFound: ['Gabel'] })
  })

  it('rejects an unknown deck and bad input without deleting anything', async () => {
    const before = await store.count('cards')
    const error = await expectCode(runAction(store, 'delete_cards', { deck: 'Küche', cards: ['Löffel'] }), 'deck_not_found')
    expect(error.message).toContain('Food')
    await expectCode(runAction(store, 'delete_cards', { deck: 'Food', cards: [] }), 'invalid_input')
    await expectCode(runAction(store, 'delete_cards', { deck: 'Food', cards: ['Löffel', ' '] }), 'invalid_input')
    await expectCode(runAction(store, 'delete_cards', { deck: 'Food', cards: Array.from({ length: 101 }, (_, i) => `W${i}`) }), 'invalid_input')
    expect(await store.count('cards')).toBe(before)
  })

  it('deletes a card with its review logs and drill stats, and its image once no other card uses it', async () => {
    const [spoon, fork] = await foodCards()
    store.put('cards', { ...spoon, imageId: 'img' })
    store.put('cards', { ...fork, imageId: 'img' })
    store.put('images', { id: 'img', width: 1, height: 1, fit: 'cover', type: 'image/png' })
    store.put('reviewLogs', { id: 'log-1', reviewId: `${spoon.id}:enToDe`, cardId: spoon.id, deckId: spoon.deckId, direction: 'enToDe', rating: 3, prevState: 0, reviewedAt: 1, durationMs: 1, day: '2026-10-14' })
    store.put('drillStats', { id: `${spoon.id}:article`, cardId: spoon.id, drill: 'article', right: 1, wrong: 0, score: 0, lastAt: 1 })
    await store.commit()

    await runAction(store, 'delete_cards', { deck: 'Food', cards: [spoon.id] })
    expect(await store.get('reviewLogs', 'log-1')).toBeUndefined()
    expect(await store.get('drillStats', `${spoon.id}:article`)).toBeUndefined()
    expect(await store.get('images', 'img')).toBeDefined()

    await runAction(store, 'delete_cards', { deck: 'Food', cards: [fork.id] })
    expect(await store.get('images', 'img')).toBeUndefined()
    expect(store.committed.at(-1)).toEqual({ tbl: 'images', id: 'img', data: null, updatedAt: NOW, deleted: true })
  })

  it('deletes the images of the cards one call deletes, reading the docs once', async () => {
    const [spoon, fork] = await foodCards()
    store.put('cards', { ...spoon, imageId: 'img-a' })
    store.put('cards', { ...fork, imageId: 'img-b' })
    store.put('images', { id: 'img-a', width: 1, height: 1, fit: 'cover', type: 'image/png' })
    store.put('images', { id: 'img-b', width: 1, height: 1, fit: 'cover', type: 'image/png' })
    await store.commit()
    const tables: string[] = []
    const list = store.list
    store.list = (tbl, filter) => (tables.push(tbl), list(tbl, filter))

    await runAction(store, 'delete_cards', { deck: 'Food', cards: [spoon.id, fork.id] })
    expect(await store.get('images', 'img-a')).toBeUndefined()
    expect(await store.get('images', 'img-b')).toBeUndefined()
    expect(tables.filter((t) => t === 'docs')).toHaveLength(1)
  })

  it('deletes an image two cards shared when one call deletes both', async () => {
    const [spoon, fork] = await foodCards()
    store.put('cards', { ...spoon, imageId: 'img' })
    store.put('cards', { ...fork, imageId: 'img' })
    store.put('images', { id: 'img', width: 1, height: 1, fit: 'cover', type: 'image/png' })
    await store.commit()

    await runAction(store, 'delete_cards', { deck: 'Food', cards: [spoon.id, fork.id] })
    expect(await store.get('images', 'img')).toBeUndefined()
  })

  it('keeps an image a doc still shows when the card that had it is deleted', async () => {
    const [spoon] = await foodCards()
    store.put('cards', { ...spoon, imageId: 'img' })
    store.put('images', { id: 'img', width: 1, height: 1, fit: 'cover', type: 'image/png' })
    store.put('docs', { id: 'doc', folderId: 'root', title: 'Löffel', body: 'Ein ![Löffel](image:img).', tags: [], status: 'toRead', pinned: false, createdAt: 1, updatedAt: 1 })
    await store.commit()

    await runAction(store, 'delete_cards', { deck: 'Food', cards: [spoon.id] })
    expect(await store.get('cards', spoon.id)).toBeUndefined()
    expect(await store.get('images', 'img')).toBeDefined()
  })
})

describe('cards in French and English', () => {
  beforeEach(async () => {
    await runAction(store, 'create_deck', { language: 'fr', name: 'Animaux' })
    await runAction(store, 'create_deck', { language: 'en', name: 'Animals' })
  })

  const setCurrent = async (value: string) => {
    store.put('kv', { key: 'learningLanguage', value })
    await store.commit()
  }

  it('saves a French noun with its article and its gender, in the Deck’s language', async () => {
    const result = await runAction(store, 'create_cards', {
      deck: 'Animaux',
      cards: [
        { text: 'le chien', meaning: 'dog', partOfSpeech: 'noun' },
        { text: "l'école", meaning: 'school', partOfSpeech: 'noun', nounGender: 'f' },
        { text: 'beau', meaning: 'beautiful', partOfSpeech: 'adjective', feminine: 'belle' },
        { text: 'aller', meaning: 'to go', partOfSpeech: 'verb', conjugation: { future: 'irai, iras, ira, irons, irez, iront' } },
      ],
    })
    expect(result).toEqual({ deck: 'Animaux', added: 4, skipped: [] })
    expect(await findCard('le chien')).toMatchObject({ german: 'le chien', english: 'dog', nounGender: 'm', partOfSpeech: 'noun' })
    expect((await findCard('le chien'))?.gender).toBeUndefined()
    expect(await findCard("l'école")).toMatchObject({ nounGender: 'f' })
    expect(await findCard('beau')).toMatchObject({ feminine: 'belle' })
    expect(await findCard('aller')).toMatchObject({ conjugation: { future: 'irai, iras, ira, irons, irez, iront' } })
  })

  it('saves an English word without its article and its Arabic meanings with "; "', async () => {
    await runAction(store, 'create_cards', {
      deck: 'Animals',
      cards: [
        { text: 'the dog', meaning: 'كلب', partOfSpeech: 'noun', plural: 'dogs' },
        { text: 'to go', meaning: 'ذهب؛ مضى', partOfSpeech: 'verb', verbForms: 'go – went – gone' },
      ],
    })
    expect(await findCard('dog')).toMatchObject({ english: 'كلب' })
    expect(await findCard('go')).toMatchObject({ english: 'ذهب; مضى', verbForms: 'go – went – gone' })
  })

  it('refuses the whole call when one card does not fit, naming the card and the fix', async () => {
    const cards = [
      { text: 'le chat', meaning: 'cat', partOfSpeech: 'noun' },
      { text: 'la maison', meaning: 'house', partOfSpeech: 'noun' },
      { text: 'le chien', meaning: 'dog', partOfSpeech: 'noun', gender: 'der' },
    ]
    const error = await expectCode(runAction(store, 'create_cards', { deck: 'Animaux', cards }), 'invalid_input')
    expect(error.message).toBe('Card 3 (le chien): French nouns use nounGender (m or f), not gender. Nothing was saved.')
    expect(store.committed.filter((c) => c.tbl === 'cards')).toEqual([])
  })

  it.each([
    ['Animaux', { text: 'la pomme', meaning: 'apple', partOfSpeech: 'noun', nounGender: 'm' }, '“la pomme” is feminine: its nounGender is f.'],
    ['Animaux', { text: 'pomme', meaning: 'apple', partOfSpeech: 'noun', nounGender: 'f' }, 'Write the article in the word: la pomme, l’école.'],
    ['Animaux', { text: 'le chien', meaning: 'كلب', partOfSpeech: 'noun' }, 'French material has its meaning in English, with no Arabic letters.'],
    ['Animals', { text: 'dog', meaning: 'dog', partOfSpeech: 'noun' }, 'English material has its meaning in Arabic.'],
    ['Animals', { text: 'dog', meaning: 'كلب', partOfSpeech: 'noun', nounGender: 'm' }, 'English nouns have no gender'],
    ['Animals', { text: 'go', meaning: 'ذهب', partOfSpeech: 'verb', conjugation: { present: 'go, go, goes, go, go, go' } }, 'English verbs have verb forms only'],
    ['My Words', { text: 'Hund', meaning: 'كلب', partOfSpeech: 'noun', gender: 'der' }, 'German material has its meaning in English, with no Arabic letters.'],
    ['My Words', { text: 'gehen', meaning: 'to go', partOfSpeech: 'verb', conjugation: { future: 'werde gehen' } }, 'German verbs conjugate present, past and perfect, not future.'],
    ['My Words', { text: 'Hund', meaning: 'dog', partOfSpeech: 'noun', gender: 'le' }, 'German nouns take gender der, die or das.'],
  ])('refuses a card of %s that does not fit: %o', async (deck, card, message) => {
    const error = await expectCode(runAction(store, 'create_cards', { deck, cards: [card] }), 'invalid_input')
    expect(error.message).toContain(message)
  })

  it('needs partOfSpeech on a word card, but not on a sentence or cloze', async () => {
    const error = await expectCode(runAction(store, 'create_cards', { deck: 'Animaux', cards: [{ text: 'le chien', meaning: 'dog' }] }), 'invalid_input')
    expect(error.message).toMatch(/^Card 1 \(le chien\): a word card needs partOfSpeech/)
    const result = await runAction(store, 'create_cards', {
      deck: 'Animaux',
      cards: [
        { text: 'Le chien dort.', meaning: 'The dog sleeps.', type: 'sentence' },
        { text: 'Le chien {{dort}}.', meaning: 'The dog sleeps.' },
      ],
    })
    expect(result.added).toBe(2)
  })

  it('reads the current Learning language, another one, or all, and says how much the others hold', async () => {
    await runAction(store, 'create_cards', { deck: 'Animaux', cards: [{ text: 'le chien', meaning: 'dog', partOfSpeech: 'noun' }] })
    // Until the User picks a language, Claude reads German.
    const german = await runAction(store, 'list_cards', {})
    expect(german).toMatchObject({ language: 'de', otherLanguages: { fr: 1, en: 0 }, total: 5 })
    expect(german.cards.every((c) => c.language === 'de')).toBe(true)

    await setCurrent('fr')
    const french = await runAction(store, 'list_cards', {})
    expect(french).toMatchObject({ language: 'fr', otherLanguages: { de: 5, en: 0 }, total: 1 })
    expect(french.cards[0]).toMatchObject({ deck: 'Animaux', language: 'fr', text: 'le chien', nounGender: 'm' })
    expect(await runAction(store, 'list_cards', { language: 'en' })).toMatchObject({ language: 'en', total: 0 })
    const all = await runAction(store, 'list_cards', { language: 'all' })
    expect(all).toMatchObject({ language: 'all', total: 6 })
    expect(all.otherLanguages).toBeUndefined()
    await expectCode(runAction(store, 'list_cards', { language: 'es' as 'de' }), 'invalid_input')
  })

  it('refuses a Deck name used in several languages, listing each id and language, and takes an id', async () => {
    await runAction(store, 'create_deck', { language: 'fr', name: 'My Words' })
    const french = (await store.list<Deck>('decks')).find((d) => d.name === 'My Words' && d.language === 'fr')!
    const error = await expectCode(runAction(store, 'create_cards', { deck: 'my words', cards: [{ text: 'le chat', meaning: 'cat', partOfSpeech: 'noun' }] }), 'invalid_input')
    expect(error.message).toBe(`"my words" is a deck in more than one language: my-words (German), ${french.id} (French). Use its id.`)
    expect((await runAction(store, 'create_cards', { deck: french.id, cards: [{ text: 'le chat', meaning: 'cat', partOfSpeech: 'noun' }] })).added).toBe(1)
    // A list tool's language picks one.
    expect((await runAction(store, 'list_cards', { deck: 'My Words', language: 'fr' })).cards.map((c) => c.text)).toEqual(['le chat'])
  })

  it('moves cards to the Deck of that name in their own language, and never to another language', async () => {
    await runAction(store, 'create_deck', { language: 'fr', name: 'Food' })
    await runAction(store, 'create_deck', { language: 'fr', name: 'Nourriture' })
    const nourriture = (await store.list<Deck>('decks')).find((d) => d.name === 'Nourriture')!
    await runAction(store, 'create_cards', { deck: nourriture.id, cards: [{ text: 'le pain', meaning: 'bread', partOfSpeech: 'noun' }] })
    await runAction(store, 'create_deck', { language: 'de', name: 'Food' })
    // "Food" is German and French: the French one is meant.
    const moved = await runAction(store, 'move_cards', { deck: 'Nourriture', to: 'Food', cards: ['le pain'] })
    expect(moved).toMatchObject({ moved: ['le pain'] })
    await expectCode(runAction(store, 'move_cards', { deck: 'Animals', to: 'Animaux', cards: ['dog'] }), 'invalid_input')
  })
})
