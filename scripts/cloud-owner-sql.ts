/**
 * The SQL `npm run cloud:owner` runs: it makes the email an Admin with this password. It holds the
 * hash and salt, never the password. Kept apart from cloud-owner.ts, which needs Node, so the
 * Worker tests can run these statements against the real schema.
 *
 * - A new email becomes a new Admin. The very first User gets the id `owner`, the one MCP grants
 *   use until Claude can sign in any User.
 * - An existing email (Admin or Normal user) keeps its id and synced data, becomes an Admin, gets
 *   the new password, and its browsers and devices are signed out. A new `password_set_at` also
 *   stops its MCP grants. Other Users are left alone.
 *
 * Each statement is one line, as `wrangler d1 execute --file` and D1's batch both take it.
 */
import type { StoredPassword } from '../worker/src/password.ts'

/** The id of the first User, and the OAuth user every MCP grant belongs to for now. */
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
