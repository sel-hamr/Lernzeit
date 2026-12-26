// @vitest-environment jsdom
/*
 * Settings → Your data by role: restoring a backup and deleting all data act on the shared Library,
 * so only an Admin (and local-only use, never signed in) sees them; every signed-in User can reset
 * their own Progress, which asks first and clears it on this browser and in the cloud.
 */
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import type { Role } from '@lernzeit/core/roles'
import { setFetch } from '@/sync/api'
import { exportBackup } from '@/data/io'
import type { Card, Deck, Session, Task } from '@lernzeit/core/types'
import { reviewChanges } from '@lernzeit/core/cardPack'
import { renderPage, type Screen, type Viewer } from '@/test/screen'
import { useTestCloud } from '@/test/cloud'
import type { TestServer } from '@/test/syncServer'
import SettingsPage from './SettingsPage'

const deck: Deck = { id: 'd1', name: 'Tiere', newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 }
const card: Card = { id: 'c1', deckId: 'd1', type: 'word', english: 'dog', german: 'Hund', tags: [], createdAt: 1, updatedAt: 1 }
const task: Task = { id: 'task1', title: 'Vokabeln', priority: 'medium', status: 'todo', order: 0, createdAt: 1 }
const session: Session = { id: 's1', topicId: 't1', start: 1, end: 60_001, minutes: 1, date: '2026-12-01', source: 'timer' }

let screen: Screen | undefined
let server: TestServer

/** Settings as `viewer`, on a browser signed in as that role (or not signed in, for local-only). */
async function settingsAs(viewer: Viewer): Promise<Screen> {
  if (viewer !== 'local') await db.meta.bulkPut([{ key: 'account', value: { email: 'someone@lernzeit.test', role: viewer satisfies Role } }, { key: 'merged', value: true }])
  server.role = viewer === 'normal' ? 'normal' : 'admin'
  screen = await renderPage(createElement(SettingsPage), { viewer })
  await screen.findText('Your data')
  return screen
}

beforeEach(async () => {
  await db.open()
  await db.decks.put(deck)
  await db.cards.put(card)
  await db.reviews.bulkPut(reviewChanges(card, deck, [], 1).add)
  await db.tasks.put(task)
  await db.sessions.put(session)
  server = useTestCloud()
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  setFetch()
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('Settings → Your data', () => {
  it('offers a Normal user Reset my progress, and no Restore backup or Delete all data', async () => {
    const page = await settingsAs('normal')
    await page.findText('Reset my progress')
    expect(page.controls()).toContain('Reset my progress')
    expect(page.controls()).not.toContain('Restore backup')
    expect(page.controls()).not.toContain('Delete all data')
  })

  it('offers an Admin Restore backup, Delete all data and Reset my progress', async () => {
    const page = await settingsAs('admin')
    await page.findText('Reset my progress')
    expect(page.controls()).toEqual(expect.arrayContaining(['Restore backup', 'Delete all data', 'Reset my progress']))
  })

  it('offers local-only use Restore backup and Delete all data, as before, and no Reset my progress', async () => {
    const page = await settingsAs('local')
    expect(page.controls()).toEqual(expect.arrayContaining(['Restore backup', 'Delete all data']))
    expect(page.controls()).not.toContain('Reset my progress')
  })
})

describe('Restore backup', () => {
  /** Picks a file with this backup in it. */
  async function pick(page: Screen, backup: unknown) {
    const input = page.container.querySelector<HTMLInputElement>('input[type="file"]')!
    // jsdom's File has no text(), so the picked file is one that has.
    const picked = { name: 'backup.json', text: async () => JSON.stringify(backup) }
    Object.defineProperty(input, 'files', { value: [picked], configurable: true })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  }

  it('says which languages it would delete, with counts, before it does, and Cancel deletes nothing', async () => {
    const backup = await exportBackup()
    await db.decks.put({ ...deck, id: 'fr', name: 'Mots', language: 'fr' })
    await db.cards.bulkPut([{ ...card, id: 'f1', deckId: 'fr' }, { ...card, id: 'f2', deckId: 'fr' }])
    const page = await settingsAs('admin')
    await pick(page, backup)
    await page.findText('Restore this backup?')
    await page.findText('This backup has no French. 2 French cards will be deleted for everyone.')
    await page.click('Cancel')
    expect(await db.cards.count()).toBe(3)
    expect(server.resets).toEqual([])
  })

  it('refuses a file that is no backup without asking', async () => {
    const page = await settingsAs('admin')
    await pick(page, { app: 'other' })
    await page.findText('not a Lernzeit backup file')
    expect(server.resets).toEqual([])
  })

  it("as an Admin names the backup's cards to the cloud, so every User's Progress on them stays", async () => {
    const backup = await exportBackup()
    const page = await settingsAs('admin')
    await pick(page, backup)
    await page.findText('Restore this backup?')
    await page.click('Replace my data')
    await page.findText('Restored 1 card')

    expect(server.resets).toEqual([{ keepCards: ['c1'] }])
  })
})

describe('Reset my progress', () => {
  /** The cloud holds the Library's card and this User's Progress, as after a sync. */
  function cloudHoldsThisBrowser() {
    for (const [tbl, row] of [['cards', card], ['decks', deck], ['tasks', task], ['sessions', session], ...reviewChanges(card, deck, [], 1).add.map((review) => ['reviews', review] as const)] as const) {
      server.put({ tbl, id: row.id, data: row, updatedAt: 1, deleted: false, seq: 1 })
    }
  }
  const live = () => [...server.records.values()].filter((record) => !record.deleted).map((record) => `${record.tbl}/${record.id}`).sort()

  it('asks first, then clears a Normal user’s Progress on this browser and in the cloud, and keeps the Library', async () => {
    cloudHoldsThisBrowser()
    const page = await settingsAs('normal')
    await page.findText('Reset my progress')

    await page.click('Reset my progress')
    await page.findText('Reset your progress?')
    await page.click('Cancel')
    expect(await db.tasks.count()).toBe(1)
    expect(server.requests).not.toContain('POST /api/sync/reset-progress')

    await page.click('Reset my progress')
    await page.findText('Reset your progress?')
    await page.click('Reset')
    await page.findText('Your progress was reset on every device.')

    expect(server.requests).toContain('POST /api/sync/reset-progress')
    expect(server.requests).not.toContain('POST /api/sync/reset')
    expect(live()).toEqual(['cards/c1', 'decks/d1'])
    expect(await db.tasks.count()).toBe(0)
    expect(await db.sessions.count()).toBe(0)
    expect(await db.cards.toArray()).toEqual([card])
    expect(await db.decks.toArray()).toEqual([deck])
  })
})
