/**
 * Users and their roles. There is always at least one Admin: a change that would leave none is
 * refused. The check sits inside the same SQL statement as the change, so two changes sent at the
 * same moment cannot both pass it (D1 runs one statement at a time).
 */
import type { Role } from './auth.ts'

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
