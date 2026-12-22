// @vitest-environment jsdom
/*
 * Grammar drills on French cards (docs/languages.md, "Drills on your own cards"): the topic editor
 * offers only the drills of the topic's language, and the gender drill asks le or la of the nouns
 * that have a nounGender, shown without their article.
 */
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import type { Card, Deck, GrammarTopic } from '@lernzeit/core/types'
import { renderPage, type Screen } from '@/test/screen'
import PracticePage from './PracticePage'
import { TopicEditorDialog } from './TopicEditor'

const genre: GrammarTopic = { id: 'genre', language: 'fr', title: 'Le genre', group: 'Nouns', rule: 'Le or la.', examples: [], exercises: [], drill: { kind: 'gender' }, createdAt: 1, updatedAt: 1 }
const deck: Deck = { id: 'mots', name: 'Mots', language: 'fr', newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 }
const noun = (id: string, german: string, extra: Partial<Card> = {}): Card => ({ id, deckId: 'mots', type: 'word', german, english: id, partOfSpeech: 'noun', tags: [], createdAt: 1, updatedAt: 1, ...extra })

let screen: Screen | undefined

beforeEach(async () => {
  await db.open()
  await db.grammarTopics.put(genre)
  await db.decks.put(deck)
  await db.cards.bulkPut([noun('school', "l'école", { nounGender: 'f' }), noun('pupil', "l'élève")])
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('the topic editor', () => {
  it('offers only the drills of a French topic', async () => {
    screen = await renderPage(createElement(TopicEditorDialog, { open: true, topic: genre, onClose: () => {} }), { viewer: 'admin' })
    await screen.findText('Also practise with my cards')
    const options = [...screen.container.querySelectorAll('#topic-drill option')].map((o) => o.textContent)
    expect(options).toEqual([
      'No, only this topic’s exercises',
      'le / la of my nouns',
      'Irregular plurals of my nouns',
      'Feminines of my adjectives',
      'My verbs, every tense',
      'My verbs, présent',
      'My verbs, passé composé',
      'My verbs, imparfait',
      'My verbs, futur simple',
    ])
  })
})

describe('the French gender drill', () => {
  it('asks le or la of a noun with its gender, without its article, and skips one without', async () => {
    screen = await renderPage(createElement(PracticePage), { viewer: 'admin', path: '/grammar/genre/practice', route: '/grammar/:topicId/practice' })
    await screen.findText('1 / 1')
    await screen.findText('___ école')
    // Each choice shows its key: 1, 2.
    expect(screen.controls()).toEqual(expect.arrayContaining(['le · masculine1', 'la · feminine2']))
    expect(screen.container.textContent).not.toContain('élève')
    await screen.click('la · feminine2')
    await screen.findText("l'école")
  })
})

describe('the feminine drill', () => {
  it('shows the right feminine after a wrong answer', async () => {
    await db.grammarTopics.put({ ...genre, id: 'adj', title: 'Les adjectifs', drill: { kind: 'feminine' } })
    await db.cards.put({ ...noun('beautiful', 'beau', { feminine: 'belle' }), partOfSpeech: 'adjective' })
    screen = await renderPage(createElement(PracticePage), { viewer: 'admin', path: '/grammar/adj/practice', route: '/grammar/:topicId/practice' })
    await screen.findText('Feminine?')
    await screen.fill('input', 'bel')
    await act(async () => screen!.container.querySelector('form')!.requestSubmit())
    await screen.findText('Not quite')
    expect([...screen.container.querySelectorAll('p')].map((p) => p.textContent)).toContain('belle')
  })
})
