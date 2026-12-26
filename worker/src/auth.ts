/**
 * Sign-in for every User, Admin or Normal user. The web app gets an HttpOnly session cookie; a device such as
 * the phone app gets the same kind of token in the response and sends it as `Authorization: Bearer`.
 * Tokens are 32 random bytes; only their SHA-256 is stored, so a leaked database signs nobody in.
 * There is no sign-up: `npm run cloud:owner` writes an Admin straight into D1, and Admins add the
 * other Users on the web (manageUsers.ts). Every User can change their own password here.
 */
import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import type { Role } from '@lernzeit/core/roles'
import { emailHash, normalEmail } from './email.ts'
import type { AppEnv } from './env.ts'
import { jsonFields, requireJson } from './http.ts'
import { MAX_PASSWORD_LENGTH, PBKDF2_ITERATIONS, readNewPassword, verifyPassword, type StoredPassword } from './password.ts'
import { EMAIL_LIMIT, EMAIL_NETWORK_LIMIT, countHit, forgetEmailTries, limitedAddress, widerNetwork } from './rateLimit.ts'
import { setPassword } from './users.ts'

export const SESSION_COOKIE = 'lz_session'
const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: 'Lax', path: '/' } as const
/** 400 days, the longest a browser keeps a cookie. */
const SESSION_MAX_AGE = 34_560_000

const HOUR = 60 * 60 * 1000
const ATTEMPT_WINDOW = 15 * 60 * 1000
const MAX_FAILED_ATTEMPTS = 10
const MAX_DEVICE_NAME_LENGTH = 100
/** Real tokens are 43 characters; anything much longer is not worth hashing. */
const MAX_TOKEN_LENGTH = 128

/**
 * Checked against when the email is unknown, so a wrong email costs the same PBKDF2 as a wrong
 * password and the response time does not tell which one was wrong. No password matches it.
 */
const NO_USER: StoredPassword = { hash: 'A'.repeat(43) + '=', salt: 'A'.repeat(22) + '==', iterations: PBKDF2_ITERATIONS }

export const TOO_MANY_ATTEMPTS = 'Too many attempts. Try again in 15 minutes.'
const TOO_MANY_FOR_EMAIL = 'Too many attempts for this email. Try again in an hour.'
const WRONG = { error: 'Wrong email or password' }
const SIGNED_OUT = { error: 'Signed out' }

/** Where a request comes from, for the rate limits (an IPv6 address as its network, see limitedAddress). */
export function clientIp(request: Request): string {
  return limitedAddress(request.headers.get('CF-Connecting-IP') ?? 'unknown')
}

export interface User {
  id: string
  email: string
  role: Role
  /** When the User's password was last set, in ms. A new value signs their MCP grants out. */
  passwordSetAt: number
}

/** The User an MCP call works for: who they are and their role, read again on every call. */
export type SignedInUser = Pick<User, 'id' | 'role'>

/**
 * Whether the address has used up its failed tries, without counting a new one. Lets a caller
 * refuse before doing anything costly (the authorize page: a KV call); `checkPassword` still
 * decides, atomically, for requests that get past it.
 */
export async function tooManyFailures(db: D1Database, ip: string): Promise<boolean> {
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND at > ?')
    .bind(ip, Date.now() - ATTEMPT_WINDOW)
    .first<{ n: number }>()
  return (row?.n ?? 0) >= MAX_FAILED_ATTEMPTS
}

export type PasswordCheck =
  /** `forgetAttempt` takes this attempt off the rate limits again; run it with whatever the sign-in writes. */
  | { ok: true; user: User; forgetAttempt: D1PreparedStatement[] }
  | { ok: false; reason: 'wrong' }
  /** `message` says how long to wait. */
  | { ok: false; reason: 'too_many'; message: string }

