import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readBackup, restoreWarning, type Backup } from './backup'
import { DEFAULT_SETTINGS } from './settings'
import type { Card, Deck, Question, Sentence, SentenceStudy, Story } from './types'

const sentence = (id: string): Sentence => ({
  id,
  german: 'Kannst du mir bitte das Salz geben?',
  translation: 'Can you pass me the salt, please?',
  grammar: [],
  words: [],
  createdAt: 1,
  updatedAt: 1,
})
const study = (id: string): SentenceStudy => ({ id, seenCount: 2, seenAt: 5, updatedAt: 5 })

const backup = (patch: Partial<Backup> = {}): Backup => ({
  app: 'lernzeit',
  version: 2,
  exportedAt: 1,
  learningLanguage: 'de',
  topics: [],
  sessions: [],
  decks: [],
  cards: [],
  reviews: [],
  reviewLogs: [],
  tasks: [],
  images: [],
  settings: DEFAULT_SETTINGS,
  ...patch,
})

/** A file as an app from before several Learning languages made it, with the settings of the time of the language packs. */
const version1 = () => JSON.parse(readFileSync(new URL('../../../src/test/backup-v1.json', import.meta.url), 'utf8')) as Record<string, unknown> & { decks: Deck[]; settings: object }

describe('reading a backup', () => {
  it('takes version 2 with its current Learning language and every record as it is', () => {
    const decks = [{ id: 'd1', name: 'Food' }, { id: 'd2', name: 'Food', language: 'fr' }] as Deck[]
    const file = backup({ learningLanguage: 'fr', decks })
    expect(readBackup(JSON.parse(JSON.stringify(file)))).toEqual(file)
  })

  it('takes everything in version 1 for German, and ignores its old learning setting', () => {
    const file = version1()
    expect(file.settings).toHaveProperty('learning', 'fr')
    const read = readBackup(structuredClone(file))
    expect(read).toMatchObject({ version: 2, learningLanguage: 'de' })
    expect(read.settings).not.toHaveProperty('learning')
    expect(read.cards).toEqual(file.cards)
    expect(read.decks).toEqual(file.decks)

    const tagged = readBackup({ ...file, decks: file.decks.map((d) => ({ ...d, language: 'fr' })) })
    expect(tagged.decks[0]).not.toHaveProperty('language')
  })

  it('refuses a file from a newer version, one that is no backup, and one that misses a table', () => {
    expect(() => readBackup({ ...backup(), version: 3 })).toThrow('newer version of Lernzeit')
    expect(() => readBackup({ version: 2 })).toThrow('not a Lernzeit backup file')
    expect(() => readBackup({ ...backup(), cards: undefined })).toThrow('missing "cards"')
  })

  it('refuses broken Sentences or study records, and reads a backup without them', () => {
    expect(readBackup(backup({ sentences: [sentence('s1')], sentenceStudy: [study('s1')] })).sentences).toEqual([sentence('s1')])
    expect(readBackup(backup()).sentences).toBeUndefined()
    expect(() => readBackup({ ...backup(), sentences: 'oops' })).toThrow('broken "sentences"')
    expect(() => readBackup({ ...backup(), sentenceStudy: {} })).toThrow('broken "sentenceStudy"')
  })

  it('refuses a Sentence or a study record with the same id twice', () => {
    expect(() => readBackup(backup({ sentences: [sentence('s1'), sentence('s1')] }))).toThrow('"sentences" with the same id twice (s1)')
    expect(() => readBackup(backup({ sentenceStudy: [study('s1'), study('s1')] }))).toThrow('"sentenceStudy" with the same id twice (s1)')
  })
})

describe('what a restore deletes', () => {
  const deck = (id: string, language?: Deck['language']) => ({ id, name: id, language }) as Deck
  const cards = (deckId: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${deckId}${i}`, deckId }) as Card)
  const german = { decks: [deck('de')], cards: cards('de', 3), stories: [] as Story[], questions: [] as Question[], grammarTopics: [], sentences: [] as Sentence[] }

  it('names the languages the backup does not have, with what goes', () => {
    const here = { ...german, decks: [deck('de'), deck('fr', 'fr'), deck('en', 'en')], cards: [...cards('de', 3), ...cards('fr', 145), ...cards('en', 145)] }
    expect(restoreWarning(here, backup(german))).toBe('This backup has no French or English. 145 French cards and 145 English cards will be deleted for everyone.')
  })

  it('counts stories, questions and grammar topics too, and a deck that is empty', () => {
    const here = { ...german, decks: [deck('de'), deck('en', 'en')], stories: [{ language: 'fr' }] as Story[], questions: [{ language: 'fr' }, { language: 'fr' }] as Question[] }
    expect(restoreWarning(here, backup(german))).toBe('This backup has no French or English. 1 French story, 2 French questions and 1 English deck will be deleted for everyone.')
  })

  it("names the User's own Sentences apart: nobody else has them", () => {
    const here = { ...german, sentences: [{ ...sentence('s1'), language: 'fr' as const }] }
    expect(restoreWarning(here, backup(german))).toBe('This backup has no French. 1 French sentence of yours will be deleted.')
  })

  it('does not say a language is missing whose material the backup has, only its Sentences not', () => {
    const here = { ...german, sentences: [sentence('s1')] }
    expect(restoreWarning(here, backup(german))).toBeUndefined()
  })

  it('says nothing when the backup has every language that is here', () => {
    expect(restoreWarning(german, backup({ decks: [deck('x'), deck('y', 'fr')] }))).toBeUndefined()
    expect(restoreWarning({ ...german, decks: [], cards: [] }, backup())).toBeUndefined()
  })
})
