import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LernzeitDB } from '@/db/db'
import { SYNC_TABLES } from '@lernzeit/core/sync'
import type { Card } from '@lernzeit/core/types'
import { createTestServer, type TestServer } from '@/test/syncServer'
import { ApiError, push, setFetch } from './api'
import { cancelSignIn, finishMerge, getMergeProgress, opensApp, readAccount, runMerge, signIn, signOut, startAccountSync, stopAccountSync, continueOffline, OtherAccountError, removeBrowserData, unsyncedHere } from './account'
import { syncNow } from './engine'
import { maskEmail, removalWarning } from './owner'
import { getSyncStatus } from './status'
import { fetchRole } from './role'

let server: TestServer
let database: LernzeitDB
let counter = 0

const card = (id: string, german = 'Hund'): Card => ({ id, deckId: 'd1', type: 'word', english: 'dog', german, createdAt: 1 }) as Card

/** A browser that signed in and merged before. */
async function signedIn(db: LernzeitDB) {
  await db.meta.bulkPut([
    { key: 'account', value: { email: server.email } },
    { key: 'merged', value: true },
  ])
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1_000)
  server = createTestServer()
  setFetch(server.fetch)
  database = new LernzeitDB(`account-${counter++}`)
})

afterEach(async () => {
  stopAccountSync()
  finishMerge()
  vi.useRealTimers()
  setFetch()
  await database.delete()
})

describe('signIn', () => {
  it('signs in, merges this browser into the cloud and starts syncing', async () => {
    await database.cards.put(card('c1'))
    await signIn(` ${server.email.toUpperCase()} `, server.password, database)
    expect(await readAccount(database)).toEqual({ email: server.email, merged: true, role: 'admin' })
    expect(server.record('cards', 'c1')?.deleted).toBe(false)
    expect(getMergeProgress()).toMatchObject({ state: 'done', summary: { added: { cards: 1 } } })

    // Syncing runs from now on: a new card goes up.
    await database.cards.put(card('c2'))
    await syncNow(database)
    expect(server.record('cards', 'c2')?.deleted).toBe(false)
  })

  it("a wrong password throws the server's message and saves no account", async () => {
    await expect(signIn(server.email, 'wrong', database)).rejects.toEqual(new ApiError(401, 'Wrong email or password'))
    expect(await readAccount(database)).toBeNull()
  })

  it('a second sign-in after the merge does not merge again', async () => {
    await signedIn(database)
    await database.meta.delete('account')
    await database.meta.put({ key: 'lastAccount', value: server.email })
    await database.cards.put(card('c1'))
    await signIn(server.email, server.password, database)
    // The outbox went up by sync, not by a merge.
    expect(getMergeProgress().state).toBe('idle')
    await vi.waitFor(() => expect(server.record('cards', 'c1')?.deleted).toBe(false))
    await vi.waitFor(async () => expect(await database.outbox.count()).toBe(0))
  })

  it('a failed merge keeps the account unmerged, and cancelling it signs out without touching data', async () => {
    await database.cards.put(card('c1'))
    server.beforeRequest = (method, path) => {
      if (method === 'POST' && path === '/api/sync/push') return new Response(JSON.stringify({ error: 'D1 is down' }), { status: 500 })
    }
    await signIn(server.email, server.password, database)
    expect(await readAccount(database)).toEqual({ email: server.email, merged: false, role: 'admin' })
    expect(getMergeProgress()).toMatchObject({ state: 'failed', error: 'D1 is down' })

    server.beforeRequest = undefined
    expect(await runMerge(database)).toBe(true)
    expect(await readAccount(database)).toEqual({ email: server.email, merged: true, role: 'admin' })

    await database.meta.delete('merged')
    await cancelSignIn(database)
    expect(await readAccount(database)).toBeNull()
    expect(await database.cards.count()).toBe(1)
    expect(getMergeProgress().state).toBe('idle')
  })
})