/**
 * Checks a password against a User (found by email, or by id when the page asks only for the
 * password), under the rate limit of 10 failed tries per address in 15 minutes. The web sign-in,
 * the device sign-in and the OAuth authorize page all count against the same limit. The email is
 * taken as typed and read as it is stored (normalEmail); one that is not an address matches no
 * User, so it is a wrong try like any other.
 *
 * Failed tries also count per address and email together, whether or not the email has a User, at a
 * slower limit (EMAIL_LIMIT), which the right password clears, and per IPv6 /48 and email (EMAIL_NETWORK_LIMIT).
 */
export async function checkPassword(db: D1Database, ip: string, who: { email: string } | { id: string }, password: string): Promise<PasswordCheck> {
  const now = Date.now()
  // Every attempt is written down before the password is checked, and counted in the same
  // transaction, so attempts sent in parallel cannot all slip under the limit. A successful or
  // refused attempt is taken off again; only failed ones stay for the 15 minutes.
  const [, inserted, counted] = await db.batch<{ id: number } | { n: number }>([
    db.prepare('DELETE FROM login_attempts WHERE at <= ?').bind(now - ATTEMPT_WINDOW),
    db.prepare('INSERT INTO login_attempts (ip, at) VALUES (?, ?) RETURNING rowid AS id').bind(ip, now),
    db.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ?').bind(ip),
  ])
  const attempt = (inserted.results[0] as { id: number }).id
  const forgetAddress = db.prepare('DELETE FROM login_attempts WHERE rowid = ?').bind(attempt)
  if ((counted.results[0] as { n: number }).n > MAX_FAILED_ATTEMPTS) {
    await forgetAddress.run()
    return { ok: false, reason: 'too_many', message: TOO_MANY_ATTEMPTS }
  }
  // Only the hash is kept: the table must not become a list of emails people tried.
  const email = 'id' in who ? null : normalEmail(who.email)
  const triesFor = 'id' in who ? `id:${who.id}` : email === null ? null : await emailHash(email)
  const forgetAttempt = [forgetAddress]
  if (triesFor !== null) {
    const network = widerNetwork(ip)
    const forgetTry = await countHit(db, EMAIL_LIMIT, `${triesFor} ${ip}`)
    const forgetNetworkTry = forgetTry && network ? await countHit(db, EMAIL_NETWORK_LIMIT, `${triesFor} ${network}`) : undefined
    if (!forgetTry || forgetNetworkTry === null) {
      await db.batch(forgetTry ? [forgetAddress, forgetTry] : [forgetAddress])
      return { ok: false, reason: 'too_many', message: TOO_MANY_FOR_EMAIL }
    }
    // Of the /48, which others share, only this try goes.
    forgetAttempt.push(forgetEmailTries(db, `${triesFor} ${ip}`), ...(forgetNetworkTry ? [forgetNetworkTry] : []))
  }

  const user = await storedUser(db, who)
  const matches = password.length <= MAX_PASSWORD_LENGTH && (await verifyPassword(password, user ?? NO_USER))
  if (!user || !matches) return { ok: false, reason: 'wrong' }
  return { ok: true, user: { id: user.id, email: user.email, role: user.role, passwordSetAt: user.passwordSetAt }, forgetAttempt }
}

/** Clears the failed tries for the User's email from every address: an Admin gave them a new password, to use now. */
export async function forgetFailedTries(db: D1Database, userId: string): Promise<void> {
  const user = await db.prepare('SELECT email FROM users WHERE id = ?').bind(userId).first<{ email: string }>()
  if (user) await forgetEmailTries(db, await emailHash(user.email)).run()
}

/** The User with their stored password, by id or by email as typed (none when it is not an address). */
async function storedUser(db: D1Database, who: { email: string } | { id: string }): Promise<(User & StoredPassword) | null> {
  const select = 'SELECT id, email, role, password_set_at AS passwordSetAt, pass_hash AS hash, pass_salt AS salt, iterations FROM users'
  if ('id' in who) return db.prepare(`${select} WHERE id = ?`).bind(who.id).first<User & StoredPassword>()
  const email = normalEmail(who.email)
  return email === null ? null : db.prepare(`${select} WHERE email = ?`).bind(email).first<User & StoredPassword>()
}

