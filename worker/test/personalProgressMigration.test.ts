import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import type { PullResponse, PulledChange } from '@lernzeit/core/sync'
import { beforeAll, describe, expect, it } from 'vitest'
import { hashPassword } from '../src/password.ts'
import { EMAIL, FIXED_SALT, PASSWORD, login, syncFetch } from './helpers.ts'

// A database as it is after the shared Library (0005) and before Progress had tables of its own:
// the Library still holds the first Admin's own answers, doc and story reading state and Goals on
// its records, the first Admin's phone has pulled all of it, and there is a second Admin and a
// Normal user.
const PHONE_TOKEN = 'p'.repeat(43)
const goals = { mon: 30, tue: 30, wed: 30, thu: 30, fri: 30, sat: 0, sun: 0 }
const goalHistory = [
  { since: '2026-10-01', goals: { mon: 15, tue: 15, wed: 15, thu: 15, fri: 15, sat: 15, sun: 15 } },
  { since: '2026-11-01', goals },
]

async function sha256Hex(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** A pull cursor as the server hands them out: base64url of the JSON of [seq, tbl, id]. */
function cursorOf(seq: number, tbl: string, id: string): string {
  return btoa(JSON.stringify([seq, tbl, id])).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

const record = (owner: string, tbl: string, id: string, data: object, seq: number, updatedAt = 5) =>
  env.DB.prepare('INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq) VALUES (?, ?, ?, ?, ?, 0, ?)').bind(owner, tbl, id, JSON.stringify(data), updatedAt, seq)

const LIBRARY = '*library'
const topic = { id: 't1', name: 'Deutsch', color: 'sage', archived: false, order: 0, createdAt: 1 }
const answered = { id: 'q1', set: 'Sich vorstellen', question: 'Wie heißt du?', tags: [], createdAt: 1, updatedAt: 2 }
const unanswered = { id: 'q2', set: 'Sich vorstellen', question: 'Wo wohnst du?', tags: [], createdAt: 1, updatedAt: 2 }
const readDoc = { id: 'doc1', folderId: 'root', title: 'Tipps', body: 'Lies.', tags: [], createdAt: 1, updatedAt: 3 }
const freshDoc = { id: 'doc2', folderId: 'root', title: 'Neu', body: 'Neu.', tags: [], createdAt: 1, updatedAt: 3 }
const readStory = { id: 's1', title: 'Der Hund', text: 'Der Hund bellt.', tags: [], createdAt: 1, updatedAt: 4 }
const freshStory = { id: 's2', title: 'Die Katze', text: 'Die Katze schläft.', tags: [], createdAt: 1, updatedAt: 4 }

beforeAll(async () => {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{
    name: string
  }>()
  await env.DB.batch(results.map(({ name }) => env.DB.prepare(`DROP TABLE "${name}"`)))
  await applyD1Migrations(
    env.DB,
    env.TEST_MIGRATIONS.filter((migration) => migration.name < '0006'),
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
    user('ada', 'ada@example.com', 'admin'),
    user('sam', 'sam@example.com', 'normal'),
    env.DB.prepare("INSERT INTO auth_tokens (token_hash, user_id, kind, name, created_at, last_used_at) VALUES (?, 'owner', 'device', 'Pixel 8', 1, 1)").bind(
      await sha256Hex(PHONE_TOKEN),
    ),
    record(LIBRARY, 'topics', 't1', { ...topic, goalMinutes: goals, goalHistory }, 1),
    record(LIBRARY, 'questions', 'q1', { ...answered, myAnswer: 'Ich heiße Ana.' }, 2),
    record(LIBRARY, 'questions', 'q2', unanswered, 2),
    record(LIBRARY, 'docs', 'doc1', { ...readDoc, status: 'read', pinned: true, position: 0.5, openedAt: 900 }, 3),
    record(LIBRARY, 'docs', 'doc2', { ...freshDoc, status: 'toRead', pinned: false }, 3),
    record(LIBRARY, 'stories', 's1', { ...readStory, readCount: 2, openedAt: 800 }, 4),
    record(LIBRARY, 'stories', 's2', { ...freshStory, readCount: 0 }, 4),
    record('owner', 'tasks', 'task1', { id: 'task1', title: 'Lesen' }, 5),
    env.DB.prepare("INSERT INTO counters (owner, seq) VALUES ('*', 5)"),
  ])

  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
})

async function tokenFor(email: string): Promise<string> {
  return (await (await login({ email, password: PASSWORD, device: { name: 'Phone' } })).json<{ token: string }>()).token
}

async function pull(cursor: string, token: string): Promise<{ status: number; changes: PulledChange[] }> {
  const response = await syncFetch(`https://x/api/sync/pull?cursor=${cursor}`, { headers: { Authorization: `Bearer ${token}` } })
  if (response.status !== 200) return { status: response.status, changes: [] }
  return { status: 200, changes: (await response.json<PullResponse>()).changes }
}

/** `tbl/id` of each change, sorted. */
const ids = (changes: PulledChange[]) => changes.map((change) => `${change.tbl}/${change.id}`).sort()
const dataOf = (changes: PulledChange[], tbl: string, id: string) => changes.find((change) => change.tbl === tbl && change.id === id)?.data

describe("moving the first Admin's own state into their Progress", () => {
  it("the first Admin's phone pulls on from its cursor: the records that held the fields, and its Progress copies", async () => {
    const { status, changes } = await pull(cursorOf(5, 'tasks', 'task1'), PHONE_TOKEN)
    expect(status).toBe(200)
    // An unanswered question had no field to strip, so it is not sent again.
    expect(ids(changes)).toEqual(['answers/q1', 'docReading/doc1', 'docs/doc1', 'docs/doc2', 'goals/t1', 'questions/q1', 'stories/s1', 'stories/s2', 'storyReading/s1', 'topics/t1'])
  })

  it('their answers, reading state and Goals look exactly as before, stamped with the time of the record they came from', async () => {
    const { changes } = await pull('', PHONE_TOKEN)
    expect(dataOf(changes, 'answers', 'q1')).toEqual({ id: 'q1', text: 'Ich heiße Ana.', updatedAt: 5 })
    expect(dataOf(changes, 'docReading', 'doc1')).toEqual({ id: 'doc1', status: 'read', pinned: true, position: 0.5, openedAt: 900, updatedAt: 5 })
    expect(dataOf(changes, 'storyReading', 's1')).toEqual({ id: 's1', readCount: 2, openedAt: 800, updatedAt: 5 })
    expect(dataOf(changes, 'goals', 't1')).toEqual({ id: 't1', goalMinutes: goals, goalHistory, updatedAt: 5 })
    // Records with only the defaults get no Progress record: unanswered, unread, unopened.
    expect(ids(changes).filter((id) => /^(answers|docReading|storyReading)\//.test(id))).toEqual(['answers/q1', 'docReading/doc1', 'storyReading/s1'])
    for (const change of changes) expect(change.updatedAt).toBe(5)
  })

  it('the Library keeps none of the fields, so no other User reads them', async () => {
    const { changes } = await pull('', await tokenFor('sam@example.com'))
    expect(ids(changes)).toEqual(['docs/doc1', 'docs/doc2', 'questions/q1', 'questions/q2', 'stories/s1', 'stories/s2', 'topics/t1'])
    expect(dataOf(changes, 'topics', 't1')).toEqual(topic)
    expect(dataOf(changes, 'questions', 'q1')).toEqual(answered)
    expect(dataOf(changes, 'questions', 'q2')).toEqual(unanswered)
    expect(dataOf(changes, 'docs', 'doc1')).toEqual(readDoc)
    expect(dataOf(changes, 'docs', 'doc2')).toEqual(freshDoc)
    expect(dataOf(changes, 'stories', 's1')).toEqual(readStory)
    expect(dataOf(changes, 'stories', 's2')).toEqual(freshStory)
  })

  it('another Admin gets none of them either: they were the first Admin’s', async () => {
    const { changes } = await pull('', await tokenFor('ada@example.com'))
    expect(ids(changes).filter((id) => /^(answers|docReading|storyReading|goals)\//.test(id))).toEqual([])
  })

  it('a device that still holds the fields and pushes such a record leaves them out of the Library', async () => {
    const push = await syncFetch('https://x/api/sync/push', {
      method: 'POST',
      headers: { Authorization: `Bearer ${PHONE_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ changes: [{ tbl: 'questions', id: 'q2', data: { ...unanswered, question: 'Wo wohnst du jetzt?', myAnswer: 'In Wien.' }, updatedAt: 9, deleted: false }] }),
    })
    expect(push.status).toBe(200)
    const { changes } = await pull('', await tokenFor('sam@example.com'))
    expect(dataOf(changes, 'questions', 'q2')).toEqual({ ...unanswered, question: 'Wo wohnst du jetzt?' })
  })
})
