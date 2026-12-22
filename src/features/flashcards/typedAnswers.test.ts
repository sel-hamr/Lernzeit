// @vitest-environment jsdom
/*
 * Typing an answer on a flashcard follows the card's Learning language (docs/languages.md, "Checking
 * answers"): its letter buttons, and its rules for what is right, a Slip or wrong.
 */
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, updateSettings } from '@/db/db'
import { setLearningLanguage } from '@/data/learningLanguage'
import type { LanguageCode } from '@lernzeit/core/languages'
import { newReview } from '@lernzeit/core/srs'
import type { Card, Deck } from '@lernzeit/core/types'
import { renderPage, type Screen } from '@/test/screen'
import ReviewPage from './ReviewPage'

let screen: Screen | undefined

/** A deck of `language` with one card, asked English → word, typed. */
async function oneCard(language: LanguageCode, german: string, english: string) {
  const deck: Deck = { id: 'd', name: 'Words', language, newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 }
  const card: Card = { id: 'c', deckId: 'd', type: 'word', german, english, tags: [], createdAt: 1, updatedAt: 1 }
  await db.decks.put(deck)
  await db.cards.put(card)
  await db.reviews.put(newReview(card, 'enToDe', 1))
  await setLearningLanguage(language)
  screen = await renderPage(createElement(ReviewPage), { viewer: 'admin' })
  await vi.waitFor(() => expect(screen!.container.querySelector('[aria-label="Your answer"]')).not.toBeNull())
}

const letters = () => [...screen!.container.querySelectorAll('form button')].map((b) => b.textContent)
async function answer(typed: string) {
  await screen!.fill('[aria-label="Your answer"]', typed)
  await act(async () => screen!.container.querySelector('form')!.requestSubmit())
}

beforeEach(async () => {
  await db.open()
  await updateSettings({ typingMode: true })
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('typing a French word', () => {
  it('offers the French letters', async () => {
    await oneCard('fr', 'la sœur', 'sister')
    expect(letters()).toEqual(['é', 'è', 'ê', 'ë', 'à', 'â', 'ç', 'î', 'ï', 'ô', 'ù', 'û', 'œ'])
  })

  it('takes oe for œ as a Slip', async () => {
    await oneCard('fr', 'la sœur', 'sister')
    await answer('la soeur')
    await screen!.findText('Almost · Write œ: sœur')
  })

  it('counts another article as wrong', async () => {
    await oneCard('fr', 'le chien', 'dog')
    await answer('un chien')
    await screen!.findText('Not quite · The article is "le"')
  })
})

describe('typing an English word', () => {
  it('offers no letters, and takes the dog for dog', async () => {
    await oneCard('en', 'dog', 'كلب')
    expect(letters()).toEqual([])
    await answer('the dog')
    await screen!.findText('Correct')
  })

  it('takes neither ue nor oe for a letter', async () => {
    await oneCard('en', 'blue', 'أزرق')
    await answer('blu')
    await screen!.findText('Not quite')
  })
})
