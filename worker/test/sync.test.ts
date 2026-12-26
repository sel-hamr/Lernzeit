import { SELF } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { MAX_PULL_CHANGES, type PullResponse, type PushResponse, type SyncChange } from '@lernzeit/core/sync'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearSyncData, deviceToken, seedOwner, syncFetch } from './helpers.ts'

let token: string

beforeEach(async () => {
  await seedOwner()
  await clearSyncData()
  token = await deviceToken()
})

function change(id: string, updatedAt: number, data: unknown = { id, front: `card ${id}` }, tbl = 'cards'): SyncChange {
  return { tbl, id, data, updatedAt, deleted: false } as SyncChange
}

function tombstone(id: string, updatedAt: number, tbl = 'cards'): SyncChange {
  return { tbl, id, data: null, updatedAt, deleted: true } as SyncChange
}

function pushRaw(body: string, as = token, type = 'application/json'): Promise<Response> {
  return syncFetch('https://x/api/sync/push', { method: 'POST', headers: { Authorization: `Bearer ${as}`, 'Content-Type': type }, body })
}

async function push(changes: unknown[], as = token): Promise<PushResponse> {
  const response = await pushRaw(JSON.stringify({ changes }), as)
  expect(response.status).toBe(200)
  return response.json<PushResponse>()
}

function pullRaw(query = '', as = token): Promise<Response> {
  return syncFetch(`https://x/api/sync/pull${query}`, { headers: { Authorization: `Bearer ${as}` } })
}

async function pull(cursor = '', limit?: number): Promise<PullResponse> {
  const params = new URLSearchParams({ cursor })
  if (limit !== undefined) params.set('limit', String(limit))
  const response = await pullRaw(`?${params}`)
  expect(response.status).toBe(200)
  return response.json<PullResponse>()
}

/** Every change from the start, page by page. */
async function pullAll(limit?: number): Promise<{ pages: PullResponse[]; changes: PullResponse['changes'] }> {
  const pages: PullResponse[] = []
  let cursor = ''
  for (;;) {
    const page = await pull(cursor, limit)
    pages.push(page)
    cursor = page.cursor
    if (!page.more) break
  }
  return { pages, changes: pages.flatMap((page) => page.changes) }
}

function reset(as = token): Promise<Response> {
  return syncFetch('https://x/api/sync/reset', { method: 'POST', headers: { Authorization: `Bearer ${as}`, 'Content-Type': 'application/json' }, body: '{}' })
}

