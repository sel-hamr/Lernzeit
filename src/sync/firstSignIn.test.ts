import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSettings, LernzeitDB } from '@/db/db'
import { SYNC_TABLES, imageMeta } from '@lernzeit/core/sync'
import type { Card, CardReview, Deck, Direction, ReviewLog, StoredImage, Topic } from '@lernzeit/core/types'
import { signedIn } from '@/test/cloud'
import { SYNC_HEADERS, createTestServer, type TestServer } from '@/test/syncServer'
import { setFetch } from './api'
import { stopSync, syncNow } from './engine'
import { mergeIntoCloud, mergeSummaryText } from './firstSignIn'

let server: TestServer
let a: LernzeitDB
let b: LernzeitDB
let counter = 0

const topic = (id: string, name = 'German'): Topic => ({ id, name, color: 'sage', archived: false, order: 0, createdAt: 1 })
const deck = (id: string, topicId: string, name = 'Basics'): Deck =>
  ({ id, name, topicId, newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: true }, order: 0, createdAt: 1 }) as Deck
const card = (id: string, deckId: string, german: string, english: string): Card => ({ id, deckId, type: 'word', german, english, createdAt: 1 }) as Card
const review = (cardId: string, deckId: string, reps: number, lastReview: number, direction: Direction = 'enToDe'): CardReview => ({
  id: `${cardId}:${direction}`,
  cardId,
  deckId,
  direction,
  fsrs: { due: 0, stability: reps, difficulty: 5, elapsed_days: 0, scheduled_days: reps, learning_steps: 0, reps, lapses: 0, state: 2, last_review: lastReview },
  due: reps * 100,
  state: 2,
})
const logs = (prefix: string, cardId: string, deckId: string, n: number, direction: Direction = 'enToDe'): ReviewLog[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${prefix}${i}`, reviewId: `${cardId}:${direction}`, cardId, deckId, direction, rating: 3, prevState: 2, reviewedAt: i + 1, durationMs: 1000, day: '2026-11-21',
  }) as ReviewLog)
const image = (id: string, bytes = 'png bytes'): StoredImage => ({ id, blob: new Blob([bytes], { type: 'image/png' }), width: 40, height: 30, fit: 'cover' })

/** Every synced row of a database (images as their metadata), the outbox and `merged`. */
async function snapshot(database: LernzeitDB) {
  const tables: Record<string, unknown[]> = {}
  for (const tbl of SYNC_TABLES) {
    const rows = await database.table(tbl).toArray()
    tables[tbl] = tbl === 'images' ? (rows as StoredImage[]).map(imageMeta) : rows
  }
  return { tables, outbox: await database.outbox.toArray(), merged: (await database.meta.get('merged'))?.value }
}

const live = (tbl: string) => [...server.records.values()].filter((r) => r.tbl === tbl && !r.deleted)

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1_000)
  server = createTestServer()
  setFetch(server.fetch)
  a = new LernzeitDB(`merge-a-${counter}`)
  b = new LernzeitDB(`merge-b-${counter++}`)
  await Promise.all([signedIn(a, false), signedIn(b, false)])
})

afterEach(async () => {
  stopSync()
  vi.useRealTimers()
  setFetch()
  await Promise.all([a.delete(), b.delete()])
})

describe('mergeIntoCloud', () => {
  it('first browser uploads everything; the cloud then holds every record', async () => {
    await a.topics.put(topic('tA'))
    await a.decks.put(deck('dA', 'tA'))
    await a.cards.bulkPut([card('cA1', 'dA', 'Hund', 'dog'), card('cA2', 'dA', 'Katze', 'cat')])
    await a.images.put(image('i1'))
    await a.kv.put({ key: 'settings', value: { pomodoroFocus: 40 } })
    // A kv key that stays on this device is not uploaded.
    await a.kv.put({ key: 'tour', value: 'seen' })
    expect(await a.outbox.count()).toBeGreaterThan(0)

    const steps: string[] = []
    const summary = await mergeIntoCloud(a, (step) => steps.push(step))

    expect(summary).toEqual({ added: { topics: 1, decks: 1, cards: 2, images: 1, kv: 1 }, folded: {} })
    expect(steps.length).toBeGreaterThan(0)
    expect(live('topics').map((r) => r.id)).toEqual(['tA'])
    expect(live('decks').map((r) => r.id)).toEqual(['dA'])
    expect(live('cards').map((r) => r.id).sort()).toEqual(['cA1', 'cA2'])
    expect(server.record('images', 'i1')?.data).toEqual({ id: 'i1', width: 40, height: 30, fit: 'cover', type: 'image/png' })
    expect(await server.blobs.get('i1')?.text()).toBe('png bytes')
    expect(server.record('kv', 'settings')?.data).toEqual({ key: 'settings', value: { pomodoroFocus: 40 } })
    expect(server.record('kv', 'tour')).toBeUndefined()

    // The merge uploaded everything itself, so the outbox recorded before sign-in is cleared.
    expect(await a.outbox.count()).toBe(0)
    expect((await a.meta.get('merged'))?.value).toBe(true)
    expect((await a.meta.get('cursor'))?.value).toEqual(expect.any(String))
    // Local data is the cloud's, and this device's own kv rows stay.
    expect((await a.cards.toArray()).map((c) => c.id).sort()).toEqual(['cA1', 'cA2'])
    expect(await (await a.images.get('i1'))?.blob.text()).toBe('png bytes')
    expect((await a.kv.get('tour'))?.value).toBe('seen')
    // Nothing waits to go up again, so the next sync pushes nothing.
    expect(await syncNow(a)).toMatchObject({ pushed: 0 })
  })

  it('second browser with the same starter and its own German topic ends with one German topic and no duplicate decks or cards', async () => {
    await a.topics.put(topic('tA'))
    await a.decks.put(deck('dA', 'tA'))
    await a.cards.bulkPut([card('cA1', 'dA', 'Hund', 'dog'), card('cA2', 'dA', 'Katze', 'cat')])
    await mergeIntoCloud(a)

    await b.topics.put(topic('tB', ' german'))
    await b.decks.put(deck('dB', 'tB'))
    await b.cards.bulkPut([card('cB1', 'dB', 'Hund', 'dog'), card('cB2', 'dB', 'Katze', 'cat'), card('cB3', 'dB', 'Maus', 'mouse')])
    const summary = await mergeIntoCloud(b)

    expect(summary).toEqual({ added: { cards: 1 }, folded: { topics: 1, decks: 1, cards: 2 } })
    for (const database of [a, b]) {
      if (database === a) await syncNow(a)
      expect((await database.topics.toArray()).map((t) => t.id)).toEqual(['tA'])
      expect((await database.decks.toArray()).map((d) => d.id)).toEqual(['dA'])
      const cards = await database.cards.toArray()
      expect(cards.map((c) => c.german).sort()).toEqual(['Hund', 'Katze', 'Maus'])
      expect(cards.every((c) => c.deckId === 'dA')).toBe(true)
    }
    expect(live('topics')).toHaveLength(1)
    expect(live('decks')).toHaveLength(1)
    expect(live('cards')).toHaveLength(3)
    // Local ids that were folded away are never pushed as deletes.
    expect([...server.records.values()].filter((r) => r.deleted)).toEqual([])
    expect(await b.outbox.count()).toBe(0)
  })

  it('the browser that practised more keeps its review state on both browsers after both have synced', async () => {
    // A practised Hund once, but more recently; B practised it three times.
    await a.topics.put(topic('tA'))
    await a.decks.put(deck('dA', 'tA'))
    await a.cards.put(card('cA1', 'dA', 'Hund', 'dog'))
    await a.reviews.put(review('cA1', 'dA', 1, 9_000))
    await a.reviewLogs.bulkPut(logs('la', 'cA1', 'dA', 1))
    await mergeIntoCloud(a)
    expect(server.record('reviews', 'cA1:enToDe')?.updatedAt).toBe(9_000)

    await b.topics.put(topic('tB'))
    await b.decks.put(deck('dB', 'tB'))
    await b.cards.put(card('cB1', 'dB', 'Hund', 'dog'))
    await b.reviews.put(review('cB1', 'dB', 3, 5_000))
    await b.reviewLogs.bulkPut(logs('lb', 'cB1', 'dB', 3))
    await mergeIntoCloud(b)
    await syncNow(a)

    // B's review moved onto the cloud card and won although the cloud row was stamped later.
    const expected = { ...review('cA1', 'dA', 3, 5_000) }
    expect(server.record('reviews', 'cA1:enToDe')).toMatchObject({ data: expected, updatedAt: 9_000 })
    for (const database of [a, b]) {
      // A synced browser also has its own new review for the deck's other direction.
      expect(await database.reviews.get('cA1:enToDe')).toEqual(expected)
      const kept = await database.reviewLogs.toArray()
      expect(kept).toHaveLength(4)
      expect(kept.every((l) => l.cardId === 'cA1' && l.reviewId === 'cA1:enToDe')).toBe(true)
    }
  })

  it('a starter review practised here wins over the cloud’s same-id copy that was written later but never practised', async () => {
    // Another browser installed the starter later (same pack ids for decks, cards and so reviews) and synced it.
    vi.setSystemTime(50_000)
    await a.decks.put(deck('d1', 't1'))
    await a.cards.put(card('c1', 'd1', 'Hund', 'dog'))
    await a.reviews.put(review('c1', 'd1', 0, 0))
    await syncNow(a)
    expect(server.record('reviews', 'c1:enToDe')?.updatedAt).toBe(50_000)

    // This browser practised it five times, the last at 10 000: older than the cloud's row.
    await b.decks.put(deck('d1', 't1'))
    await b.cards.put(card('c1', 'd1', 'Hund', 'dog'))
    await b.reviews.put(review('c1', 'd1', 5, 10_000))
    await b.reviewLogs.bulkPut(logs('lb', 'c1', 'd1', 5))
    const summary = await mergeIntoCloud(b)

    const practised = review('c1', 'd1', 5, 10_000)
    expect(server.record('reviews', 'c1:enToDe')).toMatchObject({ data: practised, deleted: false })
    expect(await b.reviews.toArray()).toEqual([practised])
    expect(await b.reviewLogs.count()).toBe(5)
    expect(mergeSummaryText(summary)).toBe('Added this browser’s practice progress.')
    await syncNow(a)
    expect(await a.reviews.get('c1:enToDe')).toEqual(practised)
  })

  it('after a cloud reset, a first sign-in keeps the starter decks, cards, reviews and images here and in the cloud', async () => {
    await a.topics.put(topic('t1'))
    await a.decks.put(deck('d1', 't1'))
    await a.cards.put(card('c1', 'd1', 'Hund', 'dog'))
    await a.reviews.put(review('c1', 'd1', 1, 900))
    await a.images.put(image('i1'))
    await mergeIntoCloud(a)
    // The reset's tombstones are newer than anything this browser stamps from its records.
    vi.setSystemTime(60_000)
    server.reset()

    await b.topics.put(topic('t1'))
    await b.decks.put(deck('d1', 't1'))
    await b.cards.put(card('c1', 'd1', 'Hund', 'dog'))
    await b.reviews.put(review('c1', 'd1', 2, 5_000))
    await b.images.put(image('i1'))
    const summary = await mergeIntoCloud(b)

    expect(live('topics').map((r) => r.id)).toEqual(['t1'])
    expect(live('decks').map((r) => r.id)).toEqual(['d1'])
    expect(live('cards').map((r) => r.id)).toEqual(['c1'])
    expect(live('reviews').map((r) => r.data)).toEqual([review('c1', 'd1', 2, 5_000)])
    expect(live('images').map((r) => r.id)).toEqual(['i1'])
    expect(await server.blobs.get('i1')?.text()).toBe('png bytes')
    expect((await b.decks.toArray()).map((d) => d.id)).toEqual(['d1'])
    expect((await b.cards.toArray()).map((c) => c.id)).toEqual(['c1'])
    expect(await b.reviews.toArray()).toEqual([review('c1', 'd1', 2, 5_000)])
    expect(await (await b.images.get('i1'))?.blob.text()).toBe('png bytes')
    expect(summary.added).toMatchObject({ topics: 1, decks: 1, cards: 1, images: 1, reviews: 1 })
    expect(await b.outbox.count()).toBe(0)
  })

  it('a row the cloud did not keep is kept here and queued again, not dropped', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await a.decks.put(deck('d1', 't1'))
    await a.cards.put(card('c1', 'd1', 'Hund', 'dog'))
    // The push answers as if stored, but nothing reaches the cloud.
    server.beforeRequest = (method, path) => (method === 'POST' && path === '/api/sync/push' ? Response.json({ applied: 0 }) : undefined)
    const summary = await mergeIntoCloud(a)

    expect(live('cards')).toEqual([])
    expect((await a.cards.toArray()).map((c) => c.id)).toEqual(['c1'])
    expect((await a.decks.toArray()).map((d) => d.id)).toEqual(['d1'])
    expect((await a.outbox.toArray()).map((e) => `${e.tbl}/${e.id}`).sort()).toEqual(['cards/c1', 'decks/d1'])
    expect(warn).toHaveBeenCalled()
    // Nothing is said to be added that the cloud does not hold.
    expect(summary.added).toEqual({})

    server.beforeRequest = undefined
    await syncNow(a)
    expect(live('cards').map((r) => r.id)).toEqual(['c1'])
    warn.mockRestore()
  })

  it('the summary counts only what the cloud kept', async () => {
    await a.cards.bulkPut([card('c1', 'd1', 'Hund', 'dog'), card('c2', 'd1', 'Maus', 'mouse')])
    // Another device writes c2 while this merge uploads, later than this browser's copy.
    let raced = false
    server.beforeRequest = async (method, path) => {
      if (raced || method !== 'POST' || path !== '/api/sync/push') return
      raced = true
      const changes = [{ tbl: 'cards', id: 'c2', data: card('c2', 'd1', 'Maus', 'the mouse'), updatedAt: 99_000, deleted: false }]
      await server.fetch('/api/sync/push', { method: 'POST', headers: { 'Content-Type': 'application/json', ...SYNC_HEADERS }, body: JSON.stringify({ changes }) })
    }
    const summary = await mergeIntoCloud(a)
    expect(summary.added).toEqual({ cards: 1 })
    expect((await a.cards.get('c2'))?.english).toBe('the mouse')
  })

  it("keeps decks of one name in two Learning languages apart, and the account's current one wins once it has one", async () => {
    await a.topics.put(topic('tA'))
    await a.decks.bulkPut([deck('dA', 'tA'), { ...deck('dA-fr', 'tA'), language: 'fr' }])
    await a.cards.put(card('cA', 'dA', 'Restaurant', 'restaurant'))
    await a.kv.put({ key: 'learningLanguage', value: 'fr' })
    await mergeIntoCloud(a)
    // The account had none: this browser's is used.
    expect(server.record('kv', 'learningLanguage')).toMatchObject({ data: { value: 'fr' } })

    await b.topics.put(topic('tB'))
    await b.decks.put({ ...deck('dB', 'tB'), language: 'en' })
    await b.cards.put(card('cB', 'dB', 'Restaurant', 'restaurant'))
    await b.kv.put({ key: 'learningLanguage', value: 'en' })
    vi.setSystemTime(2_000)
    await mergeIntoCloud(b)
    expect((await b.kv.get('learningLanguage'))?.value).toBe('fr')
    expect((await b.decks.toArray()).map((d) => [d.id, d.language]).sort()).toEqual([['dA', undefined], ['dA-fr', 'fr'], ['dB', 'en']])
    expect(live('cards').map((r) => r.id).sort()).toEqual(['cA', 'cB'])
  })

  it('a failure while pushing leaves local data unchanged and merged unset', async () => {
    await a.topics.put(topic('tA'))
    await a.decks.put(deck('dA', 'tA'))
    await a.cards.put(card('cA1', 'dA', 'Hund', 'dog'))
    await a.images.put(image('i1'))
    const before = await snapshot(a)

    server.beforeRequest = (method, path) => {
      if (method === 'POST' && path === '/api/sync/push') return new Response(JSON.stringify({ error: 'D1 is down' }), { status: 500 })
    }
    await expect(mergeIntoCloud(a)).rejects.toThrow('D1 is down')

    expect(await snapshot(a)).toEqual(before)
    expect(before.merged).toBeUndefined()
    expect(await a.meta.get('cursor')).toBeUndefined()

    // Trying again works.
    server.beforeRequest = undefined
    await mergeIntoCloud(a)
    expect((await a.meta.get('merged'))?.value).toBe(true)
    expect(live('cards')).toHaveLength(1)
  })

  it('images: a local image already in the cloud is not uploaded again', async () => {
    await a.images.put(image('i1'))
    await mergeIntoCloud(a)
    expect(server.requests.filter((r) => r === 'PUT /api/images/i1')).toHaveLength(1)

    await b.images.bulkPut([image('i1'), image('i2', 'other bytes')])
    server.requests.length = 0
    await mergeIntoCloud(b)
    expect(server.requests).not.toContain('PUT /api/images/i1')
    expect(server.requests).toContain('PUT /api/images/i2')
    // B had the bytes of i1 already, so none were downloaded either.
    expect(server.requests.some((r) => r.startsWith('GET /api/images/'))).toBe(false)
    expect((await b.images.toArray()).map((i) => i.id).sort()).toEqual(['i1', 'i2'])

    // A gets i2 with its bytes on its next sync.
    await syncNow(a)
    expect(await (await a.images.get('i2'))?.blob.text()).toBe('other bytes')
  })

  it('an image only the cloud has is downloaded during the merge', async () => {
    await a.images.put(image('i1'))
    await mergeIntoCloud(a)
    await mergeIntoCloud(b)
    expect(server.requests).toContain('GET /api/images/i1')
    expect(await (await b.images.get('i1'))?.blob.text()).toBe('png bytes')
  })

  it('an image whose bytes the cloud lost is noted with its record, so a later start can fetch it again', async () => {
    await a.images.put(image('i1'))
    await mergeIntoCloud(a)
    server.blobs.delete('i1')
    await mergeIntoCloud(b)
    expect(await b.images.get('i1')).toBeUndefined()
    expect((await b.meta.get('missingImages'))?.value).toEqual([imageMeta(image('i1'))])
  })

  it("moves this browser's device settings out of the shared settings before merging", async () => {
    await a.kv.put({ key: 'settings', value: { pomodoroFocus: 40, theme: 'light', remindersEnabled: true } })
    await mergeIntoCloud(a)
    expect(server.record('kv', 'settings')?.data).toEqual({ key: 'settings', value: { pomodoroFocus: 40 } })
    expect((await a.kv.get('deviceSettings'))?.value).toEqual({ theme: 'light', remindersEnabled: true })

    // An old install keeps everything in `settings`; the cloud's settings replace it, but its theme, voice and reminders stay.
    await b.kv.put({ key: 'settings', value: { pomodoroFocus: 50, theme: 'dark', speechRate: 1.1, reminderTimes: ['07:00'] } })
    await b.kv.put({ key: 'deviceSettings', value: { speechRate: 0.8 } })
    await mergeIntoCloud(b)
    const settings = await getSettings(b)
    expect(settings).toMatchObject({ pomodoroFocus: 40, theme: 'dark', speechRate: 0.8, reminderTimes: ['07:00'] })
    expect((await b.kv.get('settings'))?.value).toEqual({ pomodoroFocus: 40 })
    expect(server.record('kv', 'settings')?.data).toEqual({ key: 'settings', value: { pomodoroFocus: 40 } })
  })

  it('a record the cloud refuses stays here, waiting in the outbox as stuck, and the rest still merges', async () => {
    await a.cards.bulkPut([card('c1', 'd1', 'Hund', 'dog'), card('c2', 'd1', 'Katze', 'cat')])
    server.refuseChange = (change) => (change.id === 'c2' ? 'is too large.' : undefined)
    await mergeIntoCloud(a)

    expect(live('cards').map((r) => r.id)).toEqual(['c1'])
    expect((await a.cards.toArray()).map((c) => c.id).sort()).toEqual(['c1', 'c2'])
    expect(await a.outbox.toArray()).toEqual([{ tbl: 'cards', id: 'c2', at: 1_000, stuck: expect.stringContaining('is too large.') }])
    expect((await a.meta.get('merged'))?.value).toBe(true)
  })
})

describe('mergeIntoCloud as a Normal user', () => {
  /** The cloud's Library, as an Admin's browser put it there: the starter's German deck with Hund and Katze, and a picture. */
  async function adminLibrary() {
    await a.topics.put(topic('tA'))
    await a.decks.put(deck('dA', 'tA'))
    await a.cards.bulkPut([card('cA1', 'dA', 'Hund', 'dog'), { ...card('cA2', 'dA', 'Katze', 'cat'), imageId: 'iA' }])
    await a.images.put(image('iA'))
    await mergeIntoCloud(a)
  }

  /** Browser b signed in as a Normal user, as signIn keeps the account. */
  async function normalUser() {
    server.role = 'normal'
    await b.meta.put({ key: 'account', value: { email: server.email, role: 'normal' } })
  }

  it("merges this browser's Progress and uploads none of its Library", async () => {
    await adminLibrary()
    await normalUser()
    // b has its own copy of the starter deck, practised, plus a card and a picture of its own.
    await b.topics.put(topic('tB', 'German'))
    await b.decks.put(deck('dB', 'tB'))
    await b.cards.bulkPut([card('cB1', 'dB', 'Hund', 'dog'), { ...card('cB3', 'dB', 'Maus', 'mouse'), imageId: 'iB' }])
    await b.images.put(image('iB', 'mouse bytes'))
    await b.reviews.put(review('cB1', 'dB', 3, 500))
    await b.reviewLogs.bulkPut(logs('l', 'cB1', 'dB', 3))
    await b.tasks.put({ id: 'task1', title: 'Read a story', priority: 'medium', status: 'todo', order: 0, createdAt: 1 })

    const summary = await mergeIntoCloud(b)

    // Nothing was refused: no Library change went up.
    expect(server.statuses).not.toContain(403)
    expect(live('cards').map((r) => r.id).sort()).toEqual(['cA1', 'cA2'])
    expect(live('decks').map((r) => r.id)).toEqual(['dA'])
    expect(live('topics').map((r) => r.id)).toEqual(['tA'])
    expect(live('images').map((r) => r.id)).toEqual(['iA'])
    expect(server.blobs.has('iB')).toBe(false)
    // The Progress went up, on the cloud's copy of the starter card.
    expect(live('reviews').map((r) => r.id)).toEqual(['cA1:enToDe'])
    expect(live('reviewLogs')).toHaveLength(3)
    expect(live('reviewLogs').every((r) => (r.data as ReviewLog).cardId === 'cA1')).toBe(true)
    expect(live('tasks').map((r) => r.id)).toEqual(['task1'])
    expect(summary.added).toEqual({ reviews: 1, reviewLogs: 3, tasks: 1 })
    expect(summary.folded).toMatchObject({ topics: 1, decks: 1, cards: 1 })
  })

  it("drops the Library items only this browser has, so it ends with the cloud's Library", async () => {
    await adminLibrary()
    await normalUser()
    await b.topics.put(topic('tB', 'German'))
    await b.decks.put(deck('dB', 'tB'))
    await b.decks.put(deck('dMine', 'tB', 'My words'))
    await b.cards.bulkPut([card('cB1', 'dB', 'Hund', 'dog'), { ...card('cB3', 'dMine', 'Maus', 'mouse'), imageId: 'iB' }])
    await b.images.put(image('iB', 'mouse bytes'))
    await b.stories.put({ id: 's1', title: 'Mein Tag', text: 'Ich lerne.', tags: [], createdAt: 1, updatedAt: 1 })
    await b.tasks.put({ id: 'task1', title: 'Read a story', priority: 'medium', status: 'todo', order: 0, createdAt: 1 })

    await mergeIntoCloud(b)

    expect((await b.topics.toArray()).map((t) => t.id)).toEqual(['tA'])
    expect((await b.decks.toArray()).map((d) => d.id)).toEqual(['dA'])
    expect((await b.cards.toArray()).map((c) => c.id).sort()).toEqual(['cA1', 'cA2'])
    expect((await b.images.toArray()).map((i) => i.id)).toEqual(['iA'])
    expect(await b.stories.count()).toBe(0)
    expect((await b.tasks.toArray()).map((t) => t.id)).toEqual(['task1'])
    // Nothing waits to go up, and nothing is stuck.
    expect(await b.outbox.count()).toBe(0)
    expect((await b.meta.get('merged'))?.value).toBe(true)
  })
})

describe('mergeSummaryText', () => {
  it('says what was added and folded', () => {
    expect(mergeSummaryText({ added: { cards: 214, stories: 12, reviews: 300 }, folded: { cards: 898, decks: 3, topics: 1 } })).toBe(
      'Added 214 cards and 12 stories. Folded 898 duplicate cards, 3 decks and 1 topic from the starter.',
    )
    expect(mergeSummaryText({ added: { reviews: 3, reviewLogs: 9 }, folded: {} })).toBe('Added this browser’s practice progress.')
    expect(mergeSummaryText({ added: { kv: 2 }, folded: {} })).toBe('Added this browser’s settings.')
    expect(mergeSummaryText({ added: { drillStats: 1, kv: 1 }, folded: {} })).toBe('Added this browser’s practice progress and settings.')
    expect(mergeSummaryText({ added: {}, folded: {} })).toBe('Your cloud had everything this browser has.')
  })

  it('counts Sentences, and their seen counts as practice progress', () => {
    expect(mergeSummaryText({ added: { stories: 2, sentences: 3, sentenceStudy: 3, questions: 1 }, folded: {} })).toBe('Added 2 stories, 3 sentences and 1 question.')
    expect(mergeSummaryText({ added: { sentences: 1 }, folded: {} })).toBe('Added 1 sentence.')
    expect(mergeSummaryText({ added: { sentenceStudy: 2 }, folded: {} })).toBe('Added this browser’s practice progress.')
  })
})
