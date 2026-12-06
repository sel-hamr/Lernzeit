/*
 * What this phone offers for the account kept on it (account.tsx), or for none: whether it may
 * change the Library, make Private topics and add the starter, by the same rules as the web
 * (packages/core/src/roles.ts). A Normal user reads the Library and practises, so the screens leave
 * the Library's controls out and the editors' routes stay shut (app/_layout.tsx). The role is the
 * one kept with the account, so it holds offline and changes at a sync (role.ts). Each hook is live:
 * a role changed at a sync shows at once.
 *
 * Hiding the controls is not the protection: the cloud refuses a Normal user's Library change
 * (docs/adr/0001-shared-library-per-user-progress.md).
 */
import { canEditLibrary, canMakePrivateTopics, offersStarter } from '@lernzeit/core/roles'
import { useAccount } from './account'

/** The role signed in here, or null with no account. */
function useRole() {
  return useAccount()?.role ?? null
}

/** Whether the screens offer to change the Library. */
export function useCanEditLibrary(): boolean {
  return canEditLibrary(useRole())
}

/** Whether the screens offer to make Private topics: only with an account. */
export function useCanMakePrivateTopics(): boolean {
  return canMakePrivateTopics(useRole())
}

/** Whether the screens offer the starter: only with no account. */
export function useOffersStarter(): boolean {
  return offersStarter(useRole())
}
