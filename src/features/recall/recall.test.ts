// @vitest-environment jsdom
/* Story recall: why it is empty, and a round from the first gap to the saved score. */
import 'fake-indexeddb/auto'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/db'
import { setLearningLanguage } from '@/data/learningLanguage'
import type { Card, Deck, Story } from '@lernzeit/core/types'
import { renderPage, type Screen } from '@/test/screen'
import RecallPage from './RecallPage'
import RecallRoundPage from './RecallRoundPage'

const story: Story = {
  id: 'park',
  language: 'de',
  title: 'Im Park',
  text: 'Anna ging in den Park. Ein Hund kam zu ihr. Die Sonne war warm.',
  tags: [],
  words: [
    {
      word: 'ging',
      sentence: 'Anna ging in den Park.',
      baseForm: 'gehen',
      partOfSpeech: 'verb',
      translation: 'went',
      grammar: { rule: 'The past of gehen is ging.', why: 'The story is about the past.', example: { text: 'Er ging.', translation: 'He went.' } },
    },
  ],
  createdAt: 1,
  updatedAt: 1,
}
const deck: Deck = { id: 'd', name: 'Wörter', language: 'de', newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 }
const card = (german: string, english: string, extra: Partial<Card>): Card => ({ id: german, deckId: 'd', type: 'word', german, english, tags: [], createdAt: 1, updatedAt: 1, ...extra })
const cards = [
  card('gehen', 'to go', { partOfSpeech: 'verb', verbForms: 'gehen – ging – ist gegangen' }),
  card('Hund', 'dog', { partOfSpeech: 'noun', gender: 'der' }),
  card('Sonne', 'sun', { partOfSpeech: 'noun', gender: 'die' }),
]

let screen: Screen | undefined

beforeEach(async () => {
  await db.open()
  await setLearningLanguage('de')
  await db.decks.put(deck)
  await db.cards.bulkPut(cards)
  await db.stories.put(story)
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

const open = (path: string) => renderPage(createElement(path === '/recall' ? RecallPage : RecallRoundPage), { viewer: 'normal', path, route: path === '/recall' ? '/recall' : '/recall/:storyId' })
const read = () => db.storyReading.put({ id: 'park', readCount: 1, openedAt: 1, updatedAt: 1 })

describe('Story recall', () => {
  it('says why it is empty for a User who has read nothing, with a story to read', async () => {
    screen = await open('/recall')
    await screen.findText('Read a story first')
    expect(screen.container.querySelector('a[href="/stories/park"]')?.textContent).toContain('Im Park')
  })

  it('starts the best story with one tap', async () => {
    await read()
    screen = await open('/recall')
    await screen.findText('3 words')
    expect(screen.container.querySelector('a[href="/recall/park"]')?.textContent).toBe('Start')
  })

  it('explains another form, brings a miss back, and saves only the first answers', async () => {
    await read()
    screen = await open('/recall/park')
    await screen.findText('to go')
    expect(screen.container.textContent).not.toContain('ging')
    await screen.fill('input', 'gehen')
    await screen.click('Check')
    await screen.findText('Right word, other form')
    await screen.findText('The past of gehen is ging.')
    await screen.click('Next')

    await screen.click('First letter')
    expect(screen.container.querySelector('input')?.value).toBe('H')
    await screen.fill('input', 'Hund')
    await screen.click('Check')
    await screen.findText('Right · with a hint')
    await screen.click('Next')

    await screen.click('Don\'t know')
    await screen.findText('The answer')
    await screen.click('Next')
    await screen.findText('Once more')
    await screen.fill('input', 'Sonne')
    await screen.click('Check')
    await screen.click('Finish')

    await screen.findText('You recalled 1 of 3 words')
    await screen.findText('1 more in another form · 1 with a hint')
    await vi.waitFor(async () => expect((await db.meta.get('train:recall:de'))?.value).toMatchObject({ park: { right: 1, form: 1, total: 3 } }))
    // Recall is no Review, and does not count as reading the story today.
    expect(await db.reviewLogs.count()).toBe(0)
    expect((await db.storyReading.get('park'))?.openedAt).toBe(1)
  })
})
