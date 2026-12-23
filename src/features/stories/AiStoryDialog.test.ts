// @vitest-environment jsdom
/*
 * Write a story with AI (docs/stories.md): the prompt and the theme ideas follow the current
 * Learning language, and the form remembers its level, length and Decks per language.
 */
import 'fake-indexeddb/auto'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import { setLearningLanguage } from '@/data/learningLanguage'
import { setFetch } from '@/sync/api'
import { renderPage, type Screen } from '@/test/screen'
import type { LanguageCode } from '@lernzeit/core/languages'
import type { Card, Deck } from '@lernzeit/core/types'
import { AiStoryDialog } from './AiStoryDialog'

const deck = (id: string, name: string, language?: LanguageCode): Deck => ({
  id, name, language, newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1,
})
const card = (deckId: string, german: string): Card => ({ id: german, deckId, type: 'word', german, english: german, tags: [], createdAt: 1, updatedAt: 1 })

let screen: Screen | undefined

const show = async () => {
  screen = await renderPage(createElement(AiStoryDialog, { open: true, onClose: () => {} }), { viewer: 'admin' })
  return screen
}
const prompt = () => screen!.container.ownerDocument.querySelector<HTMLTextAreaElement>('#ai-prompt')?.value ?? ''
const level = () => screen!.container.ownerDocument.querySelector<HTMLSelectElement>('#ai-level')?.value

beforeEach(async () => {
  localStorage.clear()
  setFetch(async () => new Response('[]', { status: 200 }))
  await db.open()
  await db.decks.bulkPut([deck('tiere', 'Tiere'), deck('animaux', 'Animaux', 'fr')])
  await db.cards.bulkPut([card('tiere', 'Hund'), card('animaux', 'chien')])
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  setFetch()
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('Write a story with AI', () => {
  it('writes the prompt for the current Learning language, with its own theme ideas', async () => {
    await setLearningLanguage('fr')
    const page = await show()
    await page.findText('A trip to Paris')
    await page.findText('chien')
    expect(page.controls()).not.toContain('A trip to Berlin')
    await page.click('See the prompt')
    expect(prompt()).toContain('I am learning French at level A1')
    expect(prompt()).toContain('- language: fr')
    expect(prompt()).toContain('chien')
    expect(prompt()).not.toContain('Hund')
  })

  it('remembers the level and length per language, what was saved before being German’s', async () => {
    localStorage.setItem('lernzeit-ai-story-choices', JSON.stringify({ level: 'B1', length: 'long' }))
    let page = await show()
    await page.findText('A trip to Berlin')
    expect(level()).toBe('B1')
    screen!.unmount()

    await setLearningLanguage('fr')
    page = await show()
    await page.findText('A trip to Paris')
    expect(level()).toBe('A1')
    // The length's button holds its word count too.
    await page.click('Medium120')
    expect(JSON.parse(localStorage.getItem('lernzeit-ai-story-choices:fr')!)).toEqual({ level: 'A1', length: 'medium' })
    expect(JSON.parse(localStorage.getItem('lernzeit-ai-story-choices')!)).toEqual({ level: 'B1', length: 'long' })
  })
})
