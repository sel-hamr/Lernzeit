// @vitest-environment jsdom
/*
 * Choosing a story and reading it, as a Normal user: the list by how well they can read each story,
 * a word that has no card or note, a note beside a card with another meaning, and the way on after reading.
 */
import 'fake-indexeddb/auto'
import { createElement } from 'react'
import { Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/db'
import { setLearningLanguage } from '@/data/learningLanguage'
import type { Card, Deck, Story } from '@lernzeit/core/types'
import { renderPage, type Screen, type Viewer } from '@/test/screen'
import ReaderPage from './ReaderPage'
import StoriesPage from './StoriesPage'

const story = (id: string, level: Story['level'], text: string, extra: Partial<Story> = {}): Story => ({ id, language: 'en', title: `Story ${id}`, level, text, tags: [], createdAt: 1, updatedAt: 1, ...extra })
const deck: Deck = { id: 'words', name: 'Words', language: 'en', newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 }
const card = (german: string, english: string): Card => ({ id: german, deckId: 'words', type: 'word', german, english, tags: [], createdAt: 1, updatedAt: 1 })

let screen: Screen | undefined

beforeEach(async () => {
  localStorage.clear()
  await db.open()
  await setLearningLanguage('en')
  await db.decks.put(deck)
  await db.cards.bulkPut([card('dog', 'كلب'), card('like', 'يحب')])
  await db.stories.bulkPut([
    story('hard', 'A1', 'Purple clouds float slowly.'),
    story('dogs', 'A1', 'My dog is hungry. It runs like you.', {
      translation: 'كلبي جائع. يجري مثلك.',
      words: [{ word: 'like', sentence: 'It runs like you.', baseForm: 'like', partOfSpeech: 'preposition', translation: 'مثل' }],
    }),
    story('later', 'B1', 'Dog. Dog.'),
  ])
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

const App = () =>
  createElement(
    Routes,
    null,
    createElement(Route, { path: '/stories', element: createElement(StoriesPage) }),
    createElement(Route, { path: '/stories/:storyId', element: createElement(ReaderPage) }),
  )
const show = async (path: string, viewer: Viewer = 'normal') => (screen = await renderPage(createElement(App), { viewer, path }))
const text = () => screen!.container.textContent!
const titles = () => [...screen!.container.querySelectorAll('a[href^="/stories/"]')].map((a) => a.getAttribute('href')!.slice('/stories/'.length))

describe('the list of stories', () => {
  it('starts with the most readable story of the easiest level, and calls none too hard', async () => {
    await show('/stories')
    await screen!.findText('Start here')
    expect(titles()).toEqual(['dogs', 'later', 'hard'])
    expect(text().split('Start here')).toHaveLength(2)
    expect(text()).toContain('4 new words')
    expect(text()).not.toMatch(/hard for now|study its words/i)
  })

  it('shows one level at a time, with its own story to start with', async () => {
    await show('/stories')
    await screen!.findText('Start here')
    await screen!.click('B1 1')
    expect(titles()).toEqual(['later'])
    await screen!.click('All levels')
    expect(titles()).toHaveLength(3)
  })

  it('puts the stories that were read last', async () => {
    await db.storyReading.put({ id: 'dogs', readCount: 1, updatedAt: 1 })
    await show('/stories')
    await screen!.findText('Stories you have read')
    expect(titles()).toEqual(['hard', 'later', 'dogs'])
  })
})

describe('a tapped word', () => {
  it('without a card or note shows a Normal user the meaning of its sentence and a dictionary, and no adding', async () => {
    await show('/stories/dogs')
    await screen!.findText('hungry')
    await screen!.click('hungry')
    await screen!.findText('What this sentence means')
    expect(text()).toContain('كلبي جائع.')
    expect(screen!.container.querySelector('a[target="_blank"]')?.getAttribute('href')).toBe('https://www.wordreference.com/enar/hungry')
    expect(text()).not.toMatch(/\badd\b/i)
  })

  it('with a note but no card offers a Normal user no deck', async () => {
    await db.cards.delete('like')
    await show('/stories/dogs')
    await screen!.findText('hungry')
    await screen!.click('like')
    await screen!.findText('مثل')
    expect(text()).not.toMatch(/\badd\b/i)
  })

  it('with a note and a card tells the meaning in the story from the card’s', async () => {
    await show('/stories/dogs')
    await screen!.findText('hungry')
    await vi.waitFor(() => expect(screen!.controls()).toContain('like'))
    await screen!.click('like')
    await screen!.click('Show card')
    await screen!.findText('Your card')
    const panel = screen!.container.querySelector('dialog[open]')!.textContent!
    expect(panel.indexOf('مثل')).toBeGreaterThan(-1)
    expect(panel.indexOf('مثل')).toBeLessThan(panel.indexOf('Your card'))
    expect(panel.indexOf('يحب')).toBeGreaterThan(panel.indexOf('Your card'))
  })
})

describe('the end of a story', () => {
  const main = () => [...screen!.container.querySelectorAll('.bg-accent')].map((el) => el.textContent)

  it('leads to the next story once it is read', async () => {
    await show('/stories/dogs')
    await screen!.findText('Done reading?')
    expect(main()).toEqual(['Mark as read'])
    await screen!.click('Mark as read')
    await screen!.findText('Marked as read.')
    await vi.waitFor(() => expect(main()).toEqual(['Next story']))
    expect((await db.storyReading.get('dogs'))?.readCount).toBe(1)
    await screen!.click('Next story')
    await screen!.findText('Purple')
    expect(main()).toEqual(['Mark as read'])
  })

  it('leads to all stories when every other one is read', async () => {
    await db.storyReading.bulkPut(['hard', 'later', 'dogs'].map((id) => ({ id, readCount: 1, updatedAt: 1 })))
    await show('/stories/dogs')
    await screen!.findText('Read it again?')
    await vi.waitFor(() => expect(main()).toEqual(['All stories']))
    expect(screen!.controls()).toContain('Mark as read')
  })
})
