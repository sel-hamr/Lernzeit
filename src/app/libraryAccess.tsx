/*
 * Whether this browser may change the Library: add, edit, delete, move or import Decks, cards,
 * stories (AI stories too), Questions, grammar topics, doc folders, docs and Topics. Admins may,
 * and so may local-only use (never signed in), which is one person's own library. A Normal user
 * reads the Library and practises, so the screens leave those controls out; the role comes from the
 * account kept on this browser (src/sync/account.ts), so it holds offline and changes at a sync.
 *
 * Hiding the controls is not the protection: the cloud refuses a Normal user's Library change
 * (docs/adr/0001-shared-library-per-user-progress.md).
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type { Account } from '@/sync/account'

function canEditLibrary(account: Account | null | undefined): boolean {
  return account?.role !== 'normal'
}

/**
 * Whether this browser offers Private topics: every signed-in User, Admin or Normal user, may make
 * their own (GLOSSARY.md). Local-only use has no Library to share, so its Topics are its own already.
 */
function canMakePrivateTopics(account: Account | null | undefined): boolean {
  return !!account
}

const LibraryAccess = createContext({ canEdit: true, privateTopics: false })

/** Tells the pages below whether the account signed in here may change the Library. */
export function LibraryAccessProvider({ account, children }: { account: Account | null | undefined; children?: ReactNode }) {
  const canEdit = canEditLibrary(account)
  const privateTopics = canMakePrivateTopics(account)
  const value = useMemo(() => ({ canEdit, privateTopics }), [canEdit, privateTopics])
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