describe('a merge that cannot reach the cloud', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('can be put off: the app opens on this browser’s data without syncing, and the merge runs once back online', async () => {
    vi.stubGlobal('window', new EventTarget())
    await database.cards.put(card('c1'))
    await signIn(server.email, server.password, database)
    server.offline = true
    await database.meta.delete('merged')
    expect(await runMerge(database)).toBe(false)
    const account = await readAccount(database)
    expect(getMergeProgress()).toMatchObject({ state: 'failed', waitFor: 'online' })
    expect(opensApp(account, getMergeProgress())).toBe(false)

    continueOffline(database)
    expect(getMergeProgress().state).toBe('offline')
    expect(opensApp(account, getMergeProgress())).toBe(true)
    // Still not merged, so the sync engine stays off.
    expect(account?.merged).toBe(false)

    server.offline = false
    window.dispatchEvent(new Event('online'))
    expect(getMergeProgress().state).toBe('running')
    expect(opensApp(account, getMergeProgress())).toBe(false)
    await vi.waitFor(() => expect(getMergeProgress().state).toBe('done'))
    expect(await readAccount(database)).toEqual({ email: server.email, merged: true, role: 'admin' })
  })

  it('a merge whose session ended goes back to the sign-in page, with this browser’s data kept', async () => {
    await database.cards.put(card('c1'))
    await signIn(server.email, server.password, database)
    await database.meta.delete('merged')
    finishMerge()
    server.beforeRequest = (_method, path) => (path.startsWith('/api/sync/') ? Response.json({ error: 'Not signed in' }, { status: 401 }) : undefined)
    expect(await runMerge(database)).toBe(false)
    expect(await readAccount(database)).toBeNull()
    expect(getMergeProgress().state).toBe('idle')
    expect(getSyncStatus().state).toBe('signedOut')
    expect(await database.cards.get('c1')).toBeDefined()
  })

  it('a merge that failed for another reason is not offered offline', async () => {
    server.beforeRequest = (method, path) => (method === 'POST' && path === '/api/sync/push' ? Response.json({ error: 'D1 is down' }, { status: 500 }) : undefined)
    await database.cards.put(card('c1'))
    await signIn(server.email, server.password, database)
    expect(getMergeProgress().state).toBe('failed')
    expect(getMergeProgress().waitFor).toBeUndefined()
  })

  it('a merge the cloud refuses because the app is too old can be put off until the update', async () => {
    vi.stubGlobal('window', new EventTarget())
    server.updateNeeded = true
    await database.cards.put(card('c1'))
    await signIn(server.email, server.password, database)
    expect(getMergeProgress()).toMatchObject({ state: 'failed', waitFor: 'update' })

    continueOffline(database)
    expect(opensApp(await readAccount(database), getMergeProgress())).toBe(true)
    expect(getSyncStatus().state).toBe('updateNeeded')
    // Coming back online does not help an old app, so it does not close the app to try again.
    window.dispatchEvent(new Event('online'))
    expect(getMergeProgress().state).toBe('offline')

    // The updated app merges on its start, with what was made meanwhile.
    server.updateNeeded = false
    await database.cards.put(card('c2'))
    finishMerge()
    expect(await runMerge(database)).toBe(true)
    expect(server.record('cards', 'c1')?.deleted).toBe(false)
    expect(server.record('cards', 'c2')?.deleted).toBe(false)
  })

  it('the app opens only when merged with no merge running, or with the merge put off', () => {
    const merged = { email: server.email, role: 'admin' as const, merged: true }
    const unmerged = { email: server.email, role: 'admin' as const, merged: false }
    expect(opensApp(merged, { state: 'idle' })).toBe(true)
    expect(opensApp(merged, { state: 'done' })).toBe(true)
    expect(opensApp(merged, { state: 'running' })).toBe(false)
    expect(opensApp(unmerged, { state: 'idle' })).toBe(false)
    expect(opensApp(unmerged, { state: 'running' })).toBe(false)
    expect(opensApp(unmerged, { state: 'offline' })).toBe(true)
    expect(opensApp(null, { state: 'offline' })).toBe(false)
  })
})

