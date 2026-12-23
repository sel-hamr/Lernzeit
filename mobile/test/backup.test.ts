/*
 * Backups and Learning languages on the phone (docs/languages.md, "Backups"). The two files are
 * shared with src/data/backup.test.ts: an app that restores and exports `backup-v2.json` unchanged
 * can read what the other one wrote. Also here: the current Learning language through the resets and
 * a first sign-in with data already on the phone.
 */
import type { Backup } from '@lernzeit/core/backup'
import type { Deck } from '@lernzeit/core/types'
import { exportBackup, resetAllData, resetMyProgress, restoreBackup, restoreWarningFor } from '../src/data/backup'
import { getLearningLanguage, setLearningLanguage } from '../src/data/learningLanguage'
import { readSettings } from '../src/data/settings'
import type { LocalLibrary } from '../src/store/library'
import version1 from '../../src/test/backup-v1.json'
import version2 from '../../src/test/backup-v2.json'
import { createCloud, createPhone, type Cloud, type Phone } from './sync/phone'

const file = (version: 1 | 2) => JSON.parse(JSON.stringify(version === 1 ? version1 : version2)) as Backup

/** A backup without when it was made, every table in the order of its ids. */
function comparable(backup: Partial<Backup>): object {
  const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1)
  return Object.fromEntries(Object.entries(JSON.parse(JSON.stringify({ ...backup, exportedAt: undefined })) as object).map(([name, value]) => [name, Array.isArray(value) ? value.sort(byId) : value]))
}

const saved = (library: LocalLibrary) => library.get<{ value?: unknown }>('kv', 'learningLanguage')?.value

let cloud: Cloud
let phone: Phone

beforeEach(() => {
  cloud = createCloud()
  phone = createPhone(cloud)
})

describe('a backup', () => {
  it('goes there and back with three languages and the current one', async () => {
    await restoreBackup(phone.library, phone.api, phone.files, file(2))
    expect(saved(phone.library)).toBe('fr')
    const { settings, ...exported } = await exportBackup(phone.library, phone.files)
    const { settings: before, ...original } = file(2)
    expect(comparable(exported)).toEqual(comparable(original))
    expect(settings).toMatchObject(before)
  })

  it('made before the choice per language gives its voice to German, and the Thorsten setting is dropped', async () => {
    // As an app from before the choice per language wrote them.
    const settings: Record<string, unknown> = { ...file(2).settings, voiceEngine: 'thorsten', voiceURI: 'de-de-x-nfh-local' }
    delete settings.voices
    await restoreBackup(phone.library, phone.api, phone.files, { ...file(2), settings: settings as unknown as Backup['settings'] })
    const restored = readSettings(phone.library)
    expect(restored.voices).toEqual({ de: 'de-de-x-nfh-local' })
    expect(restored).not.toHaveProperty('voiceEngine')
    expect((await exportBackup(phone.library, phone.files)).settings).not.toHaveProperty('voiceURI')
  })

  it('from version 1 is German, and so is the current Learning language after it, in the cloud too', async () => {
    setLearningLanguage(phone.library, 'en')
    await phone.engine.syncNow()
    await restoreBackup(phone.library, phone.api, phone.files, file(1))
    expect(saved(phone.library)).toBe('de')
    expect(phone.library.count('cards')).toBe(2)
    expect(phone.library.get<Deck>('decks', 'de-a1')).not.toHaveProperty('language')
    expect(phone.library.get<{ value: object }>('kv', 'settings')?.value).not.toHaveProperty('learning')
    const exported = await exportBackup(phone.library, phone.files)
    expect(comparable({ cards: exported.cards, reviewLogs: exported.reviewLogs })).toEqual(comparable({ cards: file(1).cards, reviewLogs: file(1).reviewLogs }))
    await phone.engine.syncNow()
    expect(cloud.data('kv', 'learningLanguage')).toMatchObject({ value: 'de' })
  })

  it('from a newer app is refused before the cloud is touched', async () => {
    await expect(restoreBackup(phone.library, phone.api, phone.files, { ...file(2), version: 3 })).rejects.toThrow('newer version of Lernzeit')
    expect(cloud.count('POST /api/sync/reset')).toBe(0)
  })
})

