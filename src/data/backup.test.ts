/*
 * Backups and Learning languages (docs/languages.md, "Backups"). The two files are shared with
 * mobile/test/backup.test.ts: an app that restores and exports `backup-v2.json` unchanged can read
 * what the other one wrote.
 */
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, getSettings, LernzeitDB } from '@/db/db'
import { setFetch } from '@/sync/api'
import { syncNow } from '@/sync/engine'
import { signedIn, useTestCloud } from '@/test/cloud'
import type { TestServer } from '@/test/syncServer'
import type { Deck } from '@lernzeit/core/types'
import { exportBackup, resetAllData, resetMyProgress, restoreBackup, restoreWarningFor, type Backup } from './io'
import { clearLocalResults, saveLocalResult } from './localProgress'
import { getLearningLanguage, setLearningLanguage } from './learningLanguage'

const file = (version: 1 | 2) => JSON.parse(readFileSync(`src/test/backup-v${version}.json`, 'utf8')) as Backup

/** A backup without when it was made, every table in the order of its ids. */
function comparable(backup: Partial<Backup>): object {
  const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1)
  return Object.fromEntries(Object.entries(JSON.parse(JSON.stringify({ ...backup, exportedAt: undefined })) as object).map(([name, value]) => [name, Array.isArray(value) ? value.sort(byId) : value]))
}

let database: LernzeitDB
let server: TestServer
let counter = 0

const saved = async () => (await database.kv.get('learningLanguage'))?.value as unknown

beforeEach(async () => {
  // jsdom is not needed for the one thing exporting takes from it.
  vi.stubGlobal('FileReader', class {
    result = ''
    onload = () => {}
    readAsDataURL(blob: Blob) {
      void blob.arrayBuffer().then((bytes) => {
        this.result = `data:${blob.type};base64,${Buffer.from(bytes).toString('base64')}`
        this.onload()
      })
    }
  })
  server = useTestCloud()
  database = await signedIn(new LernzeitDB(`backup-${counter++}`))
})

afterEach(async () => {
  setFetch()
  vi.unstubAllGlobals()
  await database.delete()
})

describe('a backup', () => {
  it('goes there and back with three languages and the current one', async () => {
    await restoreBackup(file(2), database)
    expect(await saved()).toBe('fr')
    const { settings, ...exported } = await exportBackup(database)
    const { settings: before, ...original } = file(2)
    expect(comparable(exported)).toEqual(comparable(original))
    expect(settings).toMatchObject(before)
  })

  it('made before the choice per language gives its voice to German, and the Thorsten setting is dropped', async () => {
    // As an app from before the choice per language wrote them.
    const settings: Record<string, unknown> = { ...file(2).settings, voiceEngine: 'thorsten', voiceURI: 'Google Deutsch' }
    delete settings.voices
    await restoreBackup({ ...file(2), settings: settings as unknown as Backup['settings'] }, database)
    const restored = await getSettings(database)
    expect(restored.voices).toEqual({ de: 'Google Deutsch' })
    expect(restored).not.toHaveProperty('voiceEngine')
    expect((await exportBackup(database)).settings).not.toHaveProperty('voiceURI')
  })

  it('from version 1 is German, and so is the current Learning language after it', async () => {
    await setLearningLanguage('en', database)
    await restoreBackup(file(1), database)
    expect(await saved()).toBe('de')
    expect(await database.cards.count()).toBe(2)
    expect((await database.decks.toArray()).every((deck) => deck.language === undefined)).toBe(true)
    expect((await database.kv.get('settings'))?.value).not.toHaveProperty('learning')
    const exported = await exportBackup(database)
    expect(exported.cards).toEqual(file(1).cards)
    expect(exported.reviewLogs).toEqual(file(1).reviewLogs)
    expect(exported.questions).toMatchObject([{ id: 'q-name', myAnswer: 'Ich heiße Sam.' }])
    // The choice goes up with the rest.
    expect(await database.outbox.get(['kv', 'learningLanguage'])).toBeDefined()
  })

  it('is refused by an app from before version 2, and one from a newer app is refused here', async () => {
    const exported = await exportBackup(database)
    // What those apps check: `if (b.version > 1) throw`.
    expect(exported.version).toBeGreaterThan(1)
    await expect(restoreBackup({ ...exported, version: 3 }, database)).rejects.toThrow('newer version of Lernzeit')
    expect(server.resets).toEqual([])
  })
})