describe('signOut', () => {
  it("signOut with an unsynced outbox returns 'unsynced' and keeps data", async () => {
    await signedIn(database)
    await database.cards.put(card('c1'))
    server.offline = true
    expect(await signOut({}, database)).toBe('unsynced')
    expect(await database.cards.count()).toBe(1)
    expect(await database.outbox.count()).toBe(1)
    expect(await readAccount(database)).toEqual({ email: server.email, merged: true, role: 'admin' })
  })

  it('syncs before signing out, so nothing is left to ask about', async () => {
    await signedIn(database)
    await database.cards.put(card('c1'))
    expect(await signOut({}, database)).toBe('done')
    expect(server.record('cards', 'c1')?.deleted).toBe(false)
    expect(server.requests).toContain('POST /api/auth/logout')
    expect(await database.cards.count()).toBe(0)
  })

  it("force signs out anyway: every synced table, the outbox and meta go, except this browser's id and own settings", async () => {
    await signedIn(database)
    await database.meta.bulkPut([
      { key: 'deviceId', value: 'device-1' },
      { key: 'cursor', value: 'abc' },
    ])
    await database.cards.put(card('c1'))
    await database.kv.bulkPut([
      { key: 'settings', value: { pomodoroFocus: 40 } },
      { key: 'deviceSettings', value: { theme: 'dark' } },
      // The note of the session that just ended is this User's, though it does not sync.
      { key: 'pendingNote', value: { minutes: 25 } },
    ])
    server.offline = true
    expect(await signOut({ force: true }, database)).toBe('done')

    for (const tbl of SYNC_TABLES.filter((t) => t !== 'kv')) expect(await database.table(tbl).count()).toBe(0)
    expect(await database.kv.toArray()).toEqual([{ key: 'deviceSettings', value: { theme: 'dark' } }])
    expect(await database.outbox.count()).toBe(0)
    expect(await database.meta.toArray()).toEqual([{ key: 'deviceId', value: 'device-1' }])
    expect(await readAccount(database)).toBeNull()
  })
})

describe('the address after signing out', () => {
  afterEach(() => void vi.unstubAllGlobals())

  it('is the landing page after a deliberate sign-out, and stays when the session ends by itself', async () => {
    const replace = vi.fn()
    vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { replace } }))
    await signIn(server.email, server.password, database)
    server.signOut()
    await syncNow(database).catch(() => {})
    await vi.waitFor(async () => expect(await readAccount(database)).toBeNull())
    expect(replace).not.toHaveBeenCalled()
    await signIn(server.email, server.password, database)
    await signOut({ force: true }, database)
    expect(replace).toHaveBeenCalledWith('/')
  })
})

describe('the account while syncing', () => {
  it('a 401 clears the account but keeps the outbox', async () => {
    await signedIn(database)
    await database.cards.put(card('c1'))
    server.signOut()
    startAccountSync(database)
    await vi.waitFor(async () => expect(await readAccount(database)).toBeNull())
    expect(await database.cards.count()).toBe(1)
    expect(await database.outbox.toArray()).toEqual([{ tbl: 'cards', id: 'c1', at: 1_000 }])

    // Signing in again pushes what waited, without merging again.
    await signIn(server.email, server.password, database)
    await vi.waitFor(() => expect(server.record('cards', 'c1')?.deleted).toBe(false))
    expect(await readAccount(database)).toEqual({ email: server.email, merged: true, role: 'admin' })
  })

  it('with an account and no network the app state is signed in', async () => {
    await signedIn(database)
    await database.cards.put(card('c1'))
    server.offline = true
    startAccountSync(database)
    await vi.waitFor(() => expect(getSyncStatus().state).toBe('offline'))
    // Reading the account asks no server.
    expect(await readAccount(database)).toEqual({ email: server.email, merged: true, role: 'admin' })
    expect(server.requests).toEqual([])
    expect(await database.cards.count()).toBe(1)

    // Back online, sync catches up.
    server.offline = false
    await syncNow(database)
    expect(server.record('cards', 'c1')?.deleted).toBe(false)
    expect(await readAccount(database)).not.toBeNull()
  })
})

