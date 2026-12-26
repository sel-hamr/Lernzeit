import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSettings, LernzeitDB } from '@/db/db'
import { resetAllData, restoreBackup, type Backup } from '@/data/io'
import { signedIn } from '@/test/cloud'
import { getLearningLanguage, setLearningLanguage } from '@/data/learningLanguage'
import { getDeviceId } from './device'
import type { Card, Deck, Doc } from '@lernzeit/core/types'
import { createTestServer, SYNC_HEADERS, type TestServer } from '@/test/syncServer'
import { OfflineError, SignedOutError, UpdateNeededError, setFetch } from './api'
import { startSync, stopSync, syncNow } from './engine'
import { getSyncStatus, stuckChanges } from './status'

let server: TestServer
let a: LernzeitDB
let b: LernzeitDB
let counter = 0

const card = (id: string, german = 'Hund'): Card => ({ id, deckId: 'd1', type: 'word', english: 'dog', german, createdAt: 1 }) as Card
const cursorOf = async (database: LernzeitDB) => (await database.meta.get('cursor'))?.value

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1_000)
  server = createTestServer()
  setFetch(server.fetch)
  a = new LernzeitDB(`engine-a-${counter}`)
  b = new LernzeitDB(`engine-b-${counter++}`)
  await Promise.all([signedIn(a), signedIn(b)])
})

afterEach(async () => {
  stopSync()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  setFetch()
  await Promise.all([a.delete(), b.delete()])
})

