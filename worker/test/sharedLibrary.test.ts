import { SELF } from 'cloudflare:test'
import type { PullResponse, SyncChange } from '@lernzeit/core/sync'
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { createD1Store } from '../src/store.ts'
import { PASSWORD, clearSyncData, deviceToken, login, seedOwner, seedUser, syncFetch } from './helpers.ts'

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
const learning = (value: string, updatedAt = 1): SyncChange => ({ tbl: 'kv', id: 'learningLanguage', data: { key: 'learningLanguage', value }, updatedAt, deleted: false })
const task = (id: string, updatedAt = 1): SyncChange => ({ tbl: 'tasks', id, data: { id, title: id }, updatedAt, deleted: false })

function push(changes: SyncChange[], as: string): Promise<Response> {
  return syncFetch('https://x/api/sync/push', {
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
    const response = await syncFetch(`https://x/api/sync/pull?cursor=${cursor}&limit=2`, { headers: { Authorization: `Bearer ${as}` } })
    expect(response.status).toBe(200)
    const page = await response.json<PullResponse>()
    ids.push(...page.changes.map((change) => `${change.tbl}/${change.id}`))
    cursor = page.cursor
    if (!page.more) return ids.sort()
  }
}

/** The changes the User pulls after `cursor` (one page), and the cursor after them. */
async function changesAfter(cursor: string, as: string): Promise<{ changes: PullResponse['changes']; cursor: string }> {
  const response = await syncFetch(`https://x/api/sync/pull?cursor=${cursor}`, { headers: { Authorization: `Bearer ${as}` } })
  const page = await response.json<PullResponse>()
  return { changes: page.changes, cursor: page.cursor }
}

/** The User's live records, as "tbl/id". */
async function live(as: string): Promise<string[]> {
  const { changes } = await changesAfter('', as)
  return changes
    .filter((change) => !change.deleted)
    .map((change) => `${change.tbl}/${change.id}`)
    .sort()
}

const progress = (tbl: 'reviews' | 'reviewLogs' | 'drillStats', id: string, cardId: string): SyncChange => ({ tbl, id, data: { id, cardId }, updatedAt: 1, deleted: false })
const progressOn = (cardId: string) => [progress('reviews', `${cardId}:enToDe`, cardId), progress('reviewLogs', `log-${cardId}`, cardId), progress('drillStats', `drill-${cardId}`, cardId)]
const progressIds = (cardId: string) => [`drillStats/drill-${cardId}`, `reviewLogs/log-${cardId}`, `reviews/${cardId}:enToDe`]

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
    const response = await syncFetch('https://x/api/sync/pull', { headers: { Authorization: `Bearer ${sam}` } })
    const page = await response.json<PullResponse>()
    expect(page.changes.map((change) => change.data)).toEqual([{ id: 'same', title: 'same' }])
  })
})

describe('the current Learning language', () => {
  const learns = (language: string): SyncChange => ({ tbl: 'kv', id: 'learningLanguage', data: { key: 'learningLanguage', value: language }, updatedAt: 1, deleted: false })

  it('is saved per User, whatever their role', async () => {
    expect((await push([learns('fr')], sam)).status).toBe(200)
    expect((await push([learns('en')], admin)).status).toBe(200)
    const language = async (as: string) => (await changesAfter('', as)).changes.filter((c) => c.id === 'learningLanguage').map((c) => c.data)
    expect(await language(sam)).toEqual([{ key: 'learningLanguage', value: 'fr' }])
    expect(await language(admin)).toEqual([{ key: 'learningLanguage', value: 'en' }])
    expect(await language(lea)).toEqual([])
  })
})

describe('Private topics', () => {
  const privateTopic = (id: string, name: string): SyncChange => ({
    tbl: 'privateTopics',
    id,
    data: { id, name, color: 'sage', archived: false, order: 0, createdAt: 1 },
    updatedAt: 1,
    deleted: false,
  })
  const goal = (topicId: string): SyncChange => ({ tbl: 'goals', id: topicId, data: { id: topicId, goalMinutes: {}, goalHistory: [], updatedAt: 1 }, updatedAt: 1, deleted: false })

  it("a Normal user's Private topic, with its Goal, is their Progress: the push is taken and reaches their own devices", async () => {
    expect((await push([privateTopic('pt-gym', 'Gym'), goal('pt-gym')], sam)).status).toBe(200)
    expect(await pulled(await tokenFor('sam@example.com'))).toEqual(['goals/pt-gym', 'privateTopics/pt-gym'])
  })

  it('other Users never pull it, Admins included', async () => {
    await push([privateTopic('pt-gym', 'Gym')], sam)
    await push([privateTopic('pt-chess', 'Chess')], admin)
    expect(await pulled(admin)).toEqual(['privateTopics/pt-chess'])
    expect(await pulled(lea)).toEqual([])
    expect(await pulled(sam)).toEqual(['privateTopics/pt-gym'])
  })
})