describe('the role', () => {
  it('comes from the cloud, so a change shows the next time it is asked', async () => {
    expect(await fetchRole()).toBe('admin')
    server.role = 'normal'
    expect(await fetchRole()).toBe('normal')
  })

  it('is unknown while signed out or offline', async () => {
    server.signOut()
    expect(await fetchRole()).toBeUndefined()
    server.signIn()
    server.offline = true
    expect(await fetchRole()).toBeUndefined()
  })

  it('is kept from signing in, so this browser knows it offline and after a restart', async () => {
    server.role = 'normal'
    await signIn(server.email, server.password, database)
    stopAccountSync()
    server.offline = true
    expect(await readAccount(database)).toEqual({ email: server.email, merged: true, role: 'normal' })
  })

  it('is refreshed on sync, so a role an Admin changed shows at the next sync', async () => {
    await signIn(server.email, server.password, database)
    expect((await readAccount(database))?.role).toBe('admin')
    server.role = 'normal'
    await syncNow(database)
    await vi.waitFor(async () => expect((await readAccount(database))?.role).toBe('normal'))
    server.role = 'admin'
    await syncNow(database)
    await vi.waitFor(async () => expect((await readAccount(database))?.role).toBe('admin'))
  })

  it('stays as it was while the cloud cannot be reached', async () => {
    server.role = 'normal'
    await signIn(server.email, server.password, database)
    server.offline = true
    await syncNow(database).catch(() => {})
    expect((await readAccount(database))?.role).toBe('normal')
  })

  it('reads as Admin for an account kept from before roles: that was the owner', async () => {
    await signedIn(database)
    expect((await readAccount(database))?.role).toBe('admin')
  })
})