interface Session {
  userId: string
  email: string
  role: Role
}

/** The token the request carries: a Bearer header (devices) or the session cookie (the web app). */
function presentedToken(c: Context<AppEnv>): string | undefined {
  const token = bearerToken(c) ?? getCookie(c, SESSION_COOKIE)
  return token && token.length <= MAX_TOKEN_LENGTH ? token : undefined
}

function bearerToken(c: Context<AppEnv>): string | undefined {
  return /^Bearer\s+(\S+)$/i.exec(c.req.header('Authorization') ?? '')?.[1]
}

/** The User the request's token belongs to, or null. Marks the token used, at most once an hour. */
async function findSession(c: Context<AppEnv>): Promise<Session | null> {
  const token = presentedToken(c)
  if (!token) return null
  const tokenHash = await sha256Hex(token)
  // The join drops tokens whose User is gone.
  const row = await c.env.DB.prepare(
    'SELECT t.user_id AS userId, t.last_used_at AS lastUsedAt, u.email AS email, u.role AS role FROM auth_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?',
  )
    .bind(tokenHash)
    .first<{ userId: string; lastUsedAt: number; email: string; role: Role }>()
  if (!row) return null
  const now = Date.now()
  if (now - row.lastUsedAt >= HOUR) {
    await c.env.DB.prepare('UPDATE auth_tokens SET last_used_at = ? WHERE token_hash = ?').bind(now, tokenHash).run()
  }
  return { userId: row.userId, email: row.email, role: row.role }
}

/**
 * Lets the request through only with a valid session cookie or Bearer token, and sets `userId`
 * (the User whose records the request works on) and `role`.
 */
export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const session = await findSession(c)
  if (!session) return c.json(SIGNED_OUT, 401)
  c.set('userId', session.userId)
  c.set('role', session.role)
  await next()
})

interface LoginRequest {
  email: string
  password: string
  device?: { name: string }
}

function parseLogin(body: unknown): LoginRequest | null {
  if (typeof body !== 'object' || body === null) return null
  const { email, password, device } = body as Record<string, unknown>
  if (typeof email !== 'string' || typeof password !== 'string' || password.length > MAX_PASSWORD_LENGTH) return null
  if (device === undefined) return { email, password }
  if (typeof device !== 'object' || device === null) return null
  const name = (device as Record<string, unknown>).name
  if (typeof name !== 'string' || !name.trim()) return null
  return { email, password, device: { name: name.trim().slice(0, MAX_DEVICE_NAME_LENGTH) } }
}

export const auth = new Hono<AppEnv>()

auth.get('/status', async (c) => {
  const session = await findSession(c)
  return c.json(session ? { signedIn: true, email: session.email, role: session.role } : { signedIn: false })
})

