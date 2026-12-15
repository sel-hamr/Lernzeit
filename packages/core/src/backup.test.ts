import { describe, expect, it } from 'vitest'
import { assertBackup, assertUniqueIds, type Backup } from './backup'
import { DEFAULT_SETTINGS } from './settings'
import type { Sentence, SentenceStudy } from './types'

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
  version: 1,
  exportedAt: 1,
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

describe('a backup with Sentences', () => {
  it('is a version 1 backup, with or without them', () => {
    expect(() => assertBackup(backup({ sentences: [sentence('s1')], sentenceStudy: [study('s1')] }))).not.toThrow()
    expect(() => assertBackup(backup())).not.toThrow()
  })

  it('refuses broken Sentences or study records', () => {
    expect(() => assertBackup({ ...backup(), sentences: 'oops' })).toThrow('broken "sentences"')
    expect(() => assertBackup({ ...backup(), sentenceStudy: {} })).toThrow('broken "sentenceStudy"')
  })

  it('refuses a Sentence or a study record with the same id twice', () => {
    expect(() => assertUniqueIds(backup({ sentences: [sentence('s1'), sentence('s1')] }))).toThrow('"sentences" with the same id twice (s1)')
    expect(() => assertUniqueIds(backup({ sentenceStudy: [study('s1'), study('s1')] }))).toThrow('"sentenceStudy" with the same id twice (s1)')
  })
})
