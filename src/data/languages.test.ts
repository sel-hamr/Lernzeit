import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getSettings, KV_KEYS, LernzeitDB } from '@/db/db'
import { signedIn } from '@/test/cloud'
import { markLegacyLevels, updateStarterData } from './languages'

let database: LernzeitDB
let counter = 0

beforeEach(() => {
  database = new LernzeitDB(`languages-test-${counter++}`)
})

afterEach(async () => {
  await database.delete()
})

describe('a new install', () => {
  it('starts empty: the updates for installs from before packs leave it alone', async () => {
    await updateStarterData(database)
    for (const table of [database.topics, database.decks, database.cards, database.stories, database.questions, database.grammarTopics]) expect(await table.count()).toBe(0)
    expect((await getSettings(database)).levels).toEqual([])
  })
})

describe('an install from before packs', () => {
  it('gets every level once, as it had them', async () => {
    await database.kv.bulkPut([
      { key: KV_KEYS.seeded, value: 1 },
      { key: KV_KEYS.settings, value: { theme: 'dark' } },
    ])
    await markLegacyLevels(database)
    expect(await getSettings(database)).toMatchObject({ levels: ['A1', 'A2', 'B1'], theme: 'dark' })
    // Levels you have since chosen stay.
    await database.kv.put({ key: KV_KEYS.settings, value: { levels: ['A1'] } })
    await markLegacyLevels(database)
    expect((await getSettings(database)).levels).toEqual(['A1'])
  })

  it('leaves new installs alone', async () => {
    await markLegacyLevels(database)
    expect((await getSettings(database)).levels).toEqual([])
  })

  it('is left alone once signed in: the cloud Library is the one to follow', async () => {
    await signedIn(database)
    await database.kv.put({ key: KV_KEYS.seeded, value: 1 })
    await updateStarterData(database)
    expect(await database.grammarTopics.count()).toBe(0)
    expect((await getSettings(database)).levels).toEqual([])
  })
})