auth.post('/login', requireJson, async (c) => {
  const login = parseLogin(await c.req.json().catch(() => null))
  if (!login) return c.json({ error: 'Send an email and a password.' }, 400)

  const db = c.env.DB
  const check = await checkPassword(db, clientIp(c.req.raw), { email: login.email }, login.password)
  if (!check.ok) return check.reason === 'too_many' ? c.json({ error: check.message }, 429) : c.json(WRONG, 401)
  const { user } = check

  const now = Date.now()
  const token = newToken()
  const tokenHash = await sha256Hex(token)
  const kind = login.device ? 'device' : 'web'
  const name = login.device ? login.device.name : 'Web browser'
  const statements = [
    ...check.forgetAttempt,
    db
      .prepare('INSERT INTO auth_tokens (token_hash, user_id, kind, name, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(tokenHash, user.id, kind, name, now, now),
  ]
  // Signing in again in the same browser replaces its session instead of piling up another one.
  const previous = kind === 'web' ? getCookie(c, SESSION_COOKIE) : undefined
  if (previous && previous.length <= MAX_TOKEN_LENGTH) {
    statements.push(db.prepare("DELETE FROM auth_tokens WHERE token_hash = ? AND kind = 'web'").bind(await sha256Hex(previous)))
  }
  await db.batch(statements)

  if (login.device) return c.json({ email: user.email, role: user.role, token })
  setCookie(c, SESSION_COOKIE, token, { ...COOKIE_OPTIONS, maxAge: SESSION_MAX_AGE })
  return c.json({ email: user.email, role: user.role })
})

// Signs out both the Bearer token and the cookie when a request carries both.
auth.post('/logout', async (c) => {
  const tokens = new Set<string>()
  for (const token of [bearerToken(c), getCookie(c, SESSION_COOKIE)]) {
    if (token && token.length <= MAX_TOKEN_LENGTH) tokens.add(token)
  }
  if (tokens.size > 0) {
    const hashes = await Promise.all([...tokens].map(sha256Hex))
    await c.env.DB.batch(hashes.map((hash) => c.env.DB.prepare('DELETE FROM auth_tokens WHERE token_hash = ?').bind(hash)))
  }
  deleteCookie(c, SESSION_COOKIE, COOKIE_OPTIONS)
  return c.json({ ok: true })
})

/**
 * The browsers and devices signed in. A device's id is the start of its token's hash; `current`
 * marks the one asking, so it can show as "This browser".
 */
auth.get('/devices', requireUser, async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT substr(token_hash, 1, 12) AS id, kind, name, created_at AS createdAt, last_used_at AS lastUsedAt FROM auth_tokens WHERE user_id = ? ORDER BY last_used_at DESC',
  )
    .bind(c.get('userId'))
    .all<{ id: string; kind: 'web' | 'device'; name: string; createdAt: number; lastUsedAt: number }>()
  // requireUser found a session, so the request carries a token.
  const currentId = (await sha256Hex(presentedToken(c)!)).slice(0, 12)
  return c.json(results.map((device) => ({ ...device, current: device.id === currentId })))
})

auth.delete('/devices/:id', requireUser, async (c) => {
  const id = c.req.param('id')
  if (!/^[0-9a-f]{12}$/.test(id)) return c.json({ error: 'No such device' }, 404)
  const result = await c.env.DB.prepare('DELETE FROM auth_tokens WHERE user_id = ? AND substr(token_hash, 1, 12) = ?')
    .bind(c.get('userId'), id)
    .run()
  if (result.meta.changes === 0) return c.json({ error: 'No such device' }, 404)
  return c.json({ ok: true })
})

/**
 * Any User changes their own password with the current one, checked under the sign-in rate limit.
 * The browser or device asking stays signed in; every other one of theirs is signed out, and so
 * are their MCP grants (a new `password_set_at`). A wrong current password is 403, not 401, which
 * would read as signed out.
 */
auth.post('/password', requireUser, requireJson, async (c) => {
  const { newPassword, currentPassword } = await jsonFields(c)
  const next = readNewPassword(newPassword)
  if (!next.ok) return c.json({ error: next.problem }, 400)
  const current = typeof currentPassword === 'string' ? currentPassword : ''

  const db = c.env.DB
  const check = await checkPassword(db, clientIp(c.req.raw), { id: c.get('userId') }, current)
  if (!check.ok) return check.reason === 'too_many' ? c.json({ error: check.message }, 429) : c.json({ error: 'The current password is wrong.' }, 403)
  await db.batch(check.forgetAttempt)
  // requireUser found a session, so the request carries a token.
  await setPassword(db, check.user.id, next.password, await sha256Hex(presentedToken(c)!))
  return c.body(null, 204)
})

/** 32 random bytes as base64url, without padding (43 characters). */
function newToken(): string {
  let text = ''
  for (const byte of crypto.getRandomValues(new Uint8Array(32))) text += String.fromCharCode(byte)
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

async function sha256Hex(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
