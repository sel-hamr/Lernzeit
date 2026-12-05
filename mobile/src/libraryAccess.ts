/*
 * Whether this phone may change the Library: add, edit, delete, move or import Decks, cards,
 * stories (AI stories too), Questions, grammar topics, doc folders and docs. Admins may, and so may
 * a phone with no account. A Normal user reads the Library and practises, so the screens leave
 * those controls out and the editors' routes stay shut (app/_layout.tsx). The role is the one kept
 * with the account (account.tsx), so it holds offline and changes at a sync (role.ts).
 *
 * Hiding the controls is not the protection: the cloud refuses a Normal user's Library change
 * (docs/adr/0001-shared-library-per-user-progress.md).
 */
import { useAccount, type Account } from './account'

export function canEditLibrary(account: Account | null): boolean {
  return account?.role !== 'normal'
}

/** Whether the screens offer to change the Library. Live: a role changed at a sync shows at once. */
export function useCanEditLibrary(): boolean {
  return canEditLibrary(useAccount())
}
