/**
 * Managing Users, for Admins on the web: the list, adding a User, changing a role, resetting a
 * password and removing a User. Every route here refuses a Normal user. The rules themselves (never
 * zero Admins, what removing a User deletes) are in users.ts.
 */
import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import type { Role } from '@lernzeit/core/roles'
import { requireUser } from './auth.ts'
import { normalEmail } from './email.ts'
import type { AppEnv } from './env.ts'
import { requireJson } from './http.ts'
import { newPasswordProblem } from './password.ts'
import { changeRole, createUser, removeUser, setPassword } from './users.ts'

export const manageUsers = new Hono<AppEnv>()

const LAST_ADMIN = { error: 'Lernzeit needs at least one Admin.' }
const NO_SUCH_USER = { error: 'No such User' }

const isRole = (role: unknown): role is Role => role === 'admin' || role === 'normal'

const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  if (c.get('role') !== 'admin') return c.json({ error: 'Only an Admin can manage Users.' }, 403)
  await next()
})

manageUsers.use('*', requireUser, requireAdmin)

/** Every User by email; `current` marks the Admin asking, so the web app can show "You". */
manageUsers.get('/', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT id, email, role FROM users ORDER BY email').all<{ id: string; email: string; role: Role }>()
  return c.json(results.map((user) => ({ ...user, current: user.id === c.get('userId') })))
})

/** Adds a User with an email, a role and a first password, which they can change later. */
manageUsers.post('/', requireJson, async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  const email = typeof body?.email === 'string' ? normalEmail(body.email) : null
  if (!email) return c.json({ error: 'Send an email address.' }, 400)
  if (!isRole(body?.role)) return c.json({ error: 'Send a role: admin or normal.' }, 400)
  const problem = newPasswordProblem(body?.password)
  if (problem) return c.json({ error: problem }, 400)

  const created = await createUser(c.env.DB, email, body.role, body.password as string)
  if (!created) return c.json({ error: `${email} already has an account.` }, 409)
  return c.json({ id: created.id, email, role: body.role, current: false }, 201)
})

/** Gives a User another role. It counts from their next request; the last Admin keeps theirs. */
manageUsers.patch('/:id', requireJson, async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  if (!isRole(body?.role)) return c.json({ error: 'Send a role: admin or normal.' }, 400)
  const id = c.req.param('id')
  const result = await changeRole(c.env.DB, id, body.role)
  if (result === 'last_admin') return c.json(LAST_ADMIN, 409)
  if (result === 'no_such_user') return c.json(NO_SUCH_USER, 404)
  const user = await c.env.DB.prepare('SELECT id, email, role FROM users WHERE id = ?').bind(id).first<{ id: string; email: string; role: Role }>()
  if (!user) return c.json(NO_SUCH_USER, 404)
  return c.json({ ...user, current: user.id === c.get('userId') })
})

/** Gives a User a new password, for one who forgot theirs, and signs them out everywhere. */
manageUsers.post('/:id/password', requireJson, async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  const problem = newPasswordProblem(body?.password)
  if (problem) return c.json({ error: problem }, 400)
  if (!(await setPassword(c.env.DB, c.req.param('id'), body?.password as string))) return c.json(NO_SUCH_USER, 404)
  return c.body(null, 204)
})

/**
 * Removes a User: signs out their browsers, devices and connected apps, and deletes their Progress.
 * The web app asks first, naming them.
 */
manageUsers.delete('/:id', async (c) => {
  const id = c.req.param('id')
  const result = await removeUser(c.env.DB, id)
  if (result === 'last_admin') return c.json(LAST_ADMIN, 409)
  if (result === 'no_such_user') return c.json(NO_SUCH_USER, 404)
  // Without the provider (plain http off loopback, see index.ts) nothing can have been connected.
  const oauth = c.env.OAUTH_PROVIDER
  if (oauth) {
    const { items } = await oauth.listUserGrants(id, { limit: 1000 })
    await Promise.all(items.map((grant) => oauth.revokeGrant(grant.id, id)))
  }
  return c.body(null, 204)
})