describe('another User on a browser that still holds the first User’s data', () => {
  const LEA = 'lea@else.test'

  /** The first User signed in, worked, and their session ended (a password reset, or Remove under Devices). */
  async function sessionEnded() {
    await signIn(server.email, server.password, database)
    await database.tasks.put({ id: 'synced', title: 'Synced' } as never)
    await syncNow(database)
    server.signOut()
    vi.setSystemTime(2_000)
    await database.tasks.put({ id: 'secret', title: 'Not uploaded yet' } as never)
    await syncNow(database).catch(() => {})
    await vi.waitFor(async () => expect(await readAccount(database)).toBeNull())
    server.requests.length = 0
  }

  /** From now on the cloud knows Lea, who types her own email and password. */
  function leaComes() {
    server.user = 'lea'
    server.role = 'normal'
    server.email = LEA
  }

  it('is refused before the cloud is asked, and nothing of the first User goes into their account', async () => {
    const first = server.email
    await sessionEnded()
    leaComes()
    const refused = await signIn(LEA, server.password, database).catch((error: unknown) => error)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect([...server.records.values()].filter((record) => record.owner === 'lea')).toEqual([])
    expect(refused).toBeInstanceOf(OtherAccountError)
    expect(server.requests).toEqual([])
    expect(await readAccount(database)).toBeNull()
    // Everything of the first User is still here.
    expect(await database.outbox.get(['tasks', 'secret'])).toBeDefined()
    // It says whose data it is without giving the email away.
    expect((refused as Error).message).toContain('o•••@l•••.test')
    expect((refused as Error).message).not.toContain(first)
  })

  it('the same User, however the email is typed, signs in again and keeps every unsynced change', async () => {
    await sessionEnded()
    await signIn(`  ${server.email.toUpperCase()} `, server.password, database)
    await vi.waitFor(() => expect(server.record('tasks', 'secret')?.data).toEqual({ id: 'secret', title: 'Not uploaded yet' }))
    expect(await database.tasks.count()).toBe(2)
  })

  it('a wrong password for the first User keeps their data and still refuses the other', async () => {
    await sessionEnded()
    await expect(signIn(server.email, 'wrong', database)).rejects.toMatchObject({ status: 401 })
    leaComes()
    await expect(signIn(LEA, server.password, database)).rejects.toBeInstanceOf(OtherAccountError)
    expect(await database.tasks.count()).toBe(2)
  })

  it('signs in once the first User’s data was removed, and gets only their own Progress', async () => {
    await sessionEnded()
    leaComes()
    server.put({ tbl: 'tasks', id: 'leas', data: { id: 'leas', title: 'Mine' }, updatedAt: 500, deleted: false, seq: 1 })
    expect(await unsyncedHere(database)).toEqual({ changes: 1, trainResults: false })
    await database.meta.put({ key: 'train:recall:de', value: { s1: 1 } })
    expect(await unsyncedHere(database)).toEqual({ changes: 1, trainResults: true })
    await removeBrowserData(database)
    await signIn(LEA, server.password, database)
    await syncNow(database)
    expect((await database.tasks.toArray()).map((task) => task.id)).toEqual(['leas'])
    expect([...server.records.values()].filter((record) => record.owner === 'lea').map((record) => record.id)).toEqual(['leas'])
    expect(server.records.get('owner|tasks/synced')?.deleted).toBe(false)
  })

  it('is guarded on a browser that signed in before it kept who did', async () => {
    await signedIn(database)
    await database.tasks.put({ id: 'secret', title: 'x' } as never)
    server.signOut()
    startAccountSync(database)
    await vi.waitFor(async () => expect(await readAccount(database)).toBeNull())
    leaComes()
    await expect(signIn(LEA, server.password, database)).rejects.toBeInstanceOf(OtherAccountError)
  })

  it('when nobody knows whose data it is, asks; saying it is theirs keeps it', async () => {
    // An older app ended the session: it dropped the account and kept no name.
    await signedIn(database)
    await database.meta.delete('account')
    await database.tasks.put({ id: 'secret', title: 'x' } as never)
    const refused = await signIn(server.email, server.password, database).catch((error: unknown) => error)
    expect(refused).toMatchObject({ name: 'OtherAccountError', owner: undefined })
    expect(server.requests).toEqual([])
    await signIn(server.email, server.password, database, { dataIsMine: true })
    await vi.waitFor(() => expect(server.record('tasks', 'secret')?.deleted).toBe(false))
  })

  it('saying the data is theirs does not get past a known owner', async () => {
    await sessionEnded()
    leaComes()
    await expect(signIn(LEA, server.password, database, { dataIsMine: true })).rejects.toBeInstanceOf(OtherAccountError)
  })

  it('data made without ever signing in still merges into whoever signs in first', async () => {
    await database.cards.put(card('c1'))
    await signIn(server.email, server.password, database)
    expect(server.record('cards', 'c1')?.deleted).toBe(false)
  })

  it('a first User who gave up a merge that did not finish still owns the data', async () => {
    await database.cards.put(card('c1'))
    server.beforeRequest = (method, path) => (method === 'POST' && path === '/api/sync/push' ? Response.json({ error: 'D1 is down' }, { status: 500 }) : undefined)
    await signIn(server.email, server.password, database)
    await cancelSignIn(database)
    server.beforeRequest = undefined
    leaComes()
    await expect(signIn(LEA, server.password, database)).rejects.toBeInstanceOf(OtherAccountError)
    expect(await unsyncedHere(database)).toMatchObject({ changes: 'all' })
  })

  it('a browser with nothing on it takes another User, starting from the beginning', async () => {
    await database.meta.bulkPut([
      { key: 'lastAccount', value: 'first@lernzeit.test' },
      { key: 'merged', value: true },
      { key: 'cursor', value: 'theirs' },
    ])
    await push([{ tbl: 'tasks', id: 't1', data: { id: 't1', title: 'Mine' }, updatedAt: 1, deleted: false }])
    await signIn(server.email, server.password, database)
    expect(await database.tasks.count()).toBe(1)
  })

  it('removing the data leaves a browser alone that someone signed in on meanwhile', async () => {
    await sessionEnded()
    await signIn(server.email, server.password, database)
    await expect(removeBrowserData(database)).rejects.toThrow('signed in')
    expect(await database.tasks.count()).toBe(2)
  })
})

describe('signing out while a sync runs', () => {
  it('a pull already under way writes nothing back into the cleared browser', async () => {
    await signIn(server.email, server.password, database)
    await syncNow(database)
    server.put({ tbl: 'tasks', id: 'late', data: { id: 'late', title: 'Late' }, updatedAt: 1, deleted: false, seq: 50 })
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    let asked = () => {}
    const pulling = new Promise<void>((resolve) => (asked = resolve))
    // The answer is made for the session that asked, then held up.
    const realFetch = server.fetch
    setFetch(async (input, init) => {
      const response = await realFetch(input, init)
      if (String(input).includes('/sync/pull')) {
        asked()
        await held
      }
      return response
    })
    const sync = syncNow(database).catch(() => {})
    await pulling
    const out = signOut({ force: true }, database)
    await new Promise((resolve) => setTimeout(resolve, 20))
    release()
    await Promise.all([sync, out])
    expect(await database.tasks.count()).toBe(0)
    expect(await database.meta.toArray()).toEqual([])
  })

  it('a sync that starts after signing out does nothing, even while the session is still valid', async () => {
    await signIn(server.email, server.password, database)
    await database.tasks.put({ id: 't1', title: 'x' } as never)
    await syncNow(database)
    server.offline = true
    await signOut({ force: true }, database)
    server.offline = false
    await expect(syncNow(database)).rejects.toMatchObject({ name: 'SignedOutError' })
    expect(await database.tasks.count()).toBe(0)
  })
})

