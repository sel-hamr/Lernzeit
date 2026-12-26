import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { makeStarter } from './make-starter'

const backup = {
  app: 'lernzeit',
  topics: [{ id: 't1', name: 'German', goalMinutes: { mon: 60 } }],
  sessions: [{ id: 's1', topicId: 't1', note: 'private' }],
  tasks: [{ id: 'k1', title: 'private task' }],
  reviews: [{ id: 'r1', cardId: 'c1', fsrs: { reps: 9 } }],
  reviewLogs: [{ id: 'l1' }],
  settings: { voiceURI: 'Google Deutsch' },
  sentences: [{ id: 'sn1', german: 'Mein eigener Satz.', translation: 'My own sentence.', grammar: [], words: [], createdAt: 1, updatedAt: 1 }],
  sentenceStudy: [{ id: 'sn1', seenCount: 4, seenAt: 1, updatedAt: 1 }],
  decks: [
    { id: 'd2', name: 'Second', topicId: 't1', order: 5, directions: { enToDe: true }, newPerDay: 10, reviewsPerDay: 100, createdAt: 2 },
    { id: 'd1', name: 'First', topicId: 't1', order: 1, createdAt: 1 },
  ],
  cards: [
    { id: 'c2', deckId: 'd1', type: 'word', english: 'cat', german: 'Katze', gender: 'die', imageId: 'i1', tags: [], createdAt: 2, updatedAt: 9 },
    { id: 'c1', deckId: 'd2', type: 'word', english: 'dog', german: 'Hund', plural: '', createdAt: 1, updatedAt: 1 },
  ],
  stories: [
    { id: 'st1', title: 'Old', text: 'a', level: 'A1', topicId: 't1', readCount: 4, openedAt: 5, createdAt: 1 },
    { id: 'st2', title: 'New', text: 'b', level: 'A2', topicId: 't1', readCount: 0, createdAt: 2 },
  ],
  questions: [{ id: 'q1', set: 'Familie', question: 'Wer?', level: 'A1', myAnswer: 'private', createdAt: 1 }],
  grammarTopics: [{ id: 'g1', title: 'Artikel', level: 'A1', exercises: [], createdAt: 1, updatedAt: 1 }],
  images: [{ id: 'i1', width: 10, height: 10, fit: 'cover', dataUrl: 'data:image/png;base64,AAA' }],
}

describe('makeStarter', () => {
  const starter = makeStarter(backup)

  it('keeps decks in their order, under the German topic', () => {
    expect(starter.pack.decks).toEqual([
      { id: 'd1', name: 'First', topic: 'German' },
      { id: 'd2', name: 'Second', directions: { enToDe: true }, newPerDay: 10, reviewsPerDay: 100, topic: 'German' },
    ])
  })

  it('keeps cards with their pictures and drops empty fields', () => {
    expect(starter.pack.cards).toEqual([
      { id: 'c1', deckId: 'd2', type: 'word', english: 'dog', german: 'Hund' },
      { id: 'c2', deckId: 'd1', type: 'word', english: 'cat', german: 'Katze', gender: 'die', tags: [], image: 'data:image/png;base64,AAA' },
    ])
  })

  it('lists stories newest first without read counts', () => {
    expect(starter.stories).toEqual([
      { id: 'st2', title: 'New', text: 'b', level: 'A2', topic: 'German' },
      { id: 'st1', title: 'Old', text: 'a', level: 'A1', topic: 'German' },
    ])
  })

  it('drops your Sentences and how often you saw them', () => {
    expect(starter).not.toHaveProperty('sentences')
    expect(JSON.stringify(starter)).not.toContain('Mein eigener Satz')
  })

  it('drops your answers, history, tasks and settings', () => {
    expect(starter.questions).toEqual([{ id: 'q1', set: 'Familie', question: 'Wer?', level: 'A1' }])
    const text = JSON.stringify(starter)
    for (const secret of ['private', 'Google Deutsch', 'goalMinutes', 'fsrs', 'readCount', 'topicId']) expect(text).not.toContain(secret)
  })

  it('takes only what is German', () => {
    const french = { language: 'fr', createdAt: 3 }
    const mixed = makeStarter({
      ...backup,
      decks: [...backup.decks, { id: 'd3', name: 'Mots', order: 9, ...french }],
      cards: [...backup.cards, { id: 'c3', deckId: 'd3', type: 'word', english: 'house', german: 'maison', createdAt: 3 }],
      stories: [...backup.stories, { id: 'st3', title: 'Au parc', text: 'c', ...french }],
      questions: [...backup.questions, { id: 'q2', set: 'Moi', question: 'Qui ?', ...french }],
      grammarTopics: [...backup.grammarTopics, { id: 'g2', title: 'Articles', ...french }],
    })
    expect(mixed).toEqual(starter)
  })

  it('refuses a file that is not a backup', () => {
    expect(() => makeStarter({ ...backup, app: 'other' })).toThrow('not a Lernzeit backup')
  })
})

describe('the German starter file', () => {
  const text = readFileSync(fileURLToPath(new URL('../public/starter/german.json', import.meta.url)), 'utf8')

  it('holds what the docs say', () => {
    const { pack, stories, questions, grammarTopics } = JSON.parse(text)
    expect([pack.decks, pack.cards, stories, questions, grammarTopics].map((list) => list.length)).toEqual([69, 1163, 115, 50, 31])
  })

  it('holds nothing personal', () => {
    for (const field of ['sessions', 'reviewLogs', 'practiceRuns', 'tasks', 'responses', 'fsrs', 'readCount', 'openedAt', 'myAnswer', 'settings', 'goalMinutes']) {
      expect(text).not.toContain(`"${field}"`)
    }
  })
})