describe('syncNow', () => {
  it('a local card reaches the server and a second database pulls it', async () => {
    await a.cards.put(card('c1'))
    expect(await syncNow(a)).toEqual({ pushed: 1, pulled: 1 })
    expect(server.record('cards', 'c1')).toMatchObject({ data: card('c1'), updatedAt: 1_000, deleted: false })
    expect(await a.outbox.count()).toBe(0)

    expect(await syncNow(b)).toEqual({ pushed: 0, pulled: 1 })
    expect(await b.cards.get('c1')).toEqual(card('c1'))
    // What was pulled is not pushed back.
    expect(await b.outbox.count()).toBe(0)
    expect(getSyncStatus()).toMatchObject({ state: 'idle', lastSyncedAt: 1_000 })
  })

  it('the current Learning language is German until one is picked, and the pick reaches the other database', async () => {
    expect(await getLearningLanguage(a)).toBe('de')
    await setLearningLanguage('fr', a)
    expect(await getLearningLanguage(a)).toBe('fr')
    await syncNow(a)
    expect(server.record('kv', 'learningLanguage')).toMatchObject({ data: { key: 'learningLanguage', value: 'fr' }, deleted: false })
    await syncNow(b)
    expect(await getLearningLanguage(b)).toBe('fr')
    // Picking the language you are in changes nothing.
    vi.setSystemTime(2_000)
    await setLearningLanguage('fr', b)
    expect(await b.outbox.count()).toBe(0)
  })

  it('a delete reaches the other database', async () => {
    await a.cards.put(card('c1'))
    await syncNow(a)
    await syncNow(b)
    vi.setSystemTime(2_000)
    await a.cards.delete('c1')
    await syncNow(a)
    expect(server.record('cards', 'c1')).toMatchObject({ data: null, deleted: true, updatedAt: 2_000 })
    await syncNow(b)
    expect(await b.cards.get('c1')).toBeUndefined()
    expect(await b.outbox.count()).toBe(0)
  })

  it('an edit made during an in-flight push stays in the outbox and is pushed next', async () => {
    await a.cards.put(card('c1', 'Hund'))
    server.beforeRequest = async (method, path) => {
      if (method !== 'POST' || path !== '/api/sync/push') return
      server.beforeRequest = undefined
      vi.setSystemTime(2_000)
      await a.cards.put(card('c1', 'Katze'))
    }
    await syncNow(a)
    // The push carried the first version; the edit stays, and the echo of the push did not undo it.
    expect(server.record('cards', 'c1')).toMatchObject({ data: card('c1', 'Hund'), updatedAt: 1_000 })
    expect(await a.outbox.toArray()).toEqual([{ tbl: 'cards', id: 'c1', at: 2_000 }])
    expect((await a.cards.get('c1'))?.german).toBe('Katze')

    await syncNow(a)
    expect(server.record('cards', 'c1')).toMatchObject({ data: card('c1', 'Katze'), updatedAt: 2_000 })
    expect(await a.outbox.count()).toBe(0)
    await syncNow(b)
    expect((await b.cards.get('c1'))?.german).toBe('Katze')
  })

  it('a pulled change older than a pending local edit is skipped, and the local edit wins on the server', async () => {
    await a.cards.put(card('c1', 'Hund'))
    await syncNow(a)
    await syncNow(b)

    vi.setSystemTime(2_000)
    await a.cards.put(card('c1', 'Katze'))
    await syncNow(a)

    // B edits the card while its own sync is under way, after A's older edit reached the server.
    vi.setSystemTime(2_500)
    await b.cards.put(card('c2'))
    server.beforeRequest = async (method, path) => {
      if (method !== 'POST' || path !== '/api/sync/push') return
      server.beforeRequest = undefined
      vi.setSystemTime(3_000)
      await b.cards.put(card('c1', 'Maus'))
    }
    await syncNow(b)
    expect((await b.cards.get('c1'))?.german).toBe('Maus')
    expect(await b.outbox.get(['cards', 'c1'])).toEqual({ tbl: 'cards', id: 'c1', at: 3_000 })

    await syncNow(b)
    expect(server.record('cards', 'c1')).toMatchObject({ data: card('c1', 'Maus'), updatedAt: 3_000 })
    await syncNow(a)
    expect((await a.cards.get('c1'))?.german).toBe('Maus')
  })

  it('an edit the cloud ignored takes the version that won, once the cloud numbers it again', async () => {
    await a.cards.put(card('c1', 'Hund'))
    await syncNow(a)
    await syncNow(b)
    // B edited it before A did, and is only online now.
    await b.cards.put(card('c1', 'Katze'))
    await b.outbox.put({ tbl: 'cards', id: 'c1', at: 500 })
    setFetch(async (input, init) => {
      const response = await server.fetch(input, init)
      // As the Worker does for a change that lost (worker/src/changes.ts RENUMBER_WINNERS): the winner gets a new seq.
      if (String(input).endsWith('/sync/push')) {
        const changes = [{ tbl: 'cards', id: 'c1', data: card('c1', 'Hund'), updatedAt: 1_000, deleted: false }]
        await server.fetch(input, { ...init, body: JSON.stringify({ changes }) })
      }
      return response
    })
    await syncNow(b)
    expect((await b.cards.get('c1'))?.german).toBe('Hund')
    expect(server.record('cards', 'c1')?.data).toEqual(card('c1', 'Hund'))
    expect(await b.outbox.count()).toBe(0)
  })

  it('an edit made on a device whose clock is behind comes after what it already pulled', async () => {
    await a.cards.put(card('c1', 'Hund'))
    await syncNow(a)
    await syncNow(b)
    vi.setSystemTime(500)
    await b.cards.put(card('c1', 'Katze'))
    await syncNow(b)
    expect((await b.cards.get('c1'))?.german).toBe('Katze')
    expect(server.record('cards', 'c1')).toMatchObject({ data: card('c1', 'Katze'), updatedAt: 1_001 })
    vi.setSystemTime(2_000)
    await syncNow(a)
    expect((await a.cards.get('c1'))?.german).toBe('Katze')
  })

  it('a far-ahead time kept from an earlier pull does not date later edits, and a pending edit dated by it settles', async () => {
    const FAR = Date.UTC(2090, 0, 1)
    vi.setSystemTime(10_000)
    await a.meta.put({ key: 'newestPulled', value: FAR })
    await a.cards.put(card('c1', 'Hund'))
    expect((await a.outbox.get(['cards', 'c1']))?.at).toBe(10_000)

    // The Worker brings times back to its own, going up and coming down.
    const latest = () => Date.now() + 5_000
    setFetch(async (input, init) => {
      const pushing = String(input).endsWith('/sync/push')
      const body = pushing ? JSON.parse(String(init?.body), (key, value) => (key === 'updatedAt' ? Math.min(value as number, latest()) : value)) : undefined
      const response = await server.fetch(input, pushing ? { ...init, body: JSON.stringify(body) } : init)
      if (!String(input).includes('/sync/pull')) return response
      return Response.json(JSON.parse(await response.text(), (key, value) => (key === 'updatedAt' ? Math.min(value as number, latest()) : value)), { status: response.status })
    })
    await a.outbox.put({ tbl: 'cards', id: 'c1', at: FAR })
    expect((await syncNow(a)).pushed).toBe(1)
    expect(await a.outbox.count()).toBe(0)
    expect(await syncNow(a)).toEqual({ pushed: 0, pulled: 0 })
    await a.cards.put(card('c2'))
    expect((await a.outbox.get(['cards', 'c2']))?.at).toBeLessThanOrEqual(latest() + 1)
  })

  it('a pending local edit older than a pulled change gives way on both sides', async () => {
    await a.cards.put(card('c1', 'Hund'))
    await syncNow(a)
    await syncNow(b)
    vi.setSystemTime(1_500)
    await b.cards.put(card('c1', 'Maus'))
    vi.setSystemTime(2_000)
    await a.cards.put(card('c1', 'Katze'))
    await syncNow(a)

    await syncNow(b)
    expect(server.record('cards', 'c1')).toMatchObject({ data: card('c1', 'Katze'), updatedAt: 2_000 })
    expect((await b.cards.get('c1'))?.german).toBe('Katze')
    expect(await b.outbox.count()).toBe(0)
  })

  it('an image is uploaded before its record and downloaded before it is applied', async () => {
    await a.images.put({ id: 'i1', blob: new Blob(['png bytes'], { type: 'image/png' }), width: 40, height: 30, fit: 'cover' })
    await syncNow(a)
    expect(server.requests.indexOf('PUT /api/images/i1')).toBeGreaterThanOrEqual(0)
    expect(server.requests.indexOf('PUT /api/images/i1')).toBeLessThan(server.requests.indexOf('POST /api/sync/push'))
    expect(server.record('images', 'i1')?.data).toEqual({ id: 'i1', width: 40, height: 30, fit: 'cover', type: 'image/png' })
    // A already has the bytes, so the echo of its push downloads nothing.
    expect(server.requests).not.toContain('GET /api/images/i1')

    await syncNow(b)
    expect(server.requests.filter((r) => r === 'GET /api/images/i1')).toHaveLength(1)
    const image = await b.images.get('i1')
    expect(image).toMatchObject({ id: 'i1', width: 40, height: 30, fit: 'cover' })
    expect(image?.blob.type).toBe('image/png')
    expect(await image?.blob.text()).toBe('png bytes')
  })

  it('image bytes missing on the server (404) skip that image, move the cursor and note its id', async () => {
    await a.images.put({ id: 'i1', blob: new Blob(['png bytes'], { type: 'image/png' }), width: 40, height: 30, fit: 'cover' })
    await a.cards.put(card('c1'))
    await syncNow(a)
    server.blobs.delete('i1')

    expect(await syncNow(b)).toEqual({ pushed: 0, pulled: 1 })
    expect(await b.cards.get('c1')).toBeDefined()
    expect(await b.images.get('i1')).toBeUndefined()
    expect(await b.meta.get('missingImages')).toEqual({ key: 'missingImages', value: [{ id: 'i1', width: 40, height: 30, fit: 'cover', type: 'image/png' }] })
    expect(await cursorOf(b)).toBe((await server.fetch('/api/sync/pull?cursor=', { headers: SYNC_HEADERS }).then((r) => r.json())).cursor)
    expect(getSyncStatus().state).toBe('idle')
    // Pulled again later, with its bytes back, it is applied and no longer missing.
    vi.setSystemTime(2_000)
    await a.images.update('i1', { fit: 'contain' })
    await syncNow(a)
    await syncNow(b)
    expect(await b.images.get('i1')).toMatchObject({ fit: 'contain' })
    expect((await b.meta.get('missingImages'))?.value).toEqual([])
  })

  it('a failed image download (5xx) leaves the cursor unchanged', async () => {
    await a.cards.put(card('c0'))
    await syncNow(a)
    await syncNow(b)
    const cursor = await cursorOf(b)
    expect(cursor).toBeTruthy()

    await a.images.put({ id: 'i1', blob: new Blob(['png bytes'], { type: 'image/png' }), width: 40, height: 30, fit: 'cover' })
    await a.cards.put(card('c1'))
    await syncNow(a)
    server.beforeRequest = (_method, path) => (path === '/api/images/i1' ? new Response('{"error":"D1 is down"}', { status: 503 }) : undefined)

    await expect(syncNow(b)).rejects.toThrow('D1 is down')
    expect(await cursorOf(b)).toBe(cursor)
    expect(await b.images.get('i1')).toBeUndefined()
    expect(await b.cards.get('c1')).toBeUndefined()
    expect(await b.meta.get('missingImages')).toBeUndefined()
    expect(getSyncStatus().state).toBe('error')

    server.beforeRequest = undefined
    expect(await syncNow(b)).toMatchObject({ pulled: 2 })
    expect(await b.images.get('i1')).toBeDefined()
    expect(await b.cards.get('c1')).toBeDefined()
  })

  it('401 sets the status to signedOut', async () => {
    server.signOut()
    await a.cards.put(card('c1'))
    await expect(syncNow(a)).rejects.toBeInstanceOf(SignedOutError)
    expect(getSyncStatus().state).toBe('signedOut')
    expect(await a.outbox.count()).toBe(1)
  })

  it('an app that is not updated says so, keeps its changes, and carries on from its last position once updated', async () => {
    await b.cards.put(card('before'))
    await syncNow(b)
    await syncNow(a)
    const cursor = await cursorOf(a)
    await b.cards.put(card('meanwhile'))
    await syncNow(b)

    server.updateNeeded = true
    await a.cards.put(card('mine'))
    await expect(syncNow(a)).rejects.toBeInstanceOf(UpdateNeededError)
    expect(getSyncStatus()).toMatchObject({ state: 'updateNeeded' })
    expect(await a.outbox.count()).toBe(1)
    expect(await stuckChanges(a)).toEqual([])
    expect(await cursorOf(a)).toBe(cursor)
    expect(await a.cards.get('mine')).toEqual(card('mine'))

    server.updateNeeded = false
    // Only what is new since the cursor comes down: the other browser's card and the echo of this one's.
    expect(await syncNow(a)).toEqual({ pushed: 1, pulled: 2 })
    expect(await a.cards.get('meanwhile')).toBeDefined()
    expect(server.record('cards', 'mine')).toMatchObject({ data: card('mine') })
    expect(getSyncStatus().state).toBe('idle')
  })

  it('a fetch failure sets offline and keeps the outbox', async () => {
    server.offline = true
    await a.cards.put(card('c1'))
    await expect(syncNow(a)).rejects.toBeInstanceOf(OfflineError)
    expect(getSyncStatus().state).toBe('offline')
    expect(await a.outbox.count()).toBe(1)

    server.offline = false
    vi.setSystemTime(9_000)
    await syncNow(a)
    expect(getSyncStatus()).toMatchObject({ state: 'idle', lastSyncedAt: 9_000 })
    expect(await a.outbox.count()).toBe(0)
  })

  it('pulls every page and saves the cursor after each', async () => {
    await a.cards.bulkPut(['c1', 'c2', 'c3', 'c4', 'c5'].map((id) => card(id)))
    await syncNow(a)
    server.pageSize = 2
    const cursors: unknown[] = []
    server.beforeRequest = async (_method, path) => {
      if (path === '/api/sync/pull') cursors.push(await cursorOf(b))
    }
    expect(await syncNow(b)).toEqual({ pushed: 0, pulled: 5 })
    expect(await b.cards.count()).toBe(5)
    expect(cursors).toHaveLength(3)
    expect(new Set(cursors).size).toBe(3)
  })

  it('pushes a large outbox in batches of at most 500 changes', async () => {
    await a.cards.bulkPut(Array.from({ length: 501 }, (_, i) => card(`c${i}`)))
    expect(await syncNow(a)).toMatchObject({ pushed: 501 })
    expect(server.requests.filter((r) => r === 'POST /api/sync/push')).toHaveLength(2)
    // None was refused and retried in halves.
    expect(server.statuses.every((status) => status < 400)).toBe(true)
    expect(server.records.size).toBe(501)
    expect(await a.outbox.count()).toBe(0)
  })

  it('pushes large records in batches of at most 1.5 MB', async () => {
    const doc = (id: string): Doc => ({ id, folderId: 'root', title: id, body: 'x'.repeat(600_000), tags: [], status: 'toRead', pinned: false, createdAt: 1, updatedAt: 1 }) as Doc
    await a.docs.bulkPut(['d1', 'd2', 'd3', 'd4'].map(doc))
    await syncNow(a)
    expect(server.requests.filter((r) => r === 'POST /api/sync/push')).toHaveLength(2)
    // The batches were cut to size here: none was refused (413) and retried in halves.
    expect(server.statuses.every((status) => status < 400)).toBe(true)
    expect(server.records.size).toBe(4)
  })

  it('runs one sync at a time and one more after it when asked again', async () => {
    await a.cards.put(card('c1'))
    const first = syncNow(a)
    const second = syncNow(a)
    const third = syncNow(a)
    expect(second).toBe(third)
    await Promise.all([first, second])
    expect(server.requests.filter((r) => r === 'POST /api/sync/push')).toHaveLength(1)
    expect(server.requests.filter((r) => r === 'GET /api/sync/pull')).toHaveLength(2)
  })

  it('without Web Locks, syncs still run one at a time', async () => {
    vi.stubGlobal('navigator', {})
    await a.cards.put(card('c1'))
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    server.beforeRequest = async (_method, path) => {
      if (path !== '/api/sync/push') return
      server.beforeRequest = undefined
      await held
    }
    const first = syncNow(a)
    const second = syncNow(b)
    await vi.waitFor(() => expect(server.requests).toContain('POST /api/sync/push'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(server.requests).toEqual(['POST /api/sync/push'])
    release()
    await Promise.all([first, second])
    expect(await b.cards.get('c1')).toEqual(card('c1'))
  })
})

describe('changes the cloud refuses', () => {
  const doc = (id: string, bytes: number): Doc =>
    ({ id, folderId: 'root', title: id, body: 'x'.repeat(bytes), tags: [], status: 'toRead', pinned: false, createdAt: 1, updatedAt: 1 }) as Doc
  const pushes = () => server.requests.filter((r) => r === 'POST /api/sync/push').length

  it('an oversized doc stays in the outbox, other changes push, and pull still brings a remote change', async () => {
    await b.cards.put(card('remote'))
    await syncNow(b)

    await a.docs.put(doc('big', 1_200_000))
    await a.cards.put(card('c1'))
    expect(await syncNow(a)).toEqual({ pushed: 1, pulled: 2 })
    expect(server.record('docs', 'big')).toBeUndefined()
    expect(server.record('cards', 'c1')).toBeDefined()
    expect(await a.cards.get('remote')).toBeDefined()
    expect(await a.outbox.count()).toBe(1)
    expect(await stuckChanges(a)).toEqual([{ tbl: 'docs', id: 'big', reason: expect.stringContaining('too large') }])
    expect(getSyncStatus().state).toBe('idle')

    // It is not sent again while it stays as it is.
    const before = pushes()
    await syncNow(a)
    expect(pushes()).toBe(before)
    expect(await stuckChanges(a)).toHaveLength(1)
  })

  it('a parked entry is retried after it changes to a valid size', async () => {
    await a.docs.put(doc('big', 1_200_000))
    await syncNow(a)
    expect(await stuckChanges(a)).toHaveLength(1)

    vi.setSystemTime(2_000)
    await a.docs.update('big', { body: 'short now' })
    expect(await stuckChanges(a)).toEqual([])
    expect(await syncNow(a)).toMatchObject({ pushed: 1 })
    expect(server.record('docs', 'big')).toMatchObject({ data: { body: 'short now' }, updatedAt: 2_000 })
    expect(await a.outbox.count()).toBe(0)
  })

  it('a 400 for one change in a batch of 10 pushes the other 9', async () => {
    server.refuseChange = (change) => (change.id === 'c7' ? 'is not something the server can store.' : undefined)
    await a.cards.bulkPut(Array.from({ length: 10 }, (_, i) => card(`c${i}`)))
    expect(await syncNow(a)).toMatchObject({ pushed: 9 })
    expect(server.records.size).toBe(9)
    expect(server.record('cards', 'c7')).toBeUndefined()
    expect(await a.outbox.toArray()).toMatchObject([{ tbl: 'cards', id: 'c7' }])
    expect(await stuckChanges(a)).toEqual([{ tbl: 'cards', id: 'c7', reason: expect.stringContaining('is not something the server can store') }])
    expect(server.requests).toContain('GET /api/sync/pull')

    // Parked, it is not sent again until it changes.
    const before = pushes()
    await syncNow(a)
    expect(pushes()).toBe(before)
  })

  it("as a Normal user, a Library change and image are parked as can't be uploaded, and their own Progress still goes up", async () => {
    server.role = 'normal'
    await a.cards.put(card('c1'))
    await a.images.put({ id: 'pic', blob: new Blob(['png'], { type: 'image/png' }), width: 40, height: 30, fit: 'contain' })
    await a.tasks.put({ id: 't1', title: 'Lesen', priority: 'medium', status: 'todo', order: 0, createdAt: 1 })
    expect(await syncNow(a)).toMatchObject({ pushed: 1 })
    expect(server.record('tasks', 't1')).toBeDefined()
    expect(server.record('cards', 'c1')).toBeUndefined()
    const reasons = Object.fromEntries((await stuckChanges(a)).map((change) => [change.id, change.reason]))
    expect(reasons).toEqual({ c1: expect.stringContaining('only Admins'), pic: expect.stringContaining('only Admins') })
  })

  it("a Normal user's waiting Library changes are parked without asking the cloud about each, and a Private topic still goes up", async () => {
    server.role = 'normal'
    await a.meta.put({ key: 'account', value: { email: server.email, role: 'normal' } })
    await a.cards.bulkPut(Array.from({ length: 920 }, (_, i) => card(`c${i}`)))
    await a.privateTopics.put({ id: 'gym', name: 'Gym' } as never)
    expect(await syncNow(a)).toMatchObject({ pushed: 1 })
    expect(server.record('privateTopics', 'gym')?.deleted).toBe(false)
    expect(server.requests.filter((r) => r === 'POST /api/sync/push')).toHaveLength(1)
    const stuck = await stuckChanges(a)
    expect(stuck).toHaveLength(920)
    expect(stuck[0].reason).toContain('only Admins')

    // Made an Admin, they go up the next time the app starts.
    server.role = 'admin'
    await a.meta.put({ key: 'account', value: { email: server.email, role: 'admin' } })
    startSync(a)
    await vi.waitFor(async () => expect(await a.outbox.count()).toBe(0), 5_000)
    expect(server.record('cards', 'c0')?.deleted).toBe(false)
  })

  it('an oversized SVG image entry is parked and reported, and so is a file that is not an image', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg">' + ' '.repeat(1_600_000) + '</svg>'
    await a.images.put({ id: 'big', blob: new Blob([svg], { type: 'image/svg+xml' }), width: 40, height: 30, fit: 'contain' })
    await a.images.put({ id: 'odd', blob: new Blob(['text'], { type: 'text/plain' }), width: 40, height: 30, fit: 'contain' })
    await a.cards.put(card('c1'))
    expect(await syncNow(a)).toMatchObject({ pushed: 1 })
    expect(server.requests.filter((r) => r.startsWith('PUT /api/images/'))).toEqual([])
    expect(server.record('images', 'big')).toBeUndefined()
    expect(server.record('images', 'odd')).toBeUndefined()
    const reasons = Object.fromEntries((await stuckChanges(a)).map((change) => [change.id, change.reason]))
    expect(reasons.big).toContain('too large')
    expect(reasons.odd).toContain('not an image')
  })

  it('an image the server refuses is parked and its record is not pushed', async () => {
    server.beforeRequest = (method, path) =>
      method === 'PUT' && path === '/api/images/i1' ? new Response('{"error":"Not this one."}', { status: 415 }) : undefined
    await a.images.put({ id: 'i1', blob: new Blob(['png'], { type: 'image/png' }), width: 40, height: 30, fit: 'cover' })
    await a.cards.put(card('c1'))
    expect(await syncNow(a)).toMatchObject({ pushed: 1 })
    expect(server.record('images', 'i1')).toBeUndefined()
    expect(await stuckChanges(a)).toEqual([{ tbl: 'images', id: 'i1', reason: 'Not this one.' }])
  })

  it('still pulls after a push fails on the server, and reports the failure', async () => {
    await b.cards.put(card('remote'))
    await syncNow(b)
    server.beforeRequest = (_method, path) => (path === '/api/sync/push' ? new Response('{"error":"D1 is down"}', { status: 503 }) : undefined)
    await a.cards.put(card('c1'))
    await expect(syncNow(a)).rejects.toThrow('D1 is down')
    expect(await a.cards.get('remote')).toBeDefined()
    expect(await a.outbox.count()).toBe(1)
    expect(await stuckChanges(a)).toEqual([])
    expect(getSyncStatus()).toMatchObject({ state: 'error', error: 'D1 is down' })
  })
})

describe('on each start', () => {
  const started = async (database: LernzeitDB) => {
    const before = server.requests.length
    startSync(database)
    await vi.waitFor(() => expect(server.requests.slice(before)).toContain('GET /api/sync/pull'))
    await vi.waitFor(() => expect(getSyncStatus().state).not.toBe('syncing'))
    stopSync()
  }

  it('a change the cloud refused gets one more try, and is parked again if still refused', async () => {
    server.refuseChange = (change) => (change.id === 'c1' ? 'is not allowed today.' : undefined)
    await a.cards.put(card('c1'))
    await syncNow(a)
    expect(await stuckChanges(a)).toEqual([{ tbl: 'cards', id: 'c1', reason: expect.stringContaining('not allowed today') }])
    // Still refused: parked again, with the reason.
    await started(a)
    expect(server.requests.filter((r) => r === 'POST /api/sync/push')).toHaveLength(2)
    expect(await stuckChanges(a)).toHaveLength(1)
    // The cloud takes it now.
    server.refuseChange = undefined
    await syncNow(a)
    expect(server.record('cards', 'c1')).toBeUndefined()
    await started(a)
    expect(server.record('cards', 'c1')).toMatchObject({ data: card('c1'), deleted: false })
    expect(await a.outbox.count()).toBe(0)
  })

  it('an image whose bytes the cloud did not have is fetched again, and applied once they are back', async () => {
    await a.images.put({ id: 'i1', blob: new Blob(['png bytes'], { type: 'image/png' }), width: 40, height: 30, fit: 'cover' })
    await syncNow(a)
    const bytes = server.blobs.get('i1')!
    server.blobs.delete('i1')
    await syncNow(b)
    expect(await b.images.get('i1')).toBeUndefined()

    // Still gone: it stays noted.
    await started(b)
    expect(server.requests).toContain('GET /api/images/i1')
    expect((await b.meta.get('missingImages'))?.value).toHaveLength(1)

    server.blobs.set('i1', bytes)
    await started(b)
    const image = await b.images.get('i1')
    expect(image).toMatchObject({ id: 'i1', width: 40, height: 30, fit: 'cover' })
    expect(await image?.blob.text()).toBe('png bytes')
    expect((await b.meta.get('missingImages'))?.value).toEqual([])
    // Applied from the cloud, so nothing goes back up.
    expect(await b.outbox.count()).toBe(0)
  })

  it('a missing image this device has since written or deleted itself is no longer noted', async () => {
    await b.meta.put({ key: 'missingImages', value: [{ id: 'i1', width: 1, height: 1, fit: 'cover', type: 'image/png' }, 'old-id'] })
    await b.images.put({ id: 'i1', blob: new Blob(['mine'], { type: 'image/png' }), width: 2, height: 2, fit: 'contain' })
    await started(b)
    expect(await (await b.images.get('i1'))?.blob.text()).toBe('mine')
    expect(server.requests).not.toContain('GET /api/images/i1')
    // An id noted by an older version, without its record, stays as it is.
    expect((await b.meta.get('missingImages'))?.value).toEqual(['old-id'])
  })
})

describe('after the cloud went back in time', () => {
  /** A synced c1, a point to go back to, then c2 pushed after it: `a`'s cursor ends up past that point. */
  async function restoredAfterC1() {
    await signedIn(a)
    await a.cards.put(card('c1'))
    await syncNow(a)
    const before = server.snapshot()
    vi.setSystemTime(2_000)
    await a.cards.put(card('c2', 'Katze'))
    await syncNow(a)
    server.timeTravel(before)
    expect(server.record('cards', 'c2')).toBeUndefined()
  }

  it('a device whose cursor is past the cloud merges its library in again, then syncs as usual', async () => {
    await restoredAfterC1()
    await syncNow(a)
    expect(server.statuses).toContain(409)
    expect(server.record('cards', 'c2')).toMatchObject({ data: card('c2', 'Katze'), deleted: false })
    expect((await a.cards.toArray()).map((c) => c.id).sort()).toEqual(['c1', 'c2'])
    expect((await a.meta.get('merged'))?.value).toBe(true)
    expect(await a.outbox.count()).toBe(0)
    expect(getSyncStatus().state).toBe('idle')

    // What other devices change from now on arrives again.
    await b.cards.put(card('c3', 'Maus'))
    await syncNow(b)
    await syncNow(a)
    expect((await a.cards.toArray()).map((c) => c.id).sort()).toEqual(['c1', 'c2', 'c3'])
  })

  it('also when another device pushed after the restore, so the counter is past the cursor again', async () => {
    await restoredAfterC1()
    await b.cards.put(card('c3', 'Maus'))
    await syncNow(b)
    await syncNow(a)
    expect((await a.cards.toArray()).map((c) => c.id).sort()).toEqual(['c1', 'c2', 'c3'])
    expect(server.record('cards', 'c2')).toMatchObject({ deleted: false })
  })
})

describe('card Progress for Library cards', () => {
  const deck = (directions: Partial<Deck['directions']> = {}): Deck => ({
    id: 'd1',
    name: 'Tiere',
    newPerDay: 10,
    reviewsPerDay: 100,
    order: 0,
    createdAt: 1,
    directions: { imageToDe: false, enToDe: true, deToEn: false, ...directions },
  })
  const reviewIds = async (database: LernzeitDB) => (await database.reviews.toArray()).map((r) => r.id).sort()

  /** An Admin's device `a` puts the Deck and its cards into the Library, without any review records. */
  async function adminAdds(d: Deck, ...cards: Card[]) {
    await a.decks.put(d)
    await a.cards.bulkPut(cards)
    await syncNow(a)
  }

  it('a Normal user who signs in gets a review for every Library card and direction, so every Deck can be practised', async () => {
    await adminAdds(deck({ enToDe: true, deToEn: true }), card('c1'), card('c2', 'Katze'))
    server.role = 'normal'

    await syncNow(b)

    expect(await reviewIds(b)).toEqual(['c1:deToEn', 'c1:enToDe', 'c2:deToEn', 'c2:enToDe'])
    expect(await b.reviews.get('c1:enToDe')).toMatchObject({ cardId: 'c1', deckId: 'd1', direction: 'enToDe', state: 0 })
  })

  it('a direction an Admin turns on later gets its reviews at the next sync', async () => {
    await adminAdds(deck(), card('c1'))
    await syncNow(b)
    expect(await reviewIds(b)).toEqual(['c1:enToDe'])

    vi.setSystemTime(2_000)
    await a.decks.put(deck({ deToEn: true }))
    await syncNow(a)
    await syncNow(b)
    expect(await reviewIds(b)).toEqual(['c1:deToEn', 'c1:enToDe'])
  })

  it('the made reviews stay on the device until practised, so they never replace one practised on another device', async () => {
    await adminAdds(deck(), card('c1'))
    // The User practises c1 on device a, offline.
    vi.setSystemTime(1_500)
    const practised = { ...(await a.reviews.get('c1:enToDe'))!, state: 2, due: 90_000 }
    await a.reviews.put(practised)

    // Their device b signs in later and makes its own fresh review for c1, which does not go up.
    vi.setSystemTime(2_000)
    await syncNow(b)
    expect(await b.reviews.get('c1:enToDe')).toMatchObject({ state: 0 })
    expect(await b.outbox.count()).toBe(0)
    expect(server.record('reviews', 'c1:enToDe')).toBeUndefined()

    // a comes back online: its practice stands everywhere.
    vi.setSystemTime(3_000)
    await syncNow(a)
    await syncNow(b)
    expect(server.record('reviews', 'c1:enToDe')?.data).toEqual(practised)
    expect(await b.reviews.get('c1:enToDe')).toEqual(practised)
  })
})

describe('startSync', () => {
  it('syncs at start and 2 s after the last local change', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    startSync(a)
    await vi.waitFor(() => expect(server.requests).toContain('GET /api/sync/pull'))
    await vi.waitFor(() => expect(getSyncStatus().state).toBe('idle'))
    await a.cards.put(card('c1'))
    await vi.advanceTimersByTimeAsync(1_000)
    await a.cards.put(card('c2'))
    await vi.advanceTimersByTimeAsync(1_500)
    expect(server.requests).not.toContain('POST /api/sync/push')
    await vi.advanceTimersByTimeAsync(600)
    await vi.waitFor(() => expect(server.records.size).toBe(2))
    expect(server.requests.filter((r) => r === 'POST /api/sync/push')).toHaveLength(1)
  })
})

