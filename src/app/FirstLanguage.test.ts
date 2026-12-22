// @vitest-environment jsdom
/*
 * "What do you want to learn?" (docs/languages.md, "The first sign-in"): who sees it, when, and what
 * a pick does. The status module stands for the sync engine, as it tells the app how sync is doing.
 */
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import { getTourState } from '@/data/tour'
import { setSyncStatus, type SyncStatus } from '@/sync/status'
import { renderPage, type Screen } from '@/test/screen'
import type { Card, Deck, ReviewLog, Story } from '@lernzeit/core/types'
import { FirstLanguage } from './FirstLanguage'

const QUESTION = 'What do you want to learn?'
const WAITING = 'Getting your library ready'

let screen: Screen | undefined

const Page = () => createElement('p', null, `The app at ${useLocation().pathname}`)

async function open({ syncs = true } = {}): Promise<Screen> {
  screen = await renderPage(createElement(FirstLanguage, { syncs, children: createElement(Page) }), { viewer: 'normal', path: '/history' })
  return screen
}

const sync = (status: SyncStatus) => act(async () => setSyncStatus(status))
const synced = () => sync({ state: 'idle', lastSyncedAt: 1 })

const deck = (id: string, language?: Deck['language']) => ({ id, name: id, language, order: 0, createdAt: 1 }) as Deck
const cards = (deckId: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${deckId}${i}`, deckId, type: 'word', english: 'x', german: 'y', createdAt: 1 }) as Card)
const rating = { id: 'l1', reviewId: 'c1:enToDe', cardId: 'c1', reviewedAt: 1 } as ReviewLog

beforeEach(async () => {
  setSyncStatus({ state: 'idle', lastSyncedAt: undefined })
  await db.open()
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('What do you want to learn?', () => {
  it('waits for the first sync, then asks with what the Library holds now, with no Skip', async () => {
    await db.decks.bulkPut([deck('old'), deck('mots', 'fr')])
    await db.cards.bulkPut([...cards('old', 3), ...cards('mots', 2)])
    await db.stories.put({ id: 's1', title: 'Im Park', text: 'x', tags: [], createdAt: 1, updatedAt: 1 } as Story)
    const page = await open()
    await page.findText(WAITING)
    expect(page.container.textContent).not.toContain('The app')

    await synced()
    await page.findText(QUESTION)
    await page.findText('You can switch any time.')
    expect(page.controls()).toEqual([
      'German: explained in English, 3 cards, 1 story',
      'French: explained in English, 2 cards',
      'English: explained in Arabic, No material yet',
    ])
  })

  it('a pick is saved to sync, and opens Today with the tour waiting', async () => {
    const page = await open()
    await synced()
    await page.findText(QUESTION)
    await page.click('French: explained in English, No material yet')
    await page.findText('The app at /')
    expect(page.container.textContent).not.toContain('/history')
    expect((await db.kv.get('learningLanguage'))?.value).toBe('fr')
    expect(await db.outbox.get(['kv', 'learningLanguage'])).toBeDefined()
    expect(await getTourState()).toBe('pending')
  })

  it('goes away by itself when another device picks', async () => {
    const page = await open()
    await synced()
    await page.findText(QUESTION)
    await act(async () => void (await db.kv.put({ key: 'learningLanguage', value: 'en' })))
    await page.findText('The app at')
    expect(await getTourState()).toBe('none')
  })

  it('is not for a User who picked German, and does not make them wait', async () => {
    await db.kv.put({ key: 'learningLanguage', value: 'de' })
    const page = await open()
    await page.findText('The app at /history')
  })

  it('is not for a User who has studied, even when only the cloud knows it yet', async () => {
    const page = await open()
    await page.findText(WAITING)
    await act(async () => void (await db.reviewLogs.put(rating)))
    await page.findText('The app at /history')
    await synced()
    await act(async () => void (await db.reviewLogs.clear()))
    // Whoever is in the app stays in it.
    await page.findText('The app at /history')
  })

  it('is still for a User whom Claude saved material for', async () => {
    await db.decks.put(deck('mots', 'fr'))
    await db.cards.bulkPut(cards('mots', 1))
    await db.sentences.put({ id: 's1', german: 'Oui.', translation: 'Yes.', grammar: [], words: [], language: 'fr', createdAt: 1, updatedAt: 1 })
    await db.tasks.put({ id: 't1', title: 'Learn', priority: 'medium', status: 'todo', order: 0, createdAt: 1 })
    const page = await open()
    await synced()
    await page.findText(QUESTION)
  })

  it.each([['offline'], ['error'], ['updateNeeded']] as const)('opens the app when the first sync ends in %s, and leaves whoever is in it alone', async (state) => {
    const page = await open()
    await page.findText(WAITING)
    await sync({ state })
    await page.findText('The app at /history')
    await sync({ state: 'syncing' })
    await synced()
    await page.findText('The app at /history')

    // The next start asks.
    page.unmount()
    const again = await open()
    await again.findText(QUESTION)
  })

  it('opens the app while the first merge is put off', async () => {
    const page = await open({ syncs: false })
    await page.findText('The app at /history')
  })
})
