/**
 * The SQL `npm run cloud:owner` runs: it makes the email an Admin with this password. It holds the
 * hash and salt, never the password. Kept apart from cloud-owner.ts, which needs Node, so the
 * Worker tests can run these statements against the real schema.
 *
 * - A new email becomes a new Admin. The very first User gets the id `owner`, which the one owner
 *   of the Worker before Users had, so that owner's data and MCP grants stay theirs.
 * - An existing email (Admin or Normal user) keeps its id and synced data, becomes an Admin, gets
 *   the new password, and its browsers and devices are signed out. A new `password_set_at` also
 *   stops its MCP grants. Other Users are left alone.
 *
 * - On a fresh database, the first Admin's setup also puts the Starters in the empty Library: the
 *   German one (starter-sql.ts), then the others, French and English (starter-add-sql.ts), each under
 *   its own Topic. Later runs leave the Library alone.
 *
 * Each statement is one line, as `wrangler d1 execute --file` and D1's batch both take it.
 */
import type { StoredPassword } from '../worker/src/password.ts'
import { addStarterStatements } from './starter-add-sql.ts'
import { SETTING_UP, starterStatements, type StarterFile } from './starter-sql.ts'

/**
 * The id of the first User: the one owner's id before Users. Every MCP grant carries the id of the
 * User who signed in to allow it (worker/src/oauth.ts); grants from before Users carry this one.
 */
export const FIRST_USER_ID = 'owner'

const sqlString = (text: string) => `'${text.replaceAll("'", "''")}'`

export function adminStatements(email: string, stored: StoredPassword, now: number, newId: string): string[] {
  const e = sqlString(email)
  const id = `CASE WHEN EXISTS (SELECT 1 FROM users) THEN ${sqlString(newId)} ELSE ${sqlString(FIRST_USER_ID)} END`
  const values = [id, e, "'admin'", sqlString(stored.hash), sqlString(stored.salt), Math.trunc(stored.iterations), Math.trunc(now)]
  return [
    `DELETE FROM auth_tokens WHERE user_id IN (SELECT id FROM users WHERE email = ${e})`,
    `INSERT INTO users (id, email, role, pass_hash, pass_salt, iterations, password_set_at) VALUES (${values.join(', ')}) ` +
      'ON CONFLICT (email) DO UPDATE SET role = excluded.role, pass_hash = excluded.pass_hash, pass_salt = excluded.pass_salt, ' +
      'iterations = excluded.iterations, password_set_at = excluded.password_set_at',
  ]
}

/**
 * Clears the failed sign-ins counted for the email with this hash (`emailHash`), from every address, as an
 * Admin's password reset does (worker/src/rateLimit.ts `forgetEmailTries`): the new password works at once.
 */
export function forgetTriesStatement(hash: string): string {
  return `DELETE FROM oauth_hits WHERE bucket = 'sign-in-email' AND substr(ip, 1, ${hash.length + 1}) = ${sqlString(`${hash} `)}`
}

/**
 * What `npm run cloud:owner` runs, but `forgetTriesStatement`: the Starters for an empty Library first, while there is no
 * User yet, then the Admin. `others` are added only while the German `starter` is being set up.
 */
export function cloudOwnerStatements(email: string, stored: StoredPassword, now: number, newId: string, starter: StarterFile, others: StarterFile[] = []): string[] {
  return [
    ...starterStatements(starter, now),
    ...others.flatMap((other) => addStarterStatements(other, now, `starter-${other.topic.trim().toLowerCase()}`, { onlyWhile: SETTING_UP })),
    ...adminStatements(email, stored, now, newId),
  ]
}