describe('sync push and pull', () => {
  it('push then pull returns the record with its data and a seq', async () => {
    const data = { id: 'c1', front: 'der Hund', back: 'the dog', tags: ['animal'], due: null }
    expect(await push([change('c1', 1000, data)])).toEqual({ applied: 1 })

    const page = await pull()
    expect(page.more).toBe(false)
    expect(page.cursor).not.toBe('')
    expect(page.changes).toHaveLength(1)
    expect(page.changes[0]).toEqual({ tbl: 'cards', id: 'c1', data, updatedAt: 1000, deleted: false, seq: expect.any(Number) })
    expect(page.changes[0].seq).toBeGreaterThan(0)

    // Pulling from the returned cursor gives nothing new, and keeps the cursor.
    const next = await pull(page.cursor)
    expect(next).toEqual({ changes: [], cursor: page.cursor, more: false })
  })

  it('an older updatedAt does not replace a newer one; an equal one does', async () => {
    await push([change('c1', 2000, { id: 'c1', v: 'first' })])
    expect(await push([change('c1', 1999, { id: 'c1', v: 'older' })])).toEqual({ applied: 0 })
    expect((await pull()).changes.map((c) => c.data)).toEqual([{ id: 'c1', v: 'first' }])

    expect(await push([change('c1', 2000, { id: 'c1', v: 'same time' })])).toEqual({ applied: 1 })
    expect((await pull()).changes.map((c) => c.data)).toEqual([{ id: 'c1', v: 'same time' }])
  })

  it('a tombstone comes back as deleted with null data', async () => {
    await push([change('c1', 1000)])
    await push([tombstone('c1', 1001)])
    const { changes } = await pull()
    expect(changes).toEqual([{ tbl: 'cards', id: 'c1', data: null, updatedAt: 1001, deleted: true, seq: expect.any(Number) }])
    const row = await env.DB.prepare('SELECT data, deleted FROM records WHERE id = ?').bind('c1').first()
    expect(row).toEqual({ data: null, deleted: 1 })
  })

  it('pull pages: 1200 records with limit 500 come back in 3 pages, no duplicates, none missing', async () => {
    const ids = Array.from({ length: 1200 }, (_, i) => `card-${String(i).padStart(4, '0')}`)
    for (let batch = 0; batch < 3; batch++) {
      const slice = ids.slice(batch * 400, (batch + 1) * 400)
      expect(await push(slice.map((id) => change(id, 1000)))).toEqual({ applied: 400 })
    }
    const { pages, changes } = await pullAll(500)
    expect(pages.map((page) => page.changes.length)).toEqual([500, 500, 200])
    expect(pages.map((page) => page.more)).toEqual([true, true, false])
    const pulled = changes.map((c) => c.id)
    expect(new Set(pulled).size).toBe(1200)
    expect([...pulled].sort()).toEqual(ids)
  })

  it('records pushed in one batch share a seq and still page correctly with limit 1', async () => {
    await push([change('a', 1), change('b', 1, undefined, 'decks'), change('c', 1), change('d', 1, undefined, 'topics'), change('e', 1)])
    const { pages, changes } = await pullAll(1)
    expect(pages).toHaveLength(5)
    expect(pages.every((page) => page.changes.length === 1)).toBe(true)
    expect(new Set(changes.map((c) => c.seq)).size).toBe(1)
    // Ordered by (seq, tbl, id).
    expect(changes.map((c) => `${c.tbl}/${c.id}`)).toEqual(['cards/a', 'cards/c', 'cards/e', 'decks/b', 'topics/d'])
  })

  it('a later push gets a higher seq, and pulling from a cursor returns only what came after', async () => {
    await push([change('a', 1)])
    const first = await pull()
    await push([change('b', 1)])
    const next = await pull(first.cursor)
    expect(next.changes.map((c) => c.id)).toEqual(['b'])
    expect(next.changes[0].seq).toBeGreaterThan(first.changes[0].seq)
  })

  it('a limit over the maximum is capped', async () => {
    const ids = Array.from({ length: MAX_PULL_CHANGES + 1 }, (_, i) => `c${i}`)
    await push(ids.slice(0, 500).map((id) => change(id, 1)))
    await push(ids.slice(500).map((id) => change(id, 1)))
    const page = await pull('', 10_000)
    expect(page.changes).toHaveLength(MAX_PULL_CHANGES)
    expect(page.more).toBe(true)
  })

  it('two devices writing the same record: the newer one wins whatever the arrival order', async () => {
    const phone = await deviceToken('Phone')
    const laptop = await deviceToken('Laptop')

    // Newer first, older second.
    await push([change('x', 2000, { id: 'x', by: 'phone' })], phone)
    await push([change('x', 1000, { id: 'x', by: 'laptop' })], laptop)
    // Older first, newer second.
    await push([change('y', 1000, { id: 'y', by: 'phone' })], phone)
    await push([change('y', 2000, { id: 'y', by: 'laptop' })], laptop)

    const { changes } = await pull()
    const byId = Object.fromEntries(changes.map((c) => [c.id, c.data]))
    expect(byId).toEqual({ x: { id: 'x', by: 'phone' }, y: { id: 'y', by: 'laptop' } })
  })

  it('synced kv keys are accepted', async () => {
    expect(await push([{ tbl: 'kv', id: 'settings', data: { key: 'settings', value: {} }, updatedAt: 1, deleted: false }])).toEqual({ applied: 1 })
  })

  it('an empty push applies nothing', async () => {
    expect(await push([])).toEqual({ applied: 0 })
  })
})

