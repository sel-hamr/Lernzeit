/**
 * Users: adding one, their roles and passwords, and removing one. There is always at least one Admin: a change that would leave none is
 * refused. The check sits inside the same SQL statement as the change, so two changes sent at the
 * same moment cannot both pass it (D1 runs one statement at a time).
 */
import type { Role } from '@lernzeit/core/roles'
import { hashPassword } from './password.ts'

/**
 * SQL that is true when the User `?1` may stop being an Admin: they are not one, or another Admin
 * is left. Put it in the WHERE of any statement that demotes or removes a User.
 */
export const KEEPS_AN_ADMIN = "(role <> 'admin' OR EXISTS (SELECT 1 FROM users WHERE role = 'admin' AND id <> ?1))"

export type RoleChange = 'changed' | 'last_admin' | 'no_such_user'

/** Gives the User a role, unless that would leave no Admin. */
export async function changeRole(db: D1Database, userId: string, role: Role): Promise<RoleChange> {
  const [updated, found] = await db.batch([
    db.prepare(`UPDATE users SET role = ?2 WHERE id = ?1 AND (?2 = 'admin' OR ${KEEPS_AN_ADMIN})`).bind(userId, role),
    db.prepare('SELECT 1 FROM users WHERE id = ?1').bind(userId),
  ])
  if (updated.meta.changes > 0) return 'changed'
  return found.results.length > 0 ? 'last_admin' : 'no_such_user'
}

/** Adds a User with a first password. Null when the email already has a User. */
export async function createUser(db: D1Database, email: string, role: Role, password: string): Promise<{ id: string } | null> {
  const id = crypto.randomUUID()
  const stored = await hashPassword(password)
  const inserted = await db
    .prepare(
      'INSERT INTO users (id, email, role, pass_hash, pass_salt, iterations, password_set_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING',
    )
    .bind(id, email, role, stored.hash, stored.salt, stored.iterations, Date.now())
    .run()
  return inserted.meta.changes > 0 ? { id } : null
}

/**
 * Gives the User a new password and signs out their browsers and devices, all but the one whose
 * token hash is `keepTokenHash`. The new `password_set_at` (always later than the old one) stops
 * their MCP grants too. False when there is no such User.
 */
export async function setPassword(db: D1Database, userId: string, password: string, keepTokenHash: string | null = null): Promise<boolean> {
  const stored = await hashPassword(password)
  const [updated] = await db.batch([
    db
      .prepare('UPDATE users SET pass_hash = ?2, pass_salt = ?3, iterations = ?4, password_set_at = MAX(password_set_at + 1, ?5) WHERE id = ?1')
      .bind(userId, stored.hash, stored.salt, stored.iterations, Date.now()),
    db.prepare('DELETE FROM auth_tokens WHERE user_id = ?1 AND token_hash IS NOT ?2').bind(userId, keepTokenHash),
  ])
  return updated.meta.changes > 0
}

export type Removal = 'removed' | 'last_admin' | 'no_such_user'

/**
 * Removes a User, unless they are the last Admin: signs out their browsers and devices and deletes
 * their Progress, which is everything stored under their id (their partition, see partition.ts,
 * and any image or counter row keyed by it), all in one transaction. The shared Library stays. The data goes only once the User is gone, so a refused removal deletes nothing.
 * Their MCP grants are the caller's (they live in the OAuth provider's KV, not in D1).
 */
export async function removeUser(db: D1Database, userId: string): Promise<Removal> {
  // An id with no User is never used to delete anything, so stored data that belongs to no User
  // stays put.
  if (!(await db.prepare('SELECT 1 FROM users WHERE id = ?1').bind(userId).first())) return 'no_such_user'
  const gone = 'NOT EXISTS (SELECT 1 FROM users WHERE id = ?1)'
  const [removed] = await db.batch([
    db.prepare(`DELETE FROM users WHERE id = ?1 AND ${KEEPS_AN_ADMIN}`).bind(userId),
    db.prepare(`DELETE FROM auth_tokens WHERE user_id = ?1 AND ${gone}`).bind(userId),
    db.prepare(`DELETE FROM records WHERE owner = ?1 AND ${gone}`).bind(userId),
    db.prepare(`DELETE FROM blobs WHERE owner = ?1 AND ${gone}`).bind(userId),
    db.prepare(`DELETE FROM counters WHERE owner = ?1 AND ${gone}`).bind(userId),
    db.prepare(`DELETE FROM speech_usage WHERE user_id = ?1 AND ${gone}`).bind(userId),
  ])
  if (removed.meta.changes > 0) return 'removed'
  // Removed by someone else meanwhile, or kept as the last Admin.
  return (await db.prepare('SELECT 1 FROM users WHERE id = ?1').bind(userId).first()) ? 'last_admin' : 'no_such_user'
}
