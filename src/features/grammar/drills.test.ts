// @vitest-environment jsdom
/*
 * Grammar drills on French cards (docs/languages.md, "Drills on your own cards"): the topic editor
 * offers only the drills of the topic's language, and the gender drill asks le or la of the nouns
 * that have a nounGender, shown without their article. A round also repeats exercises of topics the
 * User started, and its number of questions stays the same however many are missed.
 */
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import type { Card, Deck, GrammarTopic } from '@lernzeit/core/types'
import { renderPage, type Screen } from '@/test/screen'
import GrammarPage from './GrammarPage'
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
    await screen.findText('0 of 1 done')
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

describe('a round of a topic', () => {
  const exercises = (id: string) => [0, 1].map((n) => ({ id: `${id}${n}`, text: `${id}${n} {{un|une}} mot.` }))
  const topicOf = (id: string, title: string): GrammarTopic => ({ ...genre, id, title, drill: undefined, exercises: exercises(id) })
  const openRound = () => renderPage(createElement(PracticePage), { viewer: 'normal', path: '/grammar/articles/practice', route: '/grammar/:topicId/practice' })

  beforeEach(() => db.grammarTopics.bulkPut([topicOf('articles', 'Les articles'), topicOf('pluriel', 'Le pluriel')]))

  it('repeats an exercise of a topic you started, and says so', async () => {
    await db.exerciseStats.put({ id: 'pluriel1', topicId: 'pluriel', right: 1, wrong: 0, score: 0, streak: 1, lastAt: 1, due: 2 })
    screen = await openRound()
    // The topic's own 2, and 1 repeat between them.
    await screen.findText('0 of 3 done')
    expect(screen.container.textContent).not.toContain('Repeat')
    await screen.click('un1').catch(() => screen!.click('un2'))
    await screen.click('Next')
    await screen.findText('Repeat')
    await screen.findText('Le pluriel')
    await screen.findText('pluriel1')
  })

  it('keeps its number of questions as you miss them, and repeats each once', async () => {
    screen = await openRound()
    for (const position of ['0 of 2 done', '0 of 2 done · 1 to try again', '0 of 2 done · 2 to try again', '1 of 2 done · 1 to try again']) {
      await screen.findText(position)
      await screen.click('une1').catch(() => screen!.click('une2'))
      await screen.findText('Not quite: un')
      await screen.click(screen.controls().includes('Finish') ? 'Finish' : 'Next')
    }
    await screen.findText('0 of 2 right the first time')
  })
})

describe('the Grammar page', () => {
  const openPage = () => renderPage(createElement(GrammarPage), { viewer: 'normal', path: '/grammar' })
  beforeEach(async () => {
    await db.grammarTopics.put({ ...genre, language: 'de', drill: undefined, exercises: [{ id: 'g0', text: 'Das ist {{ein|eine}} Wort.' }] })
  })

  it('shows the review only when exercises are due', async () => {
    screen = await openPage()
    await screen.findText('Next on your path')
    expect(screen.controls()).not.toContain('Start review')
    await act(async () => void (await db.exerciseStats.put({ id: 'g0', topicId: 'genre', right: 0, wrong: 1, score: 2, streak: 0, lastAt: 1, due: 2 })))
    await screen.findText('1exercise due')
    expect(screen.controls()).toContain('Start review')
  })
})
