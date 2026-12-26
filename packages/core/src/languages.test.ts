import { describe, expect, it } from 'vitest'
import { crossLanguageMove, inDecksOf, inLanguage, languageOf, LEARNING_LANGUAGES, learningLanguage, materialLine, readLanguageCode, type LibraryMaterial } from './languages'
import { directionLabel } from './srs'
import type { Deck } from './types'

describe('the Learning languages', () => {
  it('are German and French, explained in English, and English, explained in Arabic', () => {
    expect(LEARNING_LANGUAGES).toMatchObject([
      { code: 'de', name: 'German', speech: 'de-DE', meaning: { code: 'en', name: 'English' } },
      { code: 'fr', name: 'French', speech: 'fr-FR', meaning: { code: 'en', name: 'English' } },
      { code: 'en', name: 'English', speech: 'en-US', meaning: { code: 'ar', name: 'Arabic' } },
    ])
  })

  it('offer the letters a keyboard may not have: French its accents and œ, English none', () => {
    expect(LEARNING_LANGUAGES.map((l) => l.letters.join(' '))).toEqual(['ä ö ü ß', 'é è ê ë à â ç î ï ô ù û œ', ''])
  })

  it('have a sentence to try their voice with', () => {
    expect(LEARNING_LANGUAGES.map((l) => l.sample)).toEqual(['Der Hund spielt im Garten.', 'Le chien joue dans le jardin.', 'The dog is playing in the garden.'])
  })

  it('name the two languages of a card in its practice directions', () => {
    const labels = (code: 'de' | 'fr' | 'en') => (['imageToDe', 'enToDe', 'deToEn', 'cloze'] as const).map((d) => directionLabel(d, learningLanguage(code)))
    expect(labels('de')).toEqual(['See a picture, say the word', 'English → German', 'German → English', 'Fill the gap'])
    expect(labels('fr')).toEqual(['See a picture, say the word', 'English → French', 'French → English', 'Fill the gap'])
    expect(labels('en')).toEqual(['See a picture, say the word', 'Arabic → English', 'English → Arabic', 'Fill the gap'])
  })
})

describe('the language of a record', () => {
  it('is German when it stores none, or when there is no record', () => {
    expect(languageOf({ language: 'fr' })).toBe('fr')
    expect(languageOf({})).toBe('de')
    expect(languageOf(undefined)).toBe('de')
  })

  it('picks the records of one language', () => {
    const decks = [{ id: 'old' }, { id: 'neu', language: 'de' as const }, { id: 'mots', language: 'fr' as const }]
    expect(inLanguage(decks, 'de').map((d) => d.id)).toEqual(['old', 'neu'])
    expect(inLanguage(decks, 'fr').map((d) => d.id)).toEqual(['mots'])
    expect(inLanguage(decks, 'en')).toEqual([])
  })

  it("of a card is its Deck's, and German once the Deck is gone", () => {
    const decks = [{ id: 'old' }, { id: 'mots', language: 'fr' as const }]
    const cards = [
      { id: 'Hund', deckId: 'old' },
      { id: 'chien', deckId: 'mots' },
      { id: 'Katze', deckId: 'deleted' },
    ]
    expect(inDecksOf(cards, decks, 'de').map((c) => c.id)).toEqual(['Hund', 'Katze'])
    expect(inDecksOf(cards, decks, 'fr').map((c) => c.id)).toEqual(['chien'])
  })
})

describe('moving a card', () => {
  it('stays inside one language', () => {
    const old: Pick<Deck, 'name' | 'language'> = { name: 'Tiere' }
    const german = { name: 'Food', language: 'de' as const }
    const french = { name: 'Food', language: 'fr' as const }
    expect(crossLanguageMove(old, german)).toBeUndefined()
    expect(crossLanguageMove(undefined, german)).toBeUndefined()
    expect(crossLanguageMove(old, french)).toBe('Cards move only between decks of the same language: "Food" is French, and the card is German.')
    expect(crossLanguageMove(french, german)).toBe('Cards move only between decks of the same language: "Food" is German, and the card is French.')
  })
})

describe('the current Learning language', () => {
  it('is the saved one, and German when there is none or this version does not know it', () => {
    expect(readLanguageCode('fr')).toBe('fr')
    expect(readLanguageCode(undefined)).toBe('de')
    expect(readLanguageCode('es')).toBe('de')
    expect(readLanguageCode({ code: 'fr' })).toBe('de')
  })
})

describe('what the Library has in a language', () => {
  const library: LibraryMaterial = {
    decks: [{ id: 'old' }, { id: 'mots', language: 'fr' }],
    cards: [{ deckId: 'old' }, { deckId: 'old' }, { deckId: 'mots' }],
    stories: [{}, { language: 'fr' }, { language: 'fr' }],
    questions: [{ language: 'de' }],
  }

  it('is its cards and stories, or that there is nothing yet', () => {
    expect(materialLine(library, 'de')).toBe('2 cards, 1 story')
    expect(materialLine(library, 'fr')).toBe('1 card, 2 stories')
    expect(materialLine(library, 'en')).toBe('No material yet')
  })

  it('is what else there is when it has no cards or stories', () => {
    expect(materialLine({ decks: [], cards: [], questions: [{ language: 'en' }], grammarTopics: [{ language: 'en' }] }, 'en')).toBe('1 question, 1 grammar topic')
  })
})
