/*
 * What this browser offers for the account kept on it (src/sync/account.ts), or for none: whether
 * it may change the Library, make Private topics and add the starter. The rules are the same on
 * Android (packages/core/src/roles.ts). The role is kept with the account, so it holds offline and
 * changes at a sync. A Normal user reads the Library and practises, so the screens leave the
 * Library's controls out.
 *
 * Hiding the controls is not the protection: the cloud refuses a Normal user's Library change
 * (docs/adr/0001-shared-library-per-user-progress.md).
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { canEditLibrary, canMakePrivateTopics, offersStarter } from '@lernzeit/core/roles'
import type { Account } from '@/sync/account'

const LibraryAccess = createContext({ canEdit: true, privateTopics: false, starter: true })

/** Tells the pages below what the account signed in here (or none) may change and is offered. */
export function LibraryAccessProvider({ account, children }: { account: Account | null | undefined; children?: ReactNode }) {
  const role = account?.role ?? null
  const canEdit = canEditLibrary(role)
  const privateTopics = canMakePrivateTopics(role)
  const starter = offersStarter(role)
  const value = useMemo(() => ({ canEdit, privateTopics, starter }), [canEdit, privateTopics, starter])
  return <LibraryAccess.Provider value={value}>{children}</LibraryAccess.Provider>
}

/** Whether the screens offer to change the Library. */
// eslint-disable-next-line react-refresh/only-export-components
export function useCanEditLibrary(): boolean {
  return useContext(LibraryAccess).canEdit
}

/** Whether the screens offer to make Private topics. */
// eslint-disable-next-line react-refresh/only-export-components
export function useCanMakePrivateTopics(): boolean {
  return useContext(LibraryAccess).privateTopics
}

/** Whether the screens offer the starter: only without signing in. */
// eslint-disable-next-line react-refresh/only-export-components
export function useOffersStarter(): boolean {
  return useContext(LibraryAccess).starter
}
