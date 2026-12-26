import { SELF } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { adminStatements, forgetTriesStatement } from '../../scripts/cloud-owner-sql.ts'
import { emailHash } from '../src/email.ts'
import { hashPassword } from '../src/password.ts'
import { EMAIL, PASSWORD, deviceToken, login, seedOwner, seedUser } from './helpers.ts'

// What `npm run cloud:owner` writes, run against the real schema as `wrangler d1 execute` would.
const NEW_PASSWORD = 'a new password 2'

async function runCloudOwner(email: string, password: string, newId = 'new-admin'): Promise<void> {
  const stored = await hashPassword(password)
  await env.DB.batch([...adminStatements(email, stored, Date.now(), newId), forgetTriesStatement(await emailHash(email))].map((sql) => env.DB.prepare(sql)))
}

async function statusOf(token: string): Promise<unknown> {
  return (await SELF.fetch('https://x/api/auth/status', { headers: { Authorization: `Bearer ${token}` } })).json()
}

beforeEach(seedOwner)

describe('npm run cloud:owner', () => {
  it('on an empty database makes the first Admin, who signs in', async () => {
    await env.DB.prepare('DELETE FROM users').run()
    await runCloudOwner('first@example.com', NEW_PASSWORD)
    const token = (await (await login({ email: 'first@example.com', password: NEW_PASSWORD, device: { name: 'Phone' } })).json<{ token: string }>()).token
    expect(await statusOf(token)).toEqual({ signedIn: true, email: 'first@example.com', role: 'admin' })
  })

  it('with a new email adds another Admin and leaves the others signed in', async () => {
    const owner = await deviceToken()
    await runCloudOwner('lea@example.com', NEW_PASSWORD)
    expect((await login({ email: 'lea@example.com', password: NEW_PASSWORD })).status).toBe(200)
    expect(await statusOf(owner)).toEqual({ signedIn: true, email: EMAIL, role: 'admin' })
  })

  it("with an existing email sets a new password and signs out only that User's devices", async () => {
    await seedUser({ id: 'sam', email: 'sam@example.com', role: 'admin' })
    const owner = await deviceToken()
    const sam = (await (await login({ email: 'sam@example.com', password: PASSWORD, device: { name: 'Sam phone' } })).json<{ token: string }>()).token

    await runCloudOwner(EMAIL, NEW_PASSWORD)

    expect(await statusOf(owner)).toEqual({ signedIn: false })
    expect((await login({ email: EMAIL, password: PASSWORD })).status).toBe(401)
    expect((await login({ email: EMAIL, password: NEW_PASSWORD })).status).toBe(200)
    expect(await statusOf(sam)).toEqual({ signedIn: true, email: 'sam@example.com', role: 'admin' })
  })

  it('lets them in at once from an address that had used up its tries for that email, and forgets no other email’s', async () => {
    const tries = async (email: string, ip: string) => {
      for (let attempt = 1; attempt <= 20; attempt++) {
        await login({ email, password: 'wrong password' }, ip)
        if (attempt % 10 === 0) await env.DB.prepare('DELETE FROM login_attempts').run()
      }
    }
    const v4 = '198.51.100.7'
    const v6 = '2001:db8:c:1::1'
    await tries(EMAIL, v4)
    await tries(EMAIL, v6)
    await tries('sam@example.com', v4)
    expect((await login({ email: EMAIL, password: PASSWORD }, v4)).status).toBe(429)

    await runCloudOwner(EMAIL, NEW_PASSWORD)
    expect((await login({ email: EMAIL, password: NEW_PASSWORD }, v4)).status).toBe(200)
    expect((await login({ email: EMAIL, password: NEW_PASSWORD }, v6)).status).toBe(200)
    expect((await login({ email: 'sam@example.com', password: PASSWORD }, v4)).status).toBe(429)
  }, 30_000)

  it('keeps the User and their id, so their synced data stays theirs', async () => {
    await runCloudOwner(EMAIL, NEW_PASSWORD)
    const row = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(EMAIL).first<{ id: string }>()
    expect(row?.id).toBe('owner')
  })

  it('with the email of a Normal user makes them an Admin', async () => {
    await seedUser({ id: 'sam', email: 'sam@example.com', role: 'normal' })
    await runCloudOwner('sam@example.com', NEW_PASSWORD)
    const token = (await (await login({ email: 'sam@example.com', password: NEW_PASSWORD, device: { name: 'Phone' } })).json<{ token: string }>()).token
    expect(await statusOf(token)).toEqual({ signedIn: true, email: 'sam@example.com', role: 'admin' })
  })

  it("escapes a single quote in the email", async () => {
    await runCloudOwner("o'brien@example.com", NEW_PASSWORD)
    expect((await login({ email: "o'brien@example.com", password: NEW_PASSWORD })).status).toBe(200)
  })
})
