import { SELF, applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import type { PullResponse } from '@lernzeit/core/sync'
import { beforeAll, describe, expect, it } from 'vitest'
import { hashPassword } from '../src/password.ts'
import { EMAIL, FIXED_SALT, PASSWORD, login, syncFetch } from './helpers.ts'

// A database as it is after Users came (0004) and before the shared Library: the Admin's library
// and Progress all under their own id with their own counter, a phone that has pulled all of it,
// and a Normal user who signed in early and pushed a deck and a task of their own.
const PHONE_TOKEN = 'p'.repeat(43)

async function sha256Hex(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** A pull cursor as the server hands them out: base64url of the JSON of [seq, tbl, id]. */
function cursorOf(seq: number, tbl: string, id: string): string {
  return btoa(JSON.stringify([seq, tbl, id])).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

const record = (owner: string, tbl: string, id: string, data: object, seq: number) =>
  env.DB.prepare('INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq) VALUES (?, ?, ?, ?, 1, 0, ?)').bind(owner, tbl, id, JSON.stringify(data), seq)

beforeAll(async () => {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{
    name: string
  }>()
  await env.DB.batch(results.map(({ name }) => env.DB.prepare(`DROP TABLE "${name}"`)))
  await applyD1Migrations(
    env.DB,
    env.TEST_MIGRATIONS.filter((migration) => migration.name < '0005'),
  )

  const stored = await hashPassword(PASSWORD, FIXED_SALT)
  const user = (id: string, email: string, role: string) =>
    env.DB.prepare('INSERT INTO users (id, email, role, pass_hash, pass_salt, iterations, password_set_at) VALUES (?, ?, ?, ?, ?, ?, 1)').bind(
      id,
      email,
      role,
      stored.hash,
      stored.salt,
      stored.iterations,
    )
  await env.DB.batch([
    user('owner', EMAIL, 'admin'),
    user('sam', 'sam@example.com', 'normal'),
    env.DB.prepare("INSERT INTO auth_tokens (token_hash, user_id, kind, name, created_at, last_used_at) VALUES (?, 'owner', 'device', 'Pixel 8', 1, 1)").bind(
      await sha256Hex(PHONE_TOKEN),
    ),
    record('owner', 'decks', 'd1', { id: 'd1', name: 'Küche' }, 1),
    record('owner', 'cards', 'c1', { id: 'c1', deckId: 'd1' }, 2),
    record('owner', 'images', 'i1', { id: 'i1', type: 'image/png' }, 2),
    record('owner', 'reviews', 'r1', { id: 'r1', cardId: 'c1' }, 3),
    record('owner', 'tasks', 't1', { id: 't1', title: 'Lesen' }, 4),
    env.DB.prepare("INSERT INTO counters (owner, seq) VALUES ('owner', 4)"),
    env.DB.prepare("INSERT INTO blobs (owner, id, type, bytes) VALUES ('owner', 'i1', 'image/png', x'010203')"),
    record('sam', 'decks', 'sams-deck', { id: 'sams-deck', name: 'Mine' }, 1),
    record('sam', 'tasks', 'sams-task', { id: 'sams-task', title: 'Mine' }, 2),
    env.DB.prepare("INSERT INTO counters (owner, seq) VALUES ('sam', 2)"),
  ])

  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
})

async function tokenFor(email: string): Promise<string> {
  return (await (await login({ email, password: PASSWORD, device: { name: 'Phone' } })).json<{ token: string }>()).token
}

async function pullFrom(cursor: string, token: string): Promise<{ status: number; ids: string[] }> {
  const response = await syncFetch(`https://x/api/sync/pull?cursor=${cursor}`, { headers: { Authorization: `Bearer ${token}` } })
  if (response.status !== 200) return { status: response.status, ids: [] }
  const page = await response.json<PullResponse>()
  return { status: 200, ids: page.changes.map((change) => `${change.tbl}/${change.id}`).sort() }
}

describe('moving the Library into one shared partition', () => {
  it("the Admin's phone pulls on from its cursor with no resync and nothing again", async () => {
    expect(await pullFrom(cursorOf(4, 'tasks', 't1'), PHONE_TOKEN)).toEqual({ status: 200, ids: [] })
  })

  it('the Admin still pulls their whole library and Progress, each record once', async () => {
    expect((await pullFrom('', PHONE_TOKEN)).ids).toEqual(['cards/c1', 'decks/d1', 'images/i1', 'reviews/r1', 'tasks/t1'])
  })

  it("a Normal user pulls the Admin's library as the shared Library, and keeps only their own Progress", async () => {
    expect((await pullFrom('', await tokenFor('sam@example.com'))).ids).toEqual(['cards/c1', 'decks/d1', 'images/i1', 'tasks/sams-task'])
  })

  it("the Admin's images are the Library's, and a Normal user reads them", async () => {
    const got = await SELF.fetch('https://x/api/images/i1', { headers: { Authorization: `Bearer ${await tokenFor('sam@example.com')}` } })
    expect(got.status).toBe(200)
    expect([...new Uint8Array(await got.arrayBuffer())]).toEqual([1, 2, 3])
  })

  it("the Admin's phone gets the next write after its cursor", async () => {
    const push = await syncFetch('https://x/api/sync/push', {
      method: 'POST',
      headers: { Authorization: `Bearer ${PHONE_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ changes: [{ tbl: 'cards', id: 'c2', data: { id: 'c2', deckId: 'd1' }, updatedAt: 2, deleted: false }] }),
    })
    expect(push.status).toBe(200)
    expect(await pullFrom(cursorOf(4, 'tasks', 't1'), PHONE_TOKEN)).toEqual({ status: 200, ids: ['cards/c2'] })
  })
})