describe('sync push refuses bad input', () => {
  async function expect400(changes: unknown[], message: RegExp): Promise<void> {
    const response = await pushRaw(JSON.stringify({ changes }))
    expect(response.status).toBe(400)
    const body = await response.json<{ error: string }>()
    expect(body.error).toMatch(message)
  }

  it('unknown table, kv key tour, 501 changes → 400', async () => {
    await expect400([change('a', 1, {}, 'nope')], /table/i)
    await expect400([{ tbl: 'kv', id: 'tour', data: { key: 'tour' }, updatedAt: 1, deleted: false }], /tour/)
    await expect400(Array.from({ length: 501 }, (_, i) => change(`c${i}`, 1)), /500/)
    expect((await pull()).changes).toEqual([])
  })

  it('an id longer than MAX_ID_LENGTH, or empty → 400', async () => {
    await expect400([change('x'.repeat(201), 1)], /id/i)
    await expect400([change('', 1)], /id/i)
  })

  it('a bad change shape → 400 naming that change, and nothing of the push is applied', async () => {
    const good = change('good', 1)
    const bad: unknown[] = [
      'not an object',
      null,
      { ...good, id: 5 },
      { ...good, tbl: 7 },
      { ...good, updatedAt: '1' },
      { ...good, updatedAt: -1 },
      { ...good, updatedAt: 1.5 },
      { ...good, updatedAt: Number.MAX_SAFE_INTEGER + 2 },
      { ...good, deleted: 'no' },
      { tbl: 'cards', id: 'c', updatedAt: 1, deleted: false },
      { ...good, data: null },
    ]
    for (const item of bad) {
      const response = await pushRaw(JSON.stringify({ changes: [good, item] }))
      expect(response.status, JSON.stringify(item)).toBe(400)
      expect((await response.json<{ error: string }>()).error).toMatch(/^Change 1\b/)
    }
    expect((await pull()).changes).toEqual([])
  })

  it('a body that is not { changes: [...] } → 400', async () => {
    for (const body of ['{nope', '[]', '{}', '{"changes":{}}', 'null']) {
      const response = await pushRaw(body)
      expect(response.status, body).toBe(400)
      expect(await response.json<{ error: string }>()).toEqual({ error: expect.any(String) })
    }
  })

  it('a record over MAX_RECORD_BYTES → 400', async () => {
    await expect400([change('big', 1, { id: 'big', text: 'x'.repeat(1_000_001) })], /big/)
  })

  it('a body over MAX_PUSH_BYTES → 413', async () => {
    const changes = Array.from({ length: 4 }, (_, i) => change(`c${i}`, 1, { id: `c${i}`, text: 'x'.repeat(400_000) }))
    const response = await pushRaw(JSON.stringify({ changes }))
    expect(response.status).toBe(413)
    expect((await response.json<{ error: string }>()).error).toMatch(/at most 1500000 bytes/)
    expect((await pull()).changes).toEqual([])
  })

  it('a push that would overflow what D1 takes in one value → 413', async () => {
    // Quotes are escaped once in the body and twice in what goes to D1.
    const changes = Array.from({ length: 2 }, (_, i) => change(`c${i}`, 1, { id: `c${i}`, text: '"'.repeat(350_000) }))
    const response = await pushRaw(JSON.stringify({ changes }))
    expect(response.status).toBe(413)
    expect((await response.json<{ error: string }>()).error).toMatch(/fewer changes/)
    expect((await pull()).changes).toEqual([])
  })

  it('push without a JSON Content-Type → 415', async () => {
    const response = await pushRaw(JSON.stringify({ changes: [change('a', 1)] }), token, 'text/plain')
    expect(response.status).toBe(415)
    expect((await pull()).changes).toEqual([])
  })

  it('a malformed cursor or limit → 400', async () => {
    const bad = ['nope', btoa('[1,2]'), btoa('{"a":1}'), btoa('[-1,"cards","a"]'), btoa('[1,"cards",3]')]
    for (const cursor of bad) {
      const response = await pullRaw(`?cursor=${encodeURIComponent(cursor)}`)
      expect(response.status, cursor).toBe(400)
    }
    for (const limit of ['0', '-3', 'abc', '1.5']) {
      expect((await pullRaw(`?limit=${limit}`)).status, limit).toBe(400)
    }
  })
})

