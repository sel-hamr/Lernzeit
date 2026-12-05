/*
 * The signed-in User's role on this phone, as on the web (src/sync/role.ts): kept with the account
 * (account.tsx) and asked from the cloud again after each sync, so a role an Admin changed shows at
 * the next sync. The screens read it through libraryAccess.ts.
 */
import type { AccountService } from './account'
import { getSyncStatus, subscribeSyncStatus } from './sync/status'

/** Asks for the role each time a sync finishes. Returns the function that stops it. */
export function followRoleOnSync(account: Pick<AccountService, 'refreshRole'>): () => void {
  let state = getSyncStatus().state
  return subscribeSyncStatus(() => {
    const previous = state
    state = getSyncStatus().state
    if (previous === 'syncing' && state === 'idle') void account.refreshRole()
  })
}
