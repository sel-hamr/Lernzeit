import { getOAuthApi } from '@cloudflare/workers-oauth-provider'
import { SELF } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { oauthOptions } from '../src/index.ts'
import { LIBRARY } from '../src/partition.ts'
import { EMAIL, PASSWORD, login, seedOwner, seedUser, sessionCookie } from './helpers.ts'
import { ORIGIN, connect, mcp } from './oauthHelpers.ts'

beforeEach(async () => {
  await seedOwner()
  // The OAuth store outlives a test; start each one with nothing connected.
  const oauth = getOAuthApi(oauthOptions(ORIGIN), env)
  for (const grant of (await oauth.listUserGrants('owner')).items) await oauth.revokeGrant(grant.id, 'owner')
})

const USERS = 'https://x/api/users'
const SAM = 'sam@example.com'

async function signedIn(email: string, password = PASSWORD): Promise<Record<string, string>> {
  return { Cookie: sessionCookie(await login({ email, password })) }
}

function send(path: string, method: string, headers: Record<string, string>, body?: unknown): Promise<Response> {
  return SELF.fetch(`${USERS}${path}`, {
    method,
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe('the list of Users', () => {
  it('shows an Admin every User with their role, and marks the one asking', async () => {
    await seedUser({ id: 'sam', email: SAM, role: 'normal' })
    const response = await SELF.fetch(USERS, { headers: await signedIn(EMAIL) })
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual([
      { id: 'owner', email: EMAIL, role: 'admin', current: true },
      { id: 'sam', email: SAM, role: 'normal', current: false },
    ])
  })

  it('needs a signed-in User', async () => {
    expect((await SELF.fetch(USERS)).status).toBe(401)
  })
})

describe('adding a User', () => {
  it('makes a Normal user who can then sign in on a phone', async () => {
    const response = await send('', 'POST', await signedIn(EMAIL), { email: ' Sam@Example.com ', role: 'normal', password: 'first password' })
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ id: expect.any(String), email: SAM, role: 'normal', current: false })

    const phone = await login({ email: SAM, password: 'first password', device: { name: 'Pixel 8' } })
    expect(phone.status).toBe(200)
    const { token } = await phone.json<{ token: string }>()
    const status = await SELF.fetch('https://x/api/auth/status', { headers: { Authorization: `Bearer ${token}` } })
    expect(await status.json()).toEqual({ signedIn: true, email: SAM, role: 'normal' })
  })

  it('makes an Admin', async () => {
    await send('', 'POST', await signedIn(EMAIL), { email: 'lea@example.com', role: 'admin', password: 'first password' })
    const list = await (await SELF.fetch(USERS, { headers: await signedIn('lea@example.com', 'first password') })).json<{ email: string }[]>()
    expect(list.map((user) => user.email)).toEqual(['lea@example.com', EMAIL])
  })

  it('refuses an email that already has a User', async () => {
    const response = await send('', 'POST', await signedIn(EMAIL), { email: EMAIL.toUpperCase(), role: 'normal', password: 'first password' })
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: `${EMAIL} already has an account.` })
  })

  it('refuses a password under 10 characters, a missing role or an email that is not one', async () => {
    const headers = await signedIn(EMAIL)
    const short = await send('', 'POST', headers, { email: SAM, role: 'normal', password: '123456789' })
    expect(short.status).toBe(400)
    expect(await short.json()).toEqual({ error: 'The password needs at least 10 characters.' })
    expect((await send('', 'POST', headers, { email: SAM, role: 'boss', password: 'first password' })).status).toBe(400)
    expect((await send('', 'POST', headers, { email: 'sam', role: 'normal', password: 'first password' })).status).toBe(400)
    expect((await login({ email: SAM, password: 'first password' })).status).toBe(401)
  })
})