describe('Sentences', () => {
  const sentence = (id: string, german: string): SyncChange => ({
    tbl: 'sentences',
    id,
    data: { id, german, translation: 'x', grammar: [], words: [], createdAt: 1, updatedAt: 1 },
    updatedAt: 1,
    deleted: false,
  })
  const study = (id: string): SyncChange => ({ tbl: 'sentenceStudy', id, data: { id, seenCount: 1, seenAt: 1, updatedAt: 1 }, updatedAt: 1, deleted: false })
  function resetProgress(as: string): Promise<Response> {
    return syncFetch('https://x/api/sync/reset-progress', { method: 'POST', headers: { Authorization: `Bearer ${as}`, 'Content-Type': 'application/json' }, body: '{}' })
  }

  it("a Normal user's Sentence, with how often they saw it, is their Progress: the push is taken and reaches their own devices", async () => {
    expect((await push([sentence('s1', 'Wo ist der Bahnhof?'), study('s1')], sam)).status).toBe(200)
    expect(await pulled(await tokenFor('sam@example.com'))).toEqual(['sentenceStudy/s1', 'sentences/s1'])
  })

  it('other Users never pull them, Admins included', async () => {
    await push([sentence('s1', 'Wo ist der Bahnhof?'), study('s1')], sam)
    await push([sentence('s2', 'Ich habe Hunger.')], admin)
    expect(await pulled(admin)).toEqual(['sentences/s2'])
    expect(await pulled(lea)).toEqual([])
  })

  it('Reset my Progress clears them', async () => {
    await push([sentence('s1', 'Wo ist der Bahnhof?'), study('s1')], sam)
    expect((await resetProgress(sam)).status).toBe(200)
    expect(await live(sam)).toEqual([])
  })

  it('removing a User removes theirs and keeps everyone else’s', async () => {
    await push([sentence('s1', 'Wo ist der Bahnhof?'), study('s1')], sam)
    await push([sentence('s2', 'Ich habe Hunger.'), study('s2')], lea)
    const response = await SELF.fetch('https://x/api/users/sam', { method: 'DELETE', headers: { Authorization: `Bearer ${admin}` } })
    expect(response.status).toBe(204)
    const left = await env.DB.prepare("SELECT owner, tbl, id FROM records WHERE tbl IN ('sentences', 'sentenceStudy') ORDER BY owner, tbl, id").all()
    expect(left.results).toEqual([
      { owner: 'lea', tbl: 'sentenceStudy', id: 's2' },
      { owner: 'lea', tbl: 'sentences', id: 's2' },
    ])
  })

  it("Delete all data clears the Admin's own, and keeps a Normal user's", async () => {
    await push([sentence('s1', 'Wo ist der Bahnhof?'), study('s1')], sam)
    await push([sentence('s2', 'Ich habe Hunger.'), study('s2')], admin)
    const response = await syncFetch('https://x/api/sync/reset', { method: 'POST', headers: { Authorization: `Bearer ${admin}`, 'Content-Type': 'application/json' }, body: '{}' })
    expect(response.status).toBe(200)
    expect(await live(admin)).toEqual([])
    expect(await live(sam)).toEqual(['sentenceStudy/s1', 'sentences/s1'])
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
    const store = await createD1Store(env.DB, 'owner', 'admin')
    store.put('cards', { id: 'der-loeffel', deckId: 'd1', german: 'der Löffel' })
    store.put('reviews', { id: 'der-loeffel:enToDe', cardId: 'der-loeffel' })
    await store.commit()
    expect(await pulled(sam)).toEqual(['cards/der-loeffel'])
    expect(await pulled(admin)).toEqual(['cards/der-loeffel', 'reviews/der-loeffel:enToDe'])
  })
})

