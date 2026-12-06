/*
 * The signed-in User's role on this browser. It is kept with the account in `meta.account`
 * (`{ email, role }`), so it is known offline and after a restart, and asked from the cloud again
 * after each sync, so a role an Admin changed shows at the next sync. The pages read it through
 * src/app/libraryAccess.tsx; the first-sign-in merge reads it to leave the Library alone for a
 * Normal user (firstSignIn.ts).
 */
import { db, type LernzeitDB } from '@/db/db'
import type { Role } from '@lernzeit/core/roles'
import { authStatus } from './api'

/** `meta` key of the account signed in here. */
export const ACCOUNT_KEY = 'account'

/** What `meta.account` holds. */
export interface StoredAccount {
  email?: unknown
  role?: unknown
}

/** The role in a kept account. One kept from before roles has none: it was the owner, now the first Admin. */
export function roleOf(account: StoredAccount | undefined): Role {
  return account?.role === 'normal' ? 'normal' : 'admin'
}

/** The role of the account signed in here, undefined without one. Asks no server. */
export async function readRole(database: LernzeitDB = db): Promise<Role | undefined> {
  const account = (await database.meta.get(ACCOUNT_KEY))?.value as StoredAccount | undefined
  return typeof account?.email === 'string' ? roleOf(account) : undefined
}

/** The role from the cloud (`/api/auth/status`). Undefined while signed out or offline. */
export async function fetchRole(): Promise<Role | undefined> {
  const status = await authStatus().catch(() => undefined)
  return status?.signedIn ? status.role : undefined
}

/** Asks the cloud for the role and keeps it with the account. Offline, or signed out, the kept role stays. */
export async function refreshRole(database: LernzeitDB = db): Promise<void> {
  const role = await fetchRole()
  if (!role) return
  await database.transaction('rw', database.meta, async () => {
    const account = (await database.meta.get(ACCOUNT_KEY))?.value as StoredAccount | undefined
    if (typeof account?.email !== 'string' || account.role === role) return
    await database.meta.put({ key: ACCOUNT_KEY, value: { ...account, role } })
  })
}