describe('restore and reset across devices', () => {
  const backupOf = async (cards: Card[], speechRate = 0.5): Promise<Backup> => ({
    app: 'lernzeit',
    version: 2,
    exportedAt: 1,
    learningLanguage: 'de',
    topics: [],
    sessions: [],
    decks: [],
    cards,
    reviews: [],
    reviewLogs: [],
    tasks: [],
    images: [],
    settings: { ...(await getSettings(a)), speechRate },
  })

  beforeEach(async () => {
    await Promise.all([signedIn(a), signedIn(b)])
  })

  it('reset on one database empties the other after it syncs', async () => {
    await a.cards.bulkPut([card('c1'), card('c2')])
    await a.kv.put({ key: 'seeded', value: 1 })
    await syncNow(a)
    await syncNow(b)
    expect(await b.cards.count()).toBe(2)

    vi.setSystemTime(2_000)
    await resetAllData(a)
    expect(await a.cards.count()).toBe(0)
    expect(server.record('cards', 'c1')).toMatchObject({ deleted: true })
    // The zone is recorded again right away, so it goes up with the reset.
    expect((await a.kv.get('timeZone'))?.value).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
    await syncNow(a)
    expect(await a.outbox.count()).toBe(0)
    expect(server.record('kv', 'timeZone')).toMatchObject({ deleted: false })

    await syncNow(b)
    expect(await b.cards.count()).toBe(0)
    expect(await b.kv.get('seeded')).toBeUndefined()
    expect(await b.outbox.count()).toBe(0)
  })

  it('reset keeps the device id, the account, the cursor and this device settings', async () => {
    const deviceId = await getDeviceId(a)
    await a.cards.put(card('c1'))
    await a.kv.bulkPut([
      { key: 'deviceSettings', value: { speechRate: 0.7 } },
      { key: 'remindersFired', value: { key: 'remindersFired', value: 'x' } },
      { key: 'settings', value: { dailyGoal: 1 } },
    ])
    await syncNow(a)
    const cursor = await cursorOf(a)
    await resetAllData(a)

    expect(await getDeviceId(a)).toBe(deviceId)
    expect(await a.meta.get('account')).toEqual({ key: 'account', value: { email: 'owner@lernzeit.test' } })
    expect((await a.meta.get('merged'))?.value).toBe(true)
    expect((await cursorOf(a)) ?? '').not.toBe('')
    expect(cursor).toBeTruthy()
    expect((await a.kv.toArray()).map((row) => row.key).sort()).toEqual(['deviceSettings', 'learningLanguage', 'remindersFired', 'timeZone'])
    expect((await a.kv.get('deviceSettings'))?.value).toEqual({ speechRate: 0.7 })
  })

  it('restore uploads every backup record and the other database receives them', async () => {
    await b.cards.put(card('old'))
    await syncNow(b)
    vi.setSystemTime(2_000)
    const result = await restoreBackup(await backupOf([card('c1'), card('c2')]), a)
    expect(result).toEqual({ cards: 2, sessions: 0, tasks: 0 })
    // The restore removed the synced time zone; it is recorded again.
    expect((await a.kv.get('timeZone'))?.value).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
    // Restoring returns once the backup is stored here; the upload runs on its own.
    await syncNow(a)
    expect(await a.outbox.count()).toBe(0)
    expect(server.record('cards', 'c1')).toMatchObject({ data: card('c1'), deleted: false })
    expect(server.record('cards', 'old')).toMatchObject({ deleted: true })

    await syncNow(b)
    expect((await b.cards.toArray()).map((c) => c.id).sort()).toEqual(['c1', 'c2'])
  })

  it('restore leaves the backup in the outbox when the sync fails, and keeps this device settings', async () => {
    await a.kv.put({ key: 'deviceSettings', value: { speechRate: 0.9 } })
    server.beforeRequest = (_method, path) => (path === '/api/sync/push' ? new Response('{"error":"D1 is down"}', { status: 503 }) : undefined)
    await restoreBackup(await backupOf([card('c1')], 0.5), a)
    expect(await a.cards.count()).toBe(1)
    expect((await a.outbox.toArray()).map((e) => `${e.tbl}/${e.id}`)).toContain('cards/c1')
    expect((await a.kv.get('deviceSettings'))?.value).toEqual({ speechRate: 0.9 })
    // Shared settings still come from the backup.
    expect(await a.kv.get('settings')).toBeDefined()

    server.beforeRequest = undefined
    await syncNow(a)
    expect(server.record('cards', 'c1')).toMatchObject({ deleted: false })
  })

  it('restore seeds device settings only where this device has none', async () => {
    await restoreBackup(await backupOf([card('c1')], 0.5), a)
    expect((await a.kv.get('deviceSettings'))?.value).toMatchObject({ speechRate: 0.5 })
  })

  it('a failed cloud reset changes nothing locally, and says why', async () => {
    await a.cards.put(card('c1'))
    await syncNow(a)
    await a.cards.put(card('c2'))
    const outbox = await a.outbox.toArray()

    server.offline = true
    await expect(resetAllData(a)).rejects.toThrow("You're offline. Connect to reset your library.")
    await expect(restoreBackup(await backupOf([card('z')]), a)).rejects.toThrow("You're offline. Connect to restore a backup.")
    server.offline = false
    server.signOut()
    await expect(resetAllData(a)).rejects.toThrow('Sign in to reset your library.')
    server.signIn()
    server.beforeRequest = () => new Response('{"error":"D1 is down"}', { status: 503 })
    await expect(resetAllData(a)).rejects.toThrow('D1 is down')

    expect((await a.cards.toArray()).map((c) => c.id).sort()).toEqual(['c1', 'c2'])
    expect(await a.outbox.toArray()).toEqual(outbox)
  })

  it('refuses without asking the server when nobody is signed in', async () => {
    await a.meta.delete('account')
    await a.cards.put(card('c1'))
    server.requests.length = 0
    await expect(resetAllData(a)).rejects.toThrow('Sign in to reset your library.')
    await expect(restoreBackup(await backupOf([]), a)).rejects.toThrow('Sign in to restore a backup.')
    expect(server.requests).toEqual([])
    expect(await a.cards.count()).toBe(1)
  })
  it('restored rows beat the reset even when this clock runs an hour behind the server', async () => {
    await b.cards.bulkPut([card('c1', 'Hund'), card('c2', 'Katze')])
    await syncNow(b)
    server.clockOffset = 3_600_000
    await restoreBackup(await backupOf([card('c1', 'Pferd'), card('c3', 'Maus')]), a)
    await syncNow(a)
    expect(server.record('cards', 'c1')).toMatchObject({ data: card('c1', 'Pferd'), deleted: false })
    expect(server.record('cards', 'c2')).toMatchObject({ deleted: true })

    await syncNow(b)
    await syncNow(a)
    for (const database of [a, b]) {
      expect((await database.cards.toArray()).map((c) => c.id).sort()).toEqual(['c1', 'c3'])
    }
    expect((await b.cards.get('c1'))?.german).toBe('Pferd')
  })

  it('refuses a backup with an id twice before touching the cloud', async () => {
    await a.cards.put(card('keep'))
    server.requests.length = 0
    await expect(restoreBackup(await backupOf([card('c1'), card('c1')]), a)).rejects.toThrow('"cards" with the same id twice (c1)')
    expect(server.requests).toEqual([])
    expect(await a.cards.count()).toBe(1)
  })

  it('puts the old library back into the cloud when the local write fails after the cloud reset', async () => {
    await a.cards.bulkPut([card('old1'), card('old2')])
    await syncNow(a)
    vi.setSystemTime(2_000)
    const spy = vi.spyOn(a.docs, 'bulkAdd').mockRejectedValue(new Error('quota'))
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(restoreBackup(await backupOf([card('new')]), a)).rejects.toThrow('Restore failed. Your library was kept.')
    spy.mockRestore()
    expect(logged).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ message: 'quota' }))
    logged.mockRestore()
    expect(server.record('cards', 'old1')).toMatchObject({ deleted: true })
    expect((await a.cards.toArray()).map((c) => c.id).sort()).toEqual(['old1', 'old2'])
    expect((await a.outbox.toArray()).map((e) => `${e.tbl}/${e.id}`)).toEqual(expect.arrayContaining(['cards/old1', 'cards/old2']))

    await syncNow(a)
    expect(server.record('cards', 'old1')).toMatchObject({ data: card('old1'), deleted: false })
    await syncNow(b)
    expect((await b.cards.toArray()).map((c) => c.id).sort()).toEqual(['old1', 'old2'])
  })

  it('when the library cannot be queued again either, it stops syncing and says to export a backup', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    await a.cards.bulkPut([card('old1'), card('old2')])
    startSync(a)
    await vi.waitFor(() => expect(server.record('cards', 'old1')).toBeDefined())
    await vi.waitFor(() => expect(getSyncStatus().state).toBe('idle'))

    const write = vi.spyOn(a.docs, 'bulkAdd').mockRejectedValue(new Error('quota'))
    const queue = vi.spyOn(a.outbox, 'bulkPut').mockRejectedValue(new Error('still quota'))
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const restored = restoreBackup(await backupOf([card('new')]), a)
    await expect(restored).rejects.toThrow(/could not be queued.*export a backup/i)
    await expect(restored).rejects.not.toThrow('Your library was kept')
    write.mockRestore()
    queue.mockRestore()
    expect(logged).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ message: 'quota' }))
    expect(logged).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ message: 'still quota' }))
    logged.mockRestore()

    // Sync stays off, so pulling the cloud's tombstones cannot empty this browser.
    const requests = server.requests.length
    await a.cards.put(card('old3'))
    await vi.advanceTimersByTimeAsync(65_000)
    expect(server.requests.slice(requests).filter((r) => r.includes('/api/sync/'))).toEqual([])
    expect((await a.cards.toArray()).map((c) => c.id).sort()).toEqual(['old1', 'old2', 'old3'])
    // The next start merges (which keeps local data) instead of pulling the cloud's tombstones.
    expect(await a.meta.get('merged')).toBeUndefined()
  })

  it('does not start a second restore while one runs', async () => {
    let release!: () => void
    server.beforeRequest = (_method, path) => (path === '/api/sync/reset' ? new Promise<void>((resolve) => (release = resolve)) : undefined)
    const first = restoreBackup(await backupOf([card('c1')]), a)
    await vi.waitFor(() => expect(release).toBeDefined())
    await expect(restoreBackup(await backupOf([card('c2')]), a)).rejects.toThrow('already running')
    release()
    await first
    expect((await a.cards.toArray()).map((c) => c.id)).toEqual(['c1'])
  })

})
