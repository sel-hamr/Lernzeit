// @vitest-environment jsdom
/* Settings picks the Learning language, and lists a few of its decks with the rest in a drawer. */
import 'fake-indexeddb/auto'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/db'
import { getLearningLanguage } from '@/data/learningLanguage'
import { renderPage, type Screen } from '@/test/screen'
import type { LanguageCode } from '@lernzeit/core/languages'
import type { Deck } from '@lernzeit/core/types'
import SettingsPage from './SettingsPage'

const deck = (name: string, order: number, language: LanguageCode = 'de'): Deck => ({
  id: name, name, language, newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order, createdAt: 1,
})
let screen: Screen | undefined
beforeEach(async () => {
  await db.open()
  await db.decks.bulkPut([...Array.from({ length: 9 }, (_, i) => deck(`Thema ${i + 1}`, i)), deck('Animaux', 0, 'fr')])
})
afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})
const rows = () => screen!.controls().filter((name) => name.startsWith('Thema'))

describe('the decks in Settings', () => {
  it('shows a few, and all of them in the drawer, with a search', async () => {
    screen = await renderPage(createElement(SettingsPage), { viewer: 'admin' })
    await screen.findText('Show all 9 decks')
    expect(rows()).toHaveLength(4)
    await screen.click('Show all 9 decks')
    expect(rows()).toHaveLength(4 + 9)
    await screen.fill('[aria-label="Find a deck"]', 'thema 7')
    await screen.findText('1 of 9 decks')
    expect(rows()).toHaveLength(4 + 1)
  })

  it('follows the language picked above it', async () => {
    screen = await renderPage(createElement(SettingsPage), { viewer: 'normal' })
    await screen.findText('Thema 1')
    await screen.click('French')
    await screen.findText('Animaux')
    await vi.waitFor(() => expect(screen!.container.textContent).not.toContain('Thema'))
    expect(await getLearningLanguage()).toBe('fr')
    expect(screen.container.textContent).not.toMatch(/Show all \d+ decks/)
  })
})
