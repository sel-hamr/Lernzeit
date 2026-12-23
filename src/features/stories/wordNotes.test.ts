// @vitest-environment jsdom
/*
 * Word notes in a French story (docs/languages.md, "Word notes"): the gender written out, the base
 * form with its article, the colours from the cards, the legend's le and la, and Add to a deck.
 */
import 'fake-indexeddb/auto'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/db'
import { setLearningLanguage } from '@/data/learningLanguage'
import type { Card, Deck, Story } from '@lernzeit/core/types'
import { renderPage, type Screen } from '@/test/screen'
import ReaderPage from './ReaderPage'

const TEXT = 'Je mange la pomme. Le chien dort.'
const story: Story = {
  id: 'pomme',
  language: 'fr',
  title: 'La pomme',
  text: TEXT,
  tags: [],
  words: [{ word: 'pomme', sentence: 'Je mange la pomme.', baseForm: 'la pomme', nounGender: 'f', partOfSpeech: 'noun', translation: 'apple' }],
  createdAt: 1,
  updatedAt: 1,
}
const deck: Deck = { id: 'mots', name: 'Mots', language: 'fr', newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 }
const chien: Card = { id: 'chien', deckId: 'mots', type: 'word', german: 'le chien', english: 'dog', nounGender: 'm', partOfSpeech: 'noun', tags: [], createdAt: 1, updatedAt: 1 }

let screen: Screen | undefined

beforeEach(async () => {
  await db.open()
  await setLearningLanguage('fr')
  await db.stories.put(story)
  await db.decks.put(deck)
  await db.cards.put(chien)
  screen = await renderPage(createElement(ReaderPage), { viewer: 'admin', path: '/stories/pomme', route: '/stories/:storyId' })
  await screen.findText('Je mange')
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

const word = (text: string) => [...screen!.container.querySelectorAll<HTMLButtonElement>('button[data-word]')].find((b) => b.textContent === text)

describe('a French story', () => {
  it('colours a noun by its card, and not its article', async () => {
    await vi.waitFor(() => expect(word('chien')?.className).toContain('text-der'))
    expect(word('Le')?.className).not.toMatch(/text-d(er|ie|as)/)
  })

  it('names le and la in the legend', async () => {
    const legend = screen!.container.textContent!
    expect(legend).toContain('Nouns take their gender colour: le, la.')
    expect(legend).not.toContain('der, die')
  })

  it('shows a note with the gender written out and the base form with its article', async () => {
    await screen!.click('pomme')
    await screen!.findText('noun, feminine · la pomme')
  })

  it('adds the word to a deck with its meaning, gender and Kind', async () => {
    await screen!.click('pomme')
    await screen!.click('Add to a deck')
    await screen!.findText('Add it to a deck')
    await screen!.click('Add card')
    await vi.waitFor(async () => expect(await db.cards.filter((c) => c.german === 'la pomme').first()).toMatchObject({ english: 'apple', nounGender: 'f', partOfSpeech: 'noun' }))
  })
})