describe('signing out in one tab while another waits, or while signing in again', () => {
  afterEach(() => void vi.unstubAllGlobals())

  it('a merge put off in another tab does not bring the data back', async () => {
    vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { replace: () => {} } }))
    await signIn(server.email, server.password, database)
    await database.tasks.put({ id: 't1', title: 'x' } as never)
    await syncNow(database)
    await database.meta.delete('merged')
    server.offline = true
    await runMerge(database)
    continueOffline(database)
    // The other tab signs out offline: the session stays valid.
    await signOut({ force: true }, database)
    server.offline = false
    server.requests.length = 0
    expect(await runMerge(database)).toBe(false)
    expect(server.requests).toEqual([])
    expect(await database.tasks.count()).toBe(0)
    expect(await database.meta.toArray()).toEqual([])
    expect(getMergeProgress().state).toBe('idle')
  })

  it('signing in again before a slow sign-out has cleared the browser keeps the data and the new work', async () => {
    const replace = vi.fn()
    vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { replace } }))
    await signIn(server.email, server.password, database)
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    server.beforeRequest = async (_method, path) => {
      if (path === '/api/auth/logout') await held
    }
    const out = signOut({ force: true }, database)
    await vi.waitFor(async () => expect(await readAccount(database)).toBeNull())
    await signIn(server.email, server.password, database)
    await database.tasks.put({ id: 'new', title: 'x' } as never)
    release()
    await out
    expect(await database.tasks.get('new')).toBeDefined()
    // The late logout may have ended the new session as well: whose data it is stays known.
    expect((await database.meta.get('lastAccount'))?.value).toBe(server.email)
    expect(replace).not.toHaveBeenCalled()
  })

  it('another User is refused while a slow sign-out has not cleared the browser yet, and it still clears', async () => {
    await signIn(server.email, server.password, database)
    await database.tasks.put({ id: 'secret', title: 'x' } as never)
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    server.beforeRequest = async (_method, path) => {
      if (path === '/api/auth/logout') await held
    }
    const out = signOut({ force: true }, database)
    await vi.waitFor(async () => expect(await readAccount(database)).toBeNull())
    await expect(signIn('lea@else.test', 'their password', database)).rejects.toBeInstanceOf(OtherAccountError)
    release()
    await out
    expect(await database.tasks.count()).toBe(0)
    expect(await database.meta.toArray()).toEqual([])
  })
})

describe('what the sign-in page says of the data here', () => {
  it('masks the email, whatever its shape', () => {
    expect(maskEmail('sam@example.com')).toBe('s•••@e•••.com')
    expect(maskEmail(' a@b.co.uk ')).toBe('a•••@b•••.uk')
    expect(maskEmail('owner')).toBe('o•••@•••')
  })

  it('says how much would be lost', () => {
    const removalOf = (changes: number | 'all', trainResults = false) => removalWarning({ changes, trainResults })
    expect(removalOf(1)).toMatch(/^1 change was not uploaded and will be lost for good\./)
    expect(removalOf(3)).toMatch(/^3 changes were not uploaded/)
    expect(removalOf(0)).toMatch(/nothing is lost/)
    expect(removalOf(0, true)).not.toMatch(/nothing is lost/)
    expect(removalOf(0, true)).toMatch(/Recall, Sounds and Speak .* will be lost/)
    expect(removalOf(2, true)).toMatch(/^2 changes were not uploaded .* Recall, Sounds and Speak/)
    expect(removalOf('all')).toMatch(/may never have been uploaded/)
  })
})