describe('before a restore', () => {
  const french: Deck = { id: 'fr', name: 'Mots', language: 'fr', newPerDay: 1, reviewsPerDay: 1, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 }

  it('names what of which language it would delete, also when only the cloud has it', async () => {
    setFetch()
    server = useTestCloud({ sync: true })
    server.put({ tbl: 'decks', id: 'fr', data: french, updatedAt: 1, deleted: false, seq: 1 })
    server.put({ tbl: 'cards', id: 'c1', data: { id: 'c1', deckId: 'fr' }, updatedAt: 1, deleted: false, seq: 1 })
    expect(await restoreWarningFor(file(1), database)).toBe('This backup has no French. 1 French card will be deleted for everyone.')
    expect(await restoreWarningFor(file(2), database)).toBeUndefined()
  })

  it('still says so from what is here when the cloud cannot be reached, and refuses a file that is no backup', async () => {
    await database.decks.add(french)
    expect(await restoreWarningFor(file(1), database)).toBe('This backup has no French. 1 French deck will be deleted for everyone.')
    await expect(restoreWarningFor({}, database)).rejects.toThrow('not a Lernzeit backup file')
  })
})

describe('the current Learning language and the resets', () => {
  for (const [name, reset] of [['Reset my Progress', resetMyProgress], ['Delete all data', resetAllData]] as const) {
    it(`${name} keeps it, here, in the cloud and on another device`, async () => {
      setFetch()
      server = useTestCloud({ sync: true })
      await database.kv.put({ key: 'settings', value: { pomodoroFocus: 40 } })
      await setLearningLanguage('fr', database)
      await syncNow(database)
      await reset(database)
      await syncNow(database)
      expect(await saved()).toBe('fr')
      expect(await database.kv.get('settings')).toBeUndefined()

      const other = await signedIn(new LernzeitDB(`backup-${counter++}`))
      await syncNow(other)
      expect(await getLearningLanguage(other)).toBe('fr')
      await other.delete()
    })

    it(`${name} keeps a switch that has not gone up yet`, async () => {
      await setLearningLanguage('en', database)
      await reset(database)
      expect(await saved()).toBe('en')
      expect(await database.outbox.get(['kv', 'learningLanguage'])).toBeDefined()
    })

    it(`${name} saves German for a User who never picked, unless another device did`, async () => {
      setFetch()
      server = useTestCloud({ sync: true })
      await reset(database)
      expect(await saved()).toBe('de')
      await syncNow(database)
      expect(server.record('kv', 'learningLanguage')).toMatchObject({ data: { value: 'de' }, deleted: false })

      const late = await signedIn(new LernzeitDB(`backup-${counter++}`))
      server.put({ tbl: 'kv', id: 'learningLanguage', data: { key: 'learningLanguage', value: 'fr' }, updatedAt: 5, deleted: false, seq: 1 })
      await reset(late)
      await syncNow(late)
      expect(await getLearningLanguage(late)).toBe('fr')
      await late.delete()
    })
  }
})

describe('Reset my Progress and the results kept on this device', () => {
  const results = () => db.meta.where('key').startsWith('train:').count()

  afterEach(() => clearLocalResults())

  it('deletes them too', async () => {
    await saveLocalResult('sounds', 'de', 'ü-u', () => ({ right: 3 }))
    await resetMyProgress(database)
    expect(await results()).toBe(0)
  })

  it('keeps them when the cloud could not be reset', async () => {
    await saveLocalResult('sounds', 'de', 'ü-u', () => ({ right: 3 }))
    setFetch(async () => {
      throw new TypeError('offline')
    })
    await expect(resetMyProgress(database)).rejects.toThrow()
    expect(await results()).toBe(1)
  })
})
