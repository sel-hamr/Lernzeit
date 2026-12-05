import { SELF } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { changeRole } from '../src/users.ts'
import { EMAIL, PASSWORD, login, seedOwner, seedUser, sessionCookie } from './helpers.ts'

beforeEach(seedOwner)

async function roleOf(email: string): Promise<unknown> {
  const cookie = sessionCookie(await login({ email, password: PASSWORD }))
  return ((await (await SELF.fetch('https://x/api/auth/status', { headers: { Cookie: cookie } })).json()) as { role: unknown }).role
}

describe('changing a role', () => {
  it('makes a Normal user an Admin and back', async () => {
    await seedUser({ id: 'sam', email: 'sam@example.com', role: 'normal' })
    expect(await changeRole(env.DB, 'sam', 'admin')).toBe('changed')
    expect(await roleOf('sam@example.com')).toBe('admin')
    expect(await changeRole(env.DB, 'sam', 'normal')).toBe('changed')
    expect(await roleOf('sam@example.com')).toBe('normal')
  })

  it('refuses to make the last Admin a Normal user', async () => {
    expect(await changeRole(env.DB, 'owner', 'normal')).toBe('last_admin')
    expect(await roleOf(EMAIL)).toBe('admin')
  })

  it('lets one of two Admins become a Normal user', async () => {
    await seedUser({ id: 'lea', email: 'lea@example.com', role: 'admin' })
    expect(await changeRole(env.DB, 'owner', 'normal')).toBe('changed')
    expect(await roleOf(EMAIL)).toBe('normal')
  })

  it('two Admins demoted at the same moment leave one Admin', async () => {
    await seedUser({ id: 'lea', email: 'lea@example.com', role: 'admin' })
    const results = await Promise.all([changeRole(env.DB, 'owner', 'normal'), changeRole(env.DB, 'lea', 'normal')])
    expect(results.sort()).toEqual(['changed', 'last_admin'])
    const roles = [await roleOf(EMAIL), await roleOf('lea@example.com')]
    expect(roles.sort()).toEqual(['admin', 'normal'])
  })

  it('says when there is no such User', async () => {
    expect(await changeRole(env.DB, 'nobody', 'admin')).toBe('no_such_user')
  })
})
