// @vitest-environment jsdom
/* The Genders page: a round saves each answer where Grammar's gender drill does, and English says it has none. */
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/db'
import { setLearningLanguage } from '@/data/learningLanguage'
import type { LanguageCode } from '@lernzeit/core/languages'
import type { Card, Deck } from '@lernzeit/core/types'
import { renderPage, type Screen } from '@/test/screen'
import GendersPage from './GendersPage'

const deck = (id: string, language: LanguageCode): Deck => ({ id, name: id, language, newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 1, createdAt: 1 })
const card = (deckId: string, fields: Partial<Card>): Card => ({ id: fields.german!, deckId, type: 'word', german: '', english: 'meaning', tags: [], createdAt: 1, updatedAt: 1, ...fields })

let screen: Screen | undefined

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  await db.open()
  await db.decks.bulkPut([deck('de', 'de'), deck('fr', 'fr'), deck('en', 'en')])
  await db.cards.bulkPut([
    ...['Wohnung', 'Zeitung', 'Übung'].map((german) => card('de', { german, gender: 'die' })),
    ...["l'amie", 'la pharmacie', 'la pluie'].map((german) => card('fr', { german, nounGender: 'f' })),
  ])
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

const show = async (path = '/genders') => (screen = await renderPage(createElement(GendersPage), { viewer: 'normal', path }))
/** The first act lets the page start listening. */
const press = async (key: string) => {
  await act(async () => {})
  await act(async () => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })))
}
const text = () => screen!.container.textContent ?? ''

describe('Genders', () => {
  it('saves a miss, says what the ending says, and brings the noun back', async () => {
    const page = await show('/genders?round=ung')
    await page.findText('der, die or das?')
    await press('1')
    await page.findText('Not der')
    expect(text()).toContain('almost always')
    expect(text()).toContain('0 / 3')
    await vi.waitFor(async () => expect(await db.drillStats.toArray()).toMatchObject([{ drill: 'gender', right: 0, wrong: 1 }]))
  })

  it("answers a French noun with le or la, l' included", async () => {
    await setLearningLanguage('fr')
    const page = await show('/genders?round=ie')
    await page.findText('le or la?')
    await press('2')
    await page.findText('Right')
    await vi.waitFor(async () => expect(await db.drillStats.toArray()).toMatchObject([{ drill: 'gender', right: 1, wrong: 0 }]))
  })

  it('says that English has none', async () => {
    await setLearningLanguage('en')
    await (await show()).findText('English nouns have no gender')
  })
})
