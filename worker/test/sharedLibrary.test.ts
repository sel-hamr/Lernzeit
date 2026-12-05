import { SELF } from 'cloudflare:test'
import type { PullResponse, SyncChange } from '@lernzeit/core/sync'
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { createD1Store } from '../src/store.ts'
import { PASSWORD, clearSyncData, deviceToken, login, seedOwner, seedUser } from './helpers.ts'

// One shared Library that only Admins change, and Progress per User (docs/adr/0001).
let admin: string
let sam: string
let lea: string

async function tokenFor(email: string): Promise<string> {
  const response = await login({ email, password: PASSWORD, device: { name: 'Phone' } })
  return (await response.json<{ token: string }>()).token
}

beforeEach(async () => {
  await seedOwner()
  await clearSyncData()
  await seedUser({ id: 'sam', email: 'sam@example.com', role: 'normal' })
  await seedUser({ id: 'lea', email: 'lea@example.com', role: 'normal' })
  admin = await deviceToken()
  sam = await tokenFor('sam@example.com')
  lea = await tokenFor('lea@example.com')
})

const card = (id: string, updatedAt = 1): SyncChange => ({ tbl: 'cards', id, data: { id, deckId: 'd1', german: id }, updatedAt, deleted: false })
const task = (id: string, updatedAt = 1): SyncChange => ({ tbl: 'tasks', id, data: { id, title: id }, updatedAt, deleted: false })

function push(changes: SyncChange[], as: string): Promise<Response> {
  return SELF.fetch('https://x/api/sync/push', {
    method: 'POST',
    headers: { Authorization: `Bearer ${as}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ changes }),
  })
}

/** Every record the User pulls from the start, as "tbl/id". */
async function pulled(as: string): Promise<string[]> {
  const ids: string[] = []
  let cursor = ''
  for (;;) {
    const response = await SELF.fetch(`https://x/api/sync/pull?cursor=${cursor}&limit=2`, { headers: { Authorization: `Bearer ${as}` } })
    expect(response.status).toBe(200)
    const page = await response.json<PullResponse>()
    ids.push(...page.changes.map((change) => `${change.tbl}/${change.id}`))
    cursor = page.cursor
    if (!page.more) return ids.sort()
  }
}

describe('the shared Library', () => {
  it("an Admin's new card reaches every Normal user", async () => {
    expect((await push([card('der-topf')], admin)).status).toBe(200)
    expect(await pulled(sam)).toEqual(['cards/der-topf'])
    expect(await pulled(lea)).toEqual(['cards/der-topf'])
  })

  it("a Normal user's Library change is refused, naming the change, and nothing of that push is stored", async () => {
    const response = await push([task('t1'), card('die-gabel')], sam)
    expect(response.status).toBe(403)
    expect(((await response.json()) as { error: string }).error).toMatch(/^Change 1 \(cards\/die-gabel\)/)
    expect(await pulled(admin)).toEqual([])
    expect(await pulled(sam)).toEqual([])
  })

  it("a Normal user's Progress syncs to their own devices", async () => {
    expect((await push([task('t1')], sam)).status).toBe(200)
    expect(await pulled(await tokenFor('sam@example.com'))).toEqual(['tasks/t1'])
  })

  it("Users never pull each other's Progress", async () => {
    await push([task('admin-task')], admin)
    await push([task('sam-task')], sam)
    await push([task('lea-task')], lea)
    expect(await pulled(admin)).toEqual(['tasks/admin-task'])
    expect(await pulled(sam)).toEqual(['tasks/sam-task'])
    expect(await pulled(lea)).toEqual(['tasks/lea-task'])
  })

  it('a pull pages through the Library and the User’s own Progress together, each record once', async () => {
    await push([card('c1'), card('c2'), card('c3')], admin)
    await push([task('t1'), task('t2')], sam)
    await push([card('c4')], admin)
    expect(await pulled(sam)).toEqual(['cards/c1', 'cards/c2', 'cards/c3', 'cards/c4', 'tasks/t1', 'tasks/t2'])
  })

  it('two Users can hold Progress records with the same id', async () => {
    await push([task('same')], sam)
    await push([{ ...task('same', 2), data: { id: 'same', title: 'Lea’s' } }], lea)
    const response = await SELF.fetch('https://x/api/sync/pull', { headers: { Authorization: `Bearer ${sam}` } })
    const page = await response.json<PullResponse>()
    expect(page.changes.map((change) => change.data)).toEqual([{ id: 'same', title: 'same' }])
  })
})

describe('Library images', () => {
  const put = (id: string, as: string) =>
    SELF.fetch(`https://x/api/images/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${as}`, 'Content-Type': 'image/png' }, body: new Uint8Array([1, 2, 3]) })

  it('an Admin uploads an image and a Normal user reads it', async () => {
    expect((await put('img1', admin)).status).toBe(204)
    const got = await SELF.fetch('https://x/api/images/img1', { headers: { Authorization: `Bearer ${sam}` } })
    expect(got.status).toBe(200)
    expect([...new Uint8Array(await got.arrayBuffer())]).toEqual([1, 2, 3])
  })

  it("a Normal user's image upload is refused", async () => {
    expect((await put('img2', sam)).status).toBe(403)
    expect((await SELF.fetch('https://x/api/images/img2', { headers: { Authorization: `Bearer ${admin}` } })).status).toBe(404)
  })
})

describe('Claude (MCP) writes', () => {
  it("a card an Admin's Claude makes reaches a Normal user, and its Progress stays the Admin's", async () => {
    const store = await createD1Store(env.DB, 'owner')
    store.put('cards', { id: 'der-loeffel', deckId: 'd1', german: 'der Löffel' })
    store.put('reviews', { id: 'der-loeffel:enToDe', cardId: 'der-loeffel' })
    await store.commit()
    expect(await pulled(sam)).toEqual(['cards/der-loeffel'])
    expect(await pulled(admin)).toEqual(['cards/der-loeffel', 'reviews/der-loeffel:enToDe'])
  })
})