describe('before a restore', () => {
  const french: Deck = { id: 'fr', name: 'Mots', language: 'fr', newPerDay: 1, reviewsPerDay: 1, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 }

  it('names what of which language it would delete, also when only the cloud has it', async () => {
    await phone.engine.syncNow()
    await cloud.push([
      { tbl: 'decks', id: 'fr', data: french, updatedAt: 1, deleted: false },
      { tbl: 'cards', id: 'c1', data: { id: 'c1', deckId: 'fr' }, updatedAt: 1, deleted: false },
    ])
    expect(await restoreWarningFor(phone.library, file(1), phone.engine)).toBe('This backup has no French. 1 French card will be deleted for everyone.')
    expect(await restoreWarningFor(phone.library, file(2), phone.engine)).toBeUndefined()
  })

  it('still says so from what is here when the cloud cannot be reached, and refuses a file that is no backup', async () => {
    phone.library.put('decks', french)
    cloud.server.offline = true
    expect(await restoreWarningFor(phone.library, file(1), phone.engine)).toBe('This backup has no French. 1 French deck will be deleted for everyone.')
    await expect(restoreWarningFor(phone.library, {}, phone.engine)).rejects.toThrow('not a Lernzeit backup file')
  })
})

describe('the current Learning language and the resets', () => {
  it.each([['Reset my Progress', resetMyProgress], ['Delete all data', resetAllData]] as const)('%s keeps it, here, in the cloud and on another device', async (_name, reset) => {
    phone.library.put('kv', { key: 'settings', value: { pomodoroFocus: 40 } })
    setLearningLanguage(phone.library, 'fr')
    await phone.engine.syncNow()
    // A switch that has not gone up yet stays too.
    setLearningLanguage(phone.library, 'en')
    await reset(phone.library, phone.api)
    expect(saved(phone.library)).toBe('en')
    expect(phone.library.get('kv', 'settings')).toBeUndefined()
    await phone.engine.syncNow()

    const other = createPhone(cloud)
    await other.engine.syncNow()
    expect(saved(other.library)).toBe('en')
  })

  it.each([['Reset my Progress', resetMyProgress], ['Delete all data', resetAllData]] as const)('%s saves German for a User who never picked, unless another device did', async (_name, reset) => {
    await phone.engine.syncNow()
    await reset(phone.library, phone.api)
    expect(saved(phone.library)).toBe('de')

    await cloud.push([{ tbl: 'kv', id: 'learningLanguage', data: { key: 'learningLanguage', value: 'fr' }, updatedAt: 5, deleted: false }])
    await phone.engine.syncNow()
    expect(getLearningLanguage(phone.library)).toBe('fr')
  })
})

describe('a first sign-in with data on the phone', () => {
  const food = (id: string, language?: Deck['language']): Deck => ({ id, name: 'Food', language, newPerDay: 1, reviewsPerDay: 1, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 })

  it("keeps decks of one name in two languages apart, and the account's current Learning language wins once it has one", async () => {
    phone.library.put('decks', food('german'))
    setLearningLanguage(phone.library, 'fr')
    await phone.engine.syncNow()
    // The account had none: this phone's is used.
    expect(cloud.data('kv', 'learningLanguage')).toMatchObject({ value: 'fr' })

    const other = createPhone(cloud)
    other.library.put('decks', food('french', 'fr'))
    other.library.put('decks', food('german again', 'de'))
    setLearningLanguage(other.library, 'en')
    await other.engine.syncNow()
    expect(saved(other.library)).toBe('fr')
    expect(other.library.list<Deck>('decks').map((d) => d.id).sort()).toEqual(['french', 'german'])
  })
})
