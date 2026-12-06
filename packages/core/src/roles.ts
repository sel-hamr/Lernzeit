/*
 * Users and their roles (GLOSSARY.md), and what each app offers for them. Both apps decide from the
 * role kept with the account signed in on them, or from there being none: local-only use, never
 * signed in, is one person's own library.
 *
 * Hiding a control is not the protection: the cloud refuses a Normal user's Library change
 * (docs/adr/0001-shared-library-per-user-progress.md).
 */

/** Every User is an Admin or a Normal user. */
export type Role = 'admin' | 'normal'

/**
 * Whether the app offers to change the Library: add, edit, delete, move or import Decks, cards,
 * stories (AI stories too), Questions, grammar topics, doc folders, docs and Topics. Admins may, and
 * so may local-only use (`null`); a Normal user reads the Library and practises.
 */
export function canEditLibrary(role: Role | null): boolean {
  return role !== 'normal'
}

/**
 * Whether the app offers Private topics: every signed-in User, Admin or Normal user, may make their
 * own. Local-only use (`null`) has no Library to share, so its Topics are its own already.
 */
export function canMakePrivateTopics(role: Role | null): boolean {
  return role !== null
}

/**
 * Whether the app offers the starter (the welcome's German, the Starter buttons and Starter
 * content): only local-only use (`null`). A signed-in app never offers or seeds it, whatever the
 * role, because the cloud Library has it from the start (`npm run cloud:owner`, docs/cloud.md).
 */
export function offersStarter(role: Role | null): boolean {
  return role === null
}