describe('changing a role', () => {
  it('makes a Normal user an Admin, who can then manage Users', async () => {
    await seedUser({ id: 'sam', email: SAM, role: 'normal' })
    const sam = await signedIn(SAM)
    expect((await SELF.fetch(USERS, { headers: sam })).status).toBe(403)

    const response = await send('/sam', 'PATCH', await signedIn(EMAIL), { role: 'admin' })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ id: 'sam', email: SAM, role: 'admin', current: false })
    expect((await SELF.fetch(USERS, { headers: sam })).status).toBe(200)
  })

  it('refuses to make the last Admin a Normal user', async () => {
    const response = await send('/owner', 'PATCH', await signedIn(EMAIL), { role: 'normal' })
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'Lernzeit needs at least one Admin.' })
    expect((await SELF.fetch(USERS, { headers: await signedIn(EMAIL) })).status).toBe(200)
  })

  it('lets an Admin step down while another Admin is left', async () => {
    await seedUser({ id: 'lea', email: 'lea@example.com', role: 'admin' })
    const headers = await signedIn(EMAIL)
    expect((await send('/owner', 'PATCH', headers, { role: 'normal' })).status).toBe(200)
    expect((await SELF.fetch(USERS, { headers })).status).toBe(403)
  })

  it('answers 404 for a User that is not there and 400 for a role that is not one', async () => {
    const headers = await signedIn(EMAIL)
    expect((await send('/nobody', 'PATCH', headers, { role: 'admin' })).status).toBe(404)
    expect((await send('/owner', 'PATCH', headers, { role: 'boss' })).status).toBe(400)
  })
})

describe('resetting a password', () => {
  it('gives the User a new password and signs out every browser, device and connected app of theirs', async () => {
    await seedUser({ id: 'lea', email: 'lea@example.com', role: 'admin' })
    const ownerBrowser = await signedIn(EMAIL)
    const { tokens } = await connect()
    expect((await mcp('tools/list', tokens.access_token)).status).toBe(200)

    const response = await send('/owner/password', 'POST', await signedIn('lea@example.com'), { password: 'a new password' })
    expect(response.status).toBe(204)

    expect((await SELF.fetch('https://x/api/auth/devices', { headers: ownerBrowser })).status).toBe(401)
    expect((await mcp('tools/list', tokens.access_token)).status).toBe(401)
    expect((await login({ email: EMAIL, password: PASSWORD })).status).toBe(401)
    expect((await login({ email: EMAIL, password: 'a new password' })).status).toBe(200)
  })

  it('leaves other Users signed in', async () => {
    await seedUser({ id: 'sam', email: SAM, role: 'normal' })
    const admin = await signedIn(EMAIL)
    expect((await send('/sam/password', 'POST', admin, { password: 'a new password' })).status).toBe(204)
    expect((await SELF.fetch(USERS, { headers: admin })).status).toBe(200)
  })

  it('keeps the password rules and answers 404 for a User that is not there', async () => {
    await seedUser({ id: 'sam', email: SAM, role: 'normal' })
    const headers = await signedIn(EMAIL)
    expect((await send('/sam/password', 'POST', headers, { password: 'short' })).status).toBe(400)
    expect((await login({ email: SAM, password: PASSWORD })).status).toBe(200)
    expect((await send('/nobody/password', 'POST', headers, { password: 'a new password' })).status).toBe(404)
  })
})

/** Stores a record, an image and a counter row under the id (a User's or the Library's partition). */
async function seedData(owner: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq) VALUES (?, 'reviews', 'r1', '{}', 1, 0, 1)").bind(owner),
    env.DB.prepare("INSERT INTO blobs (owner, id, type, bytes) VALUES (?, 'i1', 'image/png', x'00')").bind(owner),
    env.DB.prepare('INSERT INTO counters (owner, seq) VALUES (?, 1)').bind(owner),
  ])
}

/** How many records, images and counters are stored under the User's id. */
async function dataOf(owner: string): Promise<number> {
  const row = await env.DB.prepare(
    'SELECT (SELECT COUNT(*) FROM records WHERE owner = ?1) + (SELECT COUNT(*) FROM blobs WHERE owner = ?1) + (SELECT COUNT(*) FROM counters WHERE owner = ?1) AS n',
  )
    .bind(owner)
    .first<{ n: number }>()
  return row!.n
}

