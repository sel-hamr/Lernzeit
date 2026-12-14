/*
 * The browser's database at version 13, which adds the Sentence tables. A build from before them
 * dropped the Sentences it pulled but still moved its pull cursor past them, so the upgrade forgets
 * the cursor: the next sync downloads every record again once, and nothing waiting to sync is lost.
 */
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { LernzeitDB } from './db'

const NAME = 'sentences-upgrade'

afterEach(async () => {
  await Dexie.delete(NAME)
})

/** A browser on version 12, signed in and merged, with a pull cursor and a change waiting to sync. */
async function version12Browser() {
  const old = new Dexie(NAME)
  old.version(12).stores({ meta: 'key', outbox: '[tbl+id]', tasks: 'id, status, order, dueDate, topicId' })
  await old.open()
  await old.table('meta').bulkPut([
    { key: 'cursor', value: '1700000000000:42' },
    { key: 'merged', value: true },
  ])
  await old.table('tasks').put({ id: 't1', title: 'Lernen', status: 'todo', priority: 'medium', order: 0, createdAt: 1 })
  await old.table('outbox').put({ tbl: 'tasks', id: 't1', at: 5 })
  old.close()
}

describe('the version 13 upgrade', () => {
  it('adds the Sentence tables and forgets only the pull cursor', async () => {
    await version12Browser()

    const database = new LernzeitDB(NAME)
    await database.open()
    try {
      expect(database.verno).toBe(13)
      expect(await database.sentences.count()).toBe(0)
      expect(await database.sentenceStudy.count()).toBe(0)
      expect(await database.meta.get('cursor')).toBeUndefined()
      expect(await database.meta.get('merged')).toEqual({ key: 'merged', value: true })
      expect(await database.outbox.toArray()).toEqual([{ tbl: 'tasks', id: 't1', at: 5 }])
      expect(await database.tasks.get('t1')).toMatchObject({ title: 'Lernen' })
    } finally {
      database.close()
    }
  })
})