describe('deleting a Library card', () => {
  const tombstone = (id: string, updatedAt = 2): SyncChange => ({ tbl: 'cards', id, data: null, updatedAt, deleted: true })

  beforeEach(async () => {
    await push([card('c1'), card('c2')], admin)
    await push([...progressOn('c1'), ...progressOn('c2')], admin)
    await push([...progressOn('c1'), ...progressOn('c2')], sam)
  })

  it("deletes every User's reviews, review logs and drill scores on it in the same write, so each device pulls the deletes", async () => {
    const before = await changesAfter('', sam)

    expect((await push([tombstone('c1')], admin)).status).toBe(200)

    const { changes } = await changesAfter(before.cursor, sam)
    expect(changes.map((change) => `${change.tbl}/${change.id}`).sort()).toEqual(['cards/c1', ...progressIds('c1')])
    expect(changes.every((change) => change.deleted && change.data === null && change.seq === changes[0].seq)).toBe(true)
    expect(await live(sam)).toEqual(['cards/c2', ...progressIds('c2')])
    expect(await live(admin)).toEqual(['cards/c2', ...progressIds('c2')])
  })

  it("editing a card keeps everyone's Progress, and so does a delete older than the card's last edit", async () => {
    expect((await push([{ ...card('c1', 3), data: { id: 'c1', deckId: 'd2', german: 'der Topf' } }], admin)).status).toBe(200)
    expect((await push([tombstone('c1', 2)], admin)).status).toBe(200)
    expect(await live(sam)).toEqual(['cards/c1', 'cards/c2', ...progressIds('c1'), ...progressIds('c2')].sort())
    expect(await live(admin)).toEqual(['cards/c1', 'cards/c2', ...progressIds('c1'), ...progressIds('c2')].sort())
  })

  it('Progress pushed after the card was deleted stays: losing it is worse than a review the queues leave out', async () => {
    expect((await push([tombstone('c1', 5)], admin)).status).toBe(200)
    const late = progressOn('c1').map((change) => ({ ...change, updatedAt: 9 }))
    expect((await push(late, sam)).status).toBe(200)
    expect(await live(sam)).toEqual(['cards/c2', ...progressIds('c1'), ...progressIds('c2')].sort())
  })

  it('Progress pushed with, or after, the card an Admin brings back stays', async () => {
    await push([tombstone('c1', 5)], admin)
    const back = progressOn('c1').map((change) => ({ ...change, updatedAt: 9 }))
    await push([...back, card('c1', 9)], admin)
    expect(await live(admin)).toEqual(['cards/c1', 'cards/c2', ...progressIds('c1'), ...progressIds('c2')].sort())
    await push(back, sam)
    expect(await live(sam)).toEqual(['cards/c1', 'cards/c2', ...progressIds('c1'), ...progressIds('c2')].sort())
  })

  it("an Admin's Claude deleting a card deletes every User's Progress on it too", async () => {
    const store = await createD1Store(env.DB, 'owner', 'admin')
    store.remove('cards', 'c2')
    await store.commit()
    expect(await live(sam)).toEqual(['cards/c1', ...progressIds('c1')])
    expect(await live(lea)).toEqual(['cards/c1'])
  })
})

