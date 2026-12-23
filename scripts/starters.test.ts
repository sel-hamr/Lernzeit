import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runAction } from '../packages/core/src/actions/index.ts'
import { tenseProblem } from '../packages/core/src/conjugation.ts'
import type { Library } from '../packages/core/src/fold.ts'
import type { LanguageCode } from '../packages/core/src/languages.ts'
import { createMemoryStore } from '../packages/core/src/library.ts'
import { MAX_CARDS_PER_CALL, type NewCard } from '../packages/core/src/protocol.ts'
import type { Card, Deck } from '../packages/core/src/types.ts'
import { meaningProblem, tensesOf } from '../packages/core/src/wordCards.ts'
import type { StarterFile } from './starter-sql.ts'

/*
 * The French and English Starters (docs/languages.md, "French and English starters"), made from the
 * old language packs and finished before they go in, since `npm run cloud:starter` never changes a
 * record that is already in the Library. Each card is held to the rules of Claude's create_cards.
 */

const read = (name: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../public/starter/${name}.json`, import.meta.url)), 'utf8')) as StarterFile

const STARTERS: { name: string; language: LanguageCode; topic: string; counts: number[] }[] = [
  // Decks, cards, stories, Questions, grammar topics.
  { name: 'french', language: 'fr', topic: 'French', counts: [2, 145, 5, 16, 7] },
  { name: 'english', language: 'en', topic: 'English', counts: [2, 145, 5, 16, 6] },
]

/** A card of the file as Claude would send it to create_cards. */
function asNewCard(card: StarterFile['pack']['cards'][number]): NewCard {
  return {
    type: card.type,
    text: card.german,
    meaning: card.english,
    nounGender: card.nounGender ?? undefined,
    plural: card.plural ?? undefined,
    feminine: card.feminine ?? undefined,
    verbForms: card.verbForms ?? undefined,
    conjugation: card.conjugation ?? undefined,
    partOfSpeech: card.partOfSpeech ?? undefined,
    example: card.exampleDe ?? undefined,
    exampleMeaning: card.exampleEn ?? undefined,
    emoji: card.emoji ?? undefined,
  }
}

const STORED_FIELDS = ['type', 'german', 'english', 'gender', 'nounGender', 'plural', 'feminine', 'verbForms', 'conjugation', 'partOfSpeech', 'exampleDe', 'exampleEn'] as const

for (const { name, language, topic, counts } of STARTERS) {
  describe(`the ${topic} Starter`, () => {
    const starter = read(name)
    const { pack, stories, questions, grammarTopics } = starter

    it('holds the old pack, with its ids', () => {
      expect([pack.decks, pack.cards, stories, questions, grammarTopics].map((list) => list.length)).toEqual(counts)
      const ids = [...pack.decks, ...pack.cards, ...stories, ...questions, ...grammarTopics].map((row) => row.id)
      expect(new Set(ids).size).toBe(ids.length)
      for (const id of ids) expect(id).toMatch(new RegExp(`^${language}-`))
    })

    it('names its language on every Deck, story, Question and grammar topic, and counts toward its Topic', () => {
      expect(starter).toMatchObject({ format: 'lernzeit-starter', topic, language })
      for (const row of [...pack.decks, ...stories, ...questions, ...grammarTopics]) expect(row.language, row.id).toBe(language)
      for (const row of [...pack.decks, ...stories]) expect(row.topic, row.id).toBe(topic)
      const decks = new Set(pack.decks.map((d) => d.id))
      for (const card of pack.cards) expect(decks.has(card.deckId), card.id).toBe(true)
    })

    it("passes Claude's create_cards unchanged", async () => {
      // create_cards skips a text its Deck has already, so a word that is two cards ("work" the noun
      // and the verb) goes in a second round, into empty Decks.
      const rounds: (typeof pack.cards)[] = []
      for (const card of pack.cards) {
        const round = rounds.find((r) => !r.some((c) => c.deckId === card.deckId && c.german === card.german))
        if (round) round.push(card)
        else rounds.push([card])
      }
      for (const round of rounds) {
        const store = createMemoryStore({ decks: pack.decks.map((d, order) => ({ ...d, order, directions: { imageToDe: true, enToDe: true, deToEn: true, ...d.directions } })) } as unknown as Library, {
          timeZone: 'Europe/Berlin',
          now: () => 1,
        })
        for (const deck of pack.decks) {
          const cards = round.filter((c) => c.deckId === deck.id)
          for (let i = 0; i < cards.length; i += MAX_CARDS_PER_CALL) {
            const result = await runAction(store, 'create_cards', { deck: deck.id, cards: cards.slice(i, i + MAX_CARDS_PER_CALL).map(asNewCard) })
            expect(result.skipped, deck.name).toEqual([])
          }
        }
        const saved = await store.list<Card>('cards')
        expect(saved).toHaveLength(round.length)
        for (const card of round) {
          const stored = saved.find((c) => c.deckId === card.deckId && c.german === card.german)!
          // What create_cards saves is what the file holds: nothing in it is tidied on the way in.
          for (const field of STORED_FIELDS) expect(stored[field] ?? undefined, `${card.id} ${field}`).toEqual(card[field as keyof typeof card] ?? undefined)
        }
        expect(new Set((await store.list<Deck>('decks')).map((d) => d.language))).toEqual(new Set([language]))
      }
      expect(rounds.length).toBeLessThanOrEqual(2)
    })

    it('has whole verbs: verb forms on every verb, and six forms in each tense of its language', () => {
      for (const card of pack.cards.filter((c) => c.partOfSpeech === 'verb')) {
        expect(card.verbForms, card.id).toMatch(/^\S.* – \S/)
        for (const tense of tensesOf(language)) {
          expect(card.conjugation?.[tense], `${card.id} ${tense}`).toBeTruthy()
          expect(tenseProblem(card.conjugation?.[tense]), `${card.id} ${tense}`).toBeUndefined()
        }
      }
    })

    it('has the meanings of stories, examples and Questions in its Meaning language', () => {
      type Meaning = [id: string | undefined, meaning: string | null | undefined]
      const meanings: Meaning[] = [
        ...pack.cards.map((c): Meaning => [c.id, c.exampleEn]),
        ...stories.map((s): Meaning => [s.id, s.translation]),
        ...questions.map((q): Meaning => [q.id, q.english]),
        ...grammarTopics.flatMap((t): Meaning[] => [[t.id, t.english], ...t.examples.map((e): Meaning => [t.id, e.en]), ...t.exercises.map((e): Meaning => [e.id, e.en])]),
      ]
      for (const [id, meaning] of meanings) if (meaning) expect(meaningProblem(language, meaning), id).toBeUndefined()
    })
  })
}

describe('the French Starter', () => {
  const { pack } = read('french')
  const card = (german: string) => pack.cards.find((c) => c.german === german)!

  it('has the gender of nouns, the feminine of adjectives and irregular plurals', () => {
    expect(pack.cards.filter((c) => c.nounGender)).toHaveLength(59)
    expect(card("l'école")).toMatchObject({ nounGender: 'f' })
    expect(card("l'enfant").nounGender).toBeUndefined()
    expect(card('beau')).toMatchObject({ feminine: 'belle' })
    expect(card('facile').feminine).toBeUndefined()
    expect(card('le travail')).toMatchObject({ plural: 'les travaux' })
  })

  it('gives both agreements where a participle agrees', () => {
    expect(card('aller')).toMatchObject({ verbForms: 'aller – va – est allé' })
    expect(card('aller').conjugation?.perfect).toMatch(/^suis allé\/suis allée, /)
  })
})

describe('the English Starter', () => {
  const { pack } = read('english')
  const card = (german: string) => pack.cards.find((c) => c.german === german)!

  it('keeps only the Arabic, with verbs in the past form and meanings separated by "; "', () => {
    expect(card('go')).toMatchObject({ english: 'ذهب', verbForms: 'go – went – gone' })
    expect(card('shop')).toMatchObject({ english: 'دكان; متجر' })
    for (const c of pack.cards.filter((c) => c.type === 'word')) expect(c.english, c.id).not.toContain('،')
  })

  it('has the Arabic of every word example, and irregular plurals', () => {
    const words = pack.cards.filter((c) => c.type === 'word')
    expect(words).toHaveLength(120)
    for (const c of words) expect(c.exampleEn, c.id).toBeTruthy()
    expect(card('child')).toMatchObject({ plural: 'children' })
  })
})
