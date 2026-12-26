/*
 * Private topics through the cloud: a Normal user, Sam, on two browsers (`sam` and `laptop`) and an
 * Admin on a third. A Private topic is Sam's Progress: it reaches Sam's browsers only, shows next to
 * the Library's Topics, and Sam may make, rename and delete it.
 */
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LernzeitDB } from '@/db/db'
import { signedIn } from '@/test/cloud'
import { createTestServer, type TestServer } from '@/test/syncServer'
import { createPrivateTopic, createTopic, deleteTopic, logManualSession, readTopics, updateTopic } from '@/data/topics'
import { uniformGoals } from '@lernzeit/core/goals'
import { setFetch } from './api'
import { syncNow } from './engine'

let server: TestServer
let admin: LernzeitDB
let sam: LernzeitDB
let laptop: LernzeitDB
let counter = 0

/** Syncs `database` as the User who uses it. */
async function sync(database: LernzeitDB) {
  if (database === admin) server.signInAs('owner', 'admin')
  else server.signInAs('sam', 'normal')
  await syncNow(database)
}

const names = async (database: LernzeitDB) => (await readTopics(database)).map((t) => (t.private ? `${t.name} (private)` : t.name))

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-01T12:00:00').getTime())
  server = createTestServer()
  setFetch(server.fetch)
  admin = new LernzeitDB(`private-admin-${counter}`)
  sam = new LernzeitDB(`private-sam-${counter}`)
  laptop = new LernzeitDB(`private-laptop-${counter++}`)
  await Promise.all([signedIn(admin), signedIn(sam), signedIn(laptop)])
  await createTopic({ name: 'Deutsch', color: 'blue', goals: uniformGoals(30) }, admin)
  await sync(admin)
  await sync(sam)
  await sync(laptop)
})

afterEach(async () => {
  vi.useRealTimers()
  setFetch()
  await Promise.all([admin.delete(), sam.delete(), laptop.delete()])
})

describe('Private topics', () => {
  it("a Normal user's Private topic reaches their other browser, next to the Library's Topics, and no other User", async () => {
    await createPrivateTopic({ name: 'Gym', color: 'clay', goals: uniformGoals(20) }, sam)
    await sync(sam)
    await sync(laptop)
    await sync(admin)

    expect(await names(sam)).toEqual(['Deutsch', 'Gym (private)'])
    expect(await names(laptop)).toEqual(['Deutsch', 'Gym (private)'])
    expect((await readTopics(laptop)).find((t) => t.name === 'Gym')?.goalMinutes).toEqual(uniformGoals(20))
    expect(await names(admin)).toEqual(['Deutsch'])
    // It is Progress, not a Library change, so the Normal user's push was taken.
    expect(await sam.outbox.count()).toBe(0)
  })

  it('a Normal user renames and deletes their Private topic on every browser of theirs', async () => {
    const gym = await createPrivateTopic({ name: 'Gym', color: 'clay', goals: uniformGoals(20) }, sam)
    await sync(sam)
    await sync(laptop)

    await updateTopic(gym.id, { name: 'Fitness', color: 'teal' }, laptop)
    await sync(laptop)
    await sync(sam)
    expect(await readTopics(sam)).toMatchObject([{ name: 'Deutsch' }, { name: 'Fitness', color: 'teal', private: true }])

    await deleteTopic(gym.id, sam)
    await sync(sam)
    await sync(laptop)
    expect(await names(laptop)).toEqual(['Deutsch'])
    expect(await sam.outbox.count()).toBe(0)
    expect(await laptop.outbox.count()).toBe(0)
  })

  it('an Admin makes a Private topic too, which stays out of the Library', async () => {
    await createPrivateTopic({ name: 'Chess', color: 'stone', goals: uniformGoals(15) }, admin)
    await sync(admin)
    await sync(sam)
    expect(await names(admin)).toEqual(['Deutsch', 'Chess (private)'])
    expect(await names(sam)).toEqual(['Deutsch'])
    expect(await admin.topics.count()).toBe(1)
  })

  it('study time logged against a Private topic shows on the other browser', async () => {
    const gym = await createPrivateTopic({ name: 'Gym', color: 'clay', goals: uniformGoals(20) }, sam)
    await logManualSession({ topicId: gym.id, start: Date.now() - 25 * 60_000, minutes: 25 }, sam)
    await sync(sam)
    await sync(laptop)
    await sync(admin)

    expect((await laptop.sessions.toArray()).map((s) => [s.topicId, s.minutes])).toEqual([[gym.id, 25]])
    expect(await admin.sessions.count()).toBe(0)
  })
})