describe('removing a User', () => {
  beforeEach(() => env.DB.batch([env.DB.prepare('DELETE FROM records'), env.DB.prepare('DELETE FROM blobs'), env.DB.prepare('DELETE FROM counters')]))

  it('signs them out everywhere and deletes everything stored under their id, and nobody else’s', async () => {
    await seedUser({ id: 'sam', email: SAM, role: 'normal' })
    await Promise.all([seedData('sam'), seedData('owner')])
    const samBrowser = await signedIn(SAM)

    const response = await send('/sam', 'DELETE', await signedIn(EMAIL))
    expect(response.status).toBe(204)

    expect((await SELF.fetch('https://x/api/auth/devices', { headers: samBrowser })).status).toBe(401)
    expect((await login({ email: SAM, password: PASSWORD })).status).toBe(401)
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM auth_tokens WHERE user_id = 'sam'").first('n')).toBe(0)
    expect(await dataOf('sam')).toBe(0)
    expect(await dataOf('owner')).toBe(3)
    const list = await (await SELF.fetch(USERS, { headers: await signedIn(EMAIL) })).json<{ id: string }[]>()
    expect(list.map((user) => user.id)).toEqual(['owner'])
  })

  it('keeps the shared Library when an Admin is removed', async () => {
    await seedUser({ id: 'lea', email: 'lea@example.com', role: 'admin' })
    await Promise.all([seedData('owner'), seedData(LIBRARY)])
    expect((await send('/owner', 'DELETE', await signedIn('lea@example.com'))).status).toBe(204)
    expect(await dataOf('owner')).toBe(0)
    expect(await dataOf(LIBRARY)).toBe(3)
  })

  it('never deletes data under an id that is no User, such as the Library’s', async () => {
    await seedData(LIBRARY)
    expect((await send(`/${encodeURIComponent(LIBRARY)}`, 'DELETE', await signedIn(EMAIL))).status).toBe(404)
    expect(await dataOf(LIBRARY)).toBe(3)
  })

  it('disconnects the apps they connected', async () => {
    await seedUser({ id: 'lea', email: 'lea@example.com', role: 'admin' })
    await connect()
    const oauth = getOAuthApi(oauthOptions(ORIGIN), env)
    expect((await oauth.listUserGrants('owner')).items).toHaveLength(1)

    expect((await send('/owner', 'DELETE', await signedIn('lea@example.com'))).status).toBe(204)
    expect((await oauth.listUserGrants('owner')).items).toEqual([])
  })

  it('refuses to remove the last Admin and keeps their data', async () => {
    await seedData('owner')
    const headers = await signedIn(EMAIL)
    const response = await send('/owner', 'DELETE', headers)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'Lernzeit needs at least one Admin.' })
    expect(await dataOf('owner')).toBe(3)
    expect((await SELF.fetch(USERS, { headers })).status).toBe(200)
  })

  it('two Admins removing each other at the same moment leave one Admin', async () => {
    await seedUser({ id: 'lea', email: 'lea@example.com', role: 'admin' })
    const [owner, lea] = [await signedIn(EMAIL), await signedIn('lea@example.com')]
    const responses = await Promise.all([send('/lea', 'DELETE', owner), send('/owner', 'DELETE', lea)])
    // The other is refused: as the last Admin (409), or because its own session went with it (401).
    const statuses = responses.map((response) => response.status).sort()
    expect(statuses[0]).toBe(204)
    expect([401, 409]).toContain(statuses[1])
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").first('n')).toBe(1)
  })

  it('answers 404 for a User that is not there', async () => {
    expect((await send('/nobody', 'DELETE', await signedIn(EMAIL))).status).toBe(404)
  })
})

describe('a Normal user', () => {
  it('is refused every admin route', async () => {
    await seedUser({ id: 'sam', email: SAM, role: 'normal' })
    const headers = await signedIn(SAM)
    const calls = [
      send('', 'GET', headers),
      send('', 'POST', headers, { email: 'new@example.com', role: 'normal', password: 'a long password' }),
      send('/owner', 'PATCH', headers, { role: 'normal' }),
      send('/owner/password', 'POST', headers, { password: 'a long password' }),
      send('/owner', 'DELETE', headers),
    ]
    for (const response of await Promise.all(calls)) expect(response.status).toBe(403)
  })
})