describe('sync pull after the database went back in time', () => {
  it('a cursor ahead of the counter → 409 asking for a resync; a cursor at the counter pulls as usual', async () => {
    await push([change('a', 1000)])
    await push([change('b', 1000)])
    const { cursor } = await pull()
    expect((await pullRaw(`?cursor=${encodeURIComponent(cursor)}`)).status).toBe(200)

    // A Time Travel restore puts the counter and the records back to after the first push.
    await env.DB.batch([env.DB.prepare('DELETE FROM records WHERE seq > 1'), env.DB.prepare('UPDATE counters SET seq = 1')])
    const response = await pullRaw(`?cursor=${encodeURIComponent(cursor)}`)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'Resync needed', resync: true })
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    // Pulling from the start still works.
    expect((await pull()).changes.map((c) => c.id)).toEqual(['a'])
  })

  it('still 409 once another device pushed after the restore, because the cursor’s own record went back', async () => {
    await push([change('a', 1000)])
    await push([change('b', 1000)])
    const { cursor } = await pull()
    await env.DB.batch([env.DB.prepare('DELETE FROM records WHERE seq > 1'), env.DB.prepare('UPDATE counters SET seq = 1')])
    // The counter is back at the cursor's seq, but that seq now numbers another change.
    await push([change('c', 1000)])
    expect((await pullRaw(`?cursor=${encodeURIComponent(cursor)}`)).status).toBe(409)

    // A record changed again after the cursor was handed out is no reason to resync.
    const { cursor: fresh } = await pull()
    await push([change('c', 2000)])
    expect((await pull(fresh)).changes.map((ch) => ch.id)).toEqual(['c'])
  })

  it('with no counter at all, any cursor past the start → 409', async () => {
    await push([change('a', 1000)])
    const { cursor } = await pull()
    await clearSyncData()
    expect((await pullRaw(`?cursor=${encodeURIComponent(cursor)}`)).status).toBe(409)
    expect((await pull()).changes).toEqual([])
  })
})