describe('Delete all data and restore (POST /api/sync/reset)', () => {
  function reset(as: string, body: unknown = {}): Promise<Response> {
    return syncFetch('https://x/api/sync/reset', { method: 'POST', headers: { Authorization: `Bearer ${as}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  }

  it('is refused for a Normal user, and nothing changes', async () => {
    await push([card('c1')], admin)
    await push([task('sam-task')], sam)

    const response = await reset(sam)
    expect(response.status).toBe(403)
    expect(((await response.json()) as { error: string }).error).toMatch(/Admin/)

    expect(await live(sam)).toEqual(['cards/c1', 'tasks/sam-task'])
  })

  it("from an Admin deletes the Library, their own Progress and every User's Progress on its cards, and keeps the rest of other Users' Progress", async () => {
    await push([card('c1'), card('c2')], admin)
    await push([...progressOn('c1'), task('admin-task')], admin)
    await push([...progressOn('c1'), ...progressOn('c2'), task('sam-task')], sam)
    const before = await changesAfter('', sam)

    expect((await reset(admin)).status).toBe(200)

    // Sam's devices pull the deletes.
    const { changes } = await changesAfter(before.cursor, sam)
    expect(changes.map((change) => `${change.tbl}/${change.id}`).sort()).toEqual(['cards/c1', 'cards/c2', ...progressIds('c1'), ...progressIds('c2')].sort())
    expect(changes.every((change) => change.deleted)).toBe(true)
    expect(await live(sam)).toEqual(['tasks/sam-task'])
    expect(await live(admin)).toEqual([])
  })

  it("for a restore keeps every User's Progress on the cards the backup brings back", async () => {
    await push([card('c1'), card('c2')], admin)
    await push([...progressOn('c1'), ...progressOn('c2')], sam)

    expect((await reset(admin, { keepCards: ['c1'] })).status).toBe(200)
    // The restore then uploads the backup, c1 among it.
    expect((await push([card('c1', Date.now() + 1000)], admin)).status).toBe(200)

    expect(await live(sam)).toEqual(['cards/c1', ...progressIds('c1')])
  })

  it('for a restore keeps what a User rates before its cards are back, stale pushes included', async () => {
    await push([card('c1')], admin)
    await push(progressOn('c1').map((change) => ({ ...change, updatedAt: 5 })), sam)
    expect((await reset(admin, { keepCards: ['c1'] })).status).toBe(200)

    // The Admin's upload is still waiting. Sam sends an offline day's work: a new rating, and one older than what is stored.
    const [review, log, drill] = progressOn('c1')
    await push([{ ...review, updatedAt: 9 }, { ...log, id: 'log-new', data: { id: 'log-new', cardId: 'c1' }, updatedAt: 9 }, { ...drill, updatedAt: 1 }], sam)
    await push([card('c1', Date.now() + 1000)], admin)
    expect(await live(sam)).toEqual(['cards/c1', 'reviewLogs/log-new', ...progressIds('c1')].sort())
  })

  it("keeps the Admin's current Learning language, which a restore then replaces with the backup's", async () => {
    await push([card('c1'), learning('fr')], admin)
    await push([learning('en')], sam)
    const { at } = await (await reset(admin)).json<{ at: number }>()
    expect(await live(admin)).toEqual(['kv/learningLanguage'])
    expect(await live(sam)).toEqual(['kv/learningLanguage'])

    await push([learning('de', at + 1)], admin)
    expect((await changesAfter('', admin)).changes.find((change) => change.tbl === 'kv')).toMatchObject({ data: { value: 'de' } })
  })

  it('refuses keepCards that is not a list of card ids', async () => {
    for (const body of [{ keepCards: 'c1' }, { keepCards: [1] }, { keepCards: [''] }]) {
      expect((await reset(admin, body)).status, JSON.stringify(body)).toBe(400)
    }
  })
})

describe('Reset my Progress (POST /api/sync/reset-progress)', () => {
  function resetProgress(as: string): Promise<Response> {
    return syncFetch('https://x/api/sync/reset-progress', { method: 'POST', headers: { Authorization: `Bearer ${as}`, 'Content-Type': 'application/json' }, body: '{}' })
  }

  beforeEach(async () => {
    await push([card('c1')], admin)
    await push([...progressOn('c1'), task('admin-task')], admin)
    await push([...progressOn('c1'), task('sam-task')], sam)
    await push([...progressOn('c1'), task('lea-task')], lea)
  })

  it("clears a Normal user's Progress on all their devices, and leaves the Library and other Users alone", async () => {
    const phone = await tokenFor('sam@example.com')
    const before = await changesAfter('', phone)

    const response = await resetProgress(sam)
    expect(response.status).toBe(200)
    const { at } = await response.json<{ at: number }>()

    // Sam's other device pulls the deletes, stamped with the reset's time.
    const { changes } = await changesAfter(before.cursor, phone)
    expect(changes.map((change) => `${change.tbl}/${change.id}`).sort()).toEqual([...progressIds('c1'), 'tasks/sam-task'].sort())
    expect(changes.every((change) => change.deleted && change.updatedAt === at)).toBe(true)
    expect(await live(sam)).toEqual(['cards/c1'])
    expect(await live(lea)).toEqual(['cards/c1', ...progressIds('c1'), 'tasks/lea-task'].sort())
    expect(await live(admin)).toEqual(['cards/c1', ...progressIds('c1'), 'tasks/admin-task'].sort())
  })

  it("keeps the User's current Learning language, and none of their other settings", async () => {
    const settings: SyncChange = { tbl: 'kv', id: 'settings', data: { key: 'settings', value: {} }, updatedAt: 1, deleted: false }
    await push([learning('fr'), settings], sam)
    expect((await resetProgress(sam)).status).toBe(200)
    expect(await live(sam)).toEqual(['cards/c1', 'kv/learningLanguage'])
  })

  it("clears an Admin's own Progress and keeps the Library", async () => {
    expect((await resetProgress(admin)).status).toBe(200)
    expect(await live(admin)).toEqual(['cards/c1'])
    expect(await live(sam)).toEqual(['cards/c1', ...progressIds('c1'), 'tasks/sam-task'].sort())
  })
})
