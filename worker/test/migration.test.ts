import { SELF, applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import { hashPassword } from '../src/password.ts'
import { EMAIL, FIXED_SALT, PASSWORD, login, syncFetch } from './helpers.ts'

// A database as it was before Users: one owner, a signed-in phone and a synced record. The
// migrations up to 0003 build it, then the rest run on top, as `wrangler d1 migrations apply` does.
const OWNER_WRITTEN_AT = 1_790_000_000_000
const PHONE_TOKEN = 'p'.repeat(43)

async function sha256Hex(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

beforeAll(async () => {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{
    name: string
  }>()
  await env.DB.batch(results.map(({ name }) => env.DB.prepare(`DROP TABLE "${name}"`)))

  const before = env.TEST_MIGRATIONS.filter((migration) => migration.name < '0004')
  await applyD1Migrations(env.DB, before)
  const stored = await hashPassword(PASSWORD, FIXED_SALT)
  await env.DB.batch([
    env.DB.prepare('INSERT INTO owner (id, email, pass_hash, pass_salt, iterations, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(
      'owner',
      EMAIL,
      stored.hash,
      stored.salt,
      stored.iterations,
      OWNER_WRITTEN_AT,
    ),
    env.DB.prepare("INSERT INTO auth_tokens (token_hash, owner_id, kind, name, created_at, last_used_at) VALUES (?, 'owner', 'device', 'Pixel 8', 1, 1)").bind(
      await sha256Hex(PHONE_TOKEN),
    ),
    env.DB.prepare("INSERT INTO counters (owner, seq) VALUES ('owner', 1)"),
    env.DB.prepare(
      "INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq) VALUES ('owner', 'tasks', 't1', '{\"id\":\"t1\",\"title\":\"Lesen\"}', 1, 0, 1)",
    ),
  ])

  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
})

describe('migrating the one owner to Users', () => {
  it('the owner becomes an Admin, and their signed-in phone stays signed in', async () => {
    const status = await SELF.fetch('https://x/api/auth/status', { headers: { Authorization: `Bearer ${PHONE_TOKEN}` } })
    expect(await status.json()).toEqual({ signedIn: true, email: EMAIL, role: 'admin' })
  })

  it('the owner signs in with the same email and password', async () => {
    expect((await login({ email: EMAIL, password: PASSWORD })).status).toBe(200)
  })

  it("the owner's synced records are still theirs", async () => {
    const pull = await syncFetch('https://x/api/sync/pull', { headers: { Authorization: `Bearer ${PHONE_TOKEN}` } })
    const body = await pull.json<{ changes: { tbl: string; id: string }[] }>()
    expect(body.changes.map((change) => `${change.tbl}/${change.id}`)).toEqual(['tasks/t1'])
  })

  it('keeps the time the password was written, which every MCP grant carries, so Claude stays connected', async () => {
    const row = await env.DB.prepare("SELECT password_set_at AS at FROM users WHERE id = 'owner'").first<{ at: number }>()
    expect(row?.at).toBe(OWNER_WRITTEN_AT)
  })
})