describe('sync reset', () => {
  it('reset tombstones everything; a record pushed afterwards with a newer time is live', async () => {
    await push([change('a', 1000), change('b', 1000, undefined, 'decks'), tombstone('gone', 1000)])
    const goneBefore = (await pull()).changes.find((c) => c.id === 'gone')!

    const before = Date.now()
    const response = await reset()
    expect(response.status).toBe(200)
    const { at } = await response.json<{ at: number }>()
    expect(at).toBeGreaterThanOrEqual(before)
    expect(at).toBeLessThanOrEqual(Date.now())

    const { changes } = await pull()
    expect(changes.every((c) => c.deleted && c.data === null)).toBe(true)
    const byId = Object.fromEntries(changes.map((c) => [c.id, c]))
    expect(byId.a.updatedAt).toBe(at)
    expect(byId.b.updatedAt).toBe(at)
    // An existing tombstone is left as it was.
    expect(byId.gone).toEqual(goneBefore)

    await push([change('a', at + 1, { id: 'a', back: true })])
    const after = (await pull()).changes.find((c) => c.id === 'a')!
    expect(after).toMatchObject({ deleted: false, data: { back: true }, updatedAt: at + 1 })
  })

  it('reset without a JSON Content-Type → 415', async () => {
    const response = await syncFetch('https://x/api/sync/reset', { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
    expect(response.status).toBe(415)
  })
})

describe('sync responses', () => {
  it('need a session and are never cached, errors included', async () => {
    for (const [path, init] of [
      ['/api/sync/pull', {}],
      ['/api/sync/push', { method: 'POST' }],
      ['/api/sync/reset', { method: 'POST' }],
      ['/api/sync/reset-progress', { method: 'POST' }],
    ] as const) {
      const response = await SELF.fetch(`https://x${path}`, init)
      expect(response.status, path).toBe(401)
      expect(response.headers.get('Cache-Control'), path).toBe('no-store')
    }
    const ok = await pullRaw()
    expect(ok.status).toBe(200)
    expect(ok.headers.get('Cache-Control')).toBe('no-store')
    const pushed = await pushRaw(JSON.stringify({ changes: [] }))
    expect(pushed.headers.get('Cache-Control')).toBe('no-store')
    const bad = await pullRaw('?cursor=nope')
    expect(bad.status).toBe(400)
    expect(bad.headers.get('Cache-Control')).toBe('no-store')
    expect((await reset()).headers.get('Cache-Control')).toBe('no-store')
  })
})

describe('apps that are not updated', () => {
  const MESSAGE = 'Update Lernzeit to keep syncing. Your changes are safe on this device.'
  const json = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
  const routes: [string, RequestInit][] = [
    ['/api/sync/pull', {}],
    ['/api/sync/push', { ...json, body: JSON.stringify({ changes: [change('late', 5)] }) }],
    ['/api/sync/reset', json],
    ['/api/sync/reset-progress', json],
  ]
  const ask = (path: string, init: RequestInit, version?: string) => {
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${token}`)
    if (version !== undefined) headers.set('X-Lernzeit-Sync', version)
    return SELF.fetch(`https://x${path}`, { ...init, headers })
  }

  it.each([['no version', undefined], ['one that is too low', '0'], ['one that is not a number', 'new'], ['an empty one', '']])('are refused with 426 on every sync request with %s, and nothing is stored', async (_name, version) => {
    await push([change('kept', 1)])
    for (const [path, init] of routes) {
      const response = await ask(path, init, version)
      expect(response.status, path).toBe(426)
      expect(await response.json(), path).toEqual({ error: MESSAGE })
      expect(response.headers.get('Cache-Control'), path).toBe('no-store')
    }
    const { changes } = await pullAll()
    expect(changes.map((c) => [c.id, c.deleted])).toEqual([['kept', false]])
  })

  it('sync again from the same cursor once updated', async () => {
    await push([change('a', 1)])
    const { cursor } = await pull()
    await push([change('b', 2)])
    expect((await ask(`/api/sync/pull?cursor=${cursor}`, {})).status).toBe(426)
    expect((await pull(cursor)).changes.map((c) => c.id)).toEqual(['b'])
  })

  it('takes an app newer than the Worker', async () => {
    expect((await ask('/api/sync/pull', {}, '999')).status).toBe(200)
  })

  it('can still sign in, ask who is signed in, and sign out', async () => {
    const old = await deviceToken('Old phone')
    const headers = { Authorization: `Bearer ${old}` }
    expect(await (await SELF.fetch('https://x/api/auth/status', { headers })).json()).toMatchObject({ signedIn: true })
    expect((await SELF.fetch('https://x/api/auth/logout', { method: 'POST', headers })).status).toBeLessThan(300)
    // Signed out: an old app is told so, rather than to update.
    expect((await SELF.fetch('https://x/api/sync/pull', { headers })).status).toBe(401)
  })
})

describe('sync push checks that data matches its id', () => {
  async function refused(changes: unknown[], message: RegExp): Promise<void> {
    const response = await pushRaw(JSON.stringify({ changes }))
    expect(response.status).toBe(400)
    expect((await response.json<{ error: string }>()).error).toMatch(message)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect((await pull()).changes).toEqual([])
  }

  it('data that is an array, a string or a number → 400 naming the change', async () => {
    for (const data of [[], 'x', 5]) await refused([change('ok', 1), change('a', 1, data)], /^Change 1 /)
  })

  it('data with another id → 400', async () => {
    await refused([change('a', 1, { id: 'other' })], /^Change 0 .*"a"/)
    await refused([change('a', 1, { front: 'no id' })], /^Change 0 /)
  })

  it('a kv value whose key is not the change id → 400', async () => {
    await refused([{ tbl: 'kv', id: 'settings', data: { key: 'seeded', value: 1 }, updatedAt: 1, deleted: false }], /^Change 0 .*key/)
  })
})

describe('a device whose clock is fast', () => {
  const DAY = 24 * 60 * 60 * 1000

  it('does not beat an edit another device makes later', async () => {
    const before = Date.now()
    await push([change('c1', before + DAY, { id: 'c1', by: 'phone' })])
    const { changes, cursor } = await pull()
    expect(changes[0].updatedAt).toBeLessThan(Date.now() + 60_000)
    expect(changes[0].updatedAt).toBeGreaterThanOrEqual(before)

    // The laptop pulled that, and edits the same record after the few seconds a clock may be off.
    await env.DB.prepare('UPDATE records SET updated_at = updated_at - 60000').run()
    expect(await push([change('c1', Date.now(), { id: 'c1', by: 'laptop' })])).toEqual({ applied: 1 })
    expect((await pull(cursor)).changes.map((c) => c.data)).toEqual([{ id: 'c1', by: 'laptop' }])
  })

  it('a time in the future that was stored before gives way to the next edit', async () => {
    await push([change('c1', 1)])
    await env.DB.prepare('UPDATE records SET updated_at = ?').bind(Date.now() + DAY).run()
    expect(await push([change('c1', Date.now(), { id: 'c1', v: 'later' })])).toEqual({ applied: 1 })
    expect((await pull()).changes[0].data).toEqual({ id: 'c1', v: 'later' })
  })

  it('a time a moment ahead is kept as it is', async () => {
    const at = Date.now() + 2_000
    await push([change('c1', at)])
    expect((await pull()).changes[0].updatedAt).toBe(at)
  })
})

describe('a record stored with a time far ahead, before times were brought back', () => {
  const FAR = Date.UTC(2090, 0, 1)

  it('is handed out with a time near now, once, and gives way to an edit made after that', async () => {
    await push([change('c1', 1000, { id: 'c1', v: 'old' }), change('c2', 1000)])
    await env.DB.prepare("UPDATE records SET updated_at = ? WHERE id = 'c1'").bind(FAR).run()
    const { changes, cursor } = await pull()
    const times = Object.fromEntries(changes.map((c) => [c.id, c.updatedAt]))
    expect(times.c1).toBeLessThanOrEqual(Date.now() + 5_000)
    expect(times.c1).toBeGreaterThan(Date.now() - 60_000)
    expect(times.c2).toBe(1000)
    // The cursor goes by number, not by time: nothing comes twice.
    expect(await pull(cursor)).toEqual({ changes: [], cursor, more: false })
    // A device that stamps its edit just after what it pulled wins, and settles too.
    expect(await push([change('c1', times.c1 + 1, { id: 'c1', v: 'new' })])).toEqual({ applied: 1 })
    const next = await pull(cursor)
    expect(next.changes.map((c) => c.data)).toEqual([{ id: 'c1', v: 'new' }])
    expect((await pull(next.cursor)).changes).toEqual([])
  })
})

describe('a pushed change that lost to a newer record', () => {
  it('has the winner pulled again by the device that pushed it, though its cursor was past it', async () => {
    await push([change('c1', 2000, { id: 'c1', by: 'phone' }), change('other', 1000)])
    const { cursor } = await pull()
    expect(await push([change('c1', 1500, { id: 'c1', by: 'laptop' }), change('new', 1500)])).toEqual({ applied: 1 })
    const { changes } = await pull(cursor)
    expect(changes.map((c) => [c.id, c.data, c.updatedAt])).toEqual([
      ['c1', { id: 'c1', by: 'phone' }, 2000],
      ['new', { id: 'new', front: 'card new' }, 1500],
    ])
  })

  it('has a winning delete pulled again too', async () => {
    await push([tombstone('c1', 2000)])
    const { cursor } = await pull()
    await push([change('c1', 1500)])
    expect((await pull(cursor)).changes).toEqual([{ tbl: 'cards', id: 'c1', data: null, updatedAt: 2000, deleted: true, seq: expect.any(Number) }])
  })
})
