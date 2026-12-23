/**
 * Where records live in D1. The Library is one partition shared by every User, and each User's
 * Progress is a partition of its own, keyed by their id: `records.owner` and `blobs.owner` hold
 * the partition. Image bytes belong to the Library.
 *
 * One change counter numbers every write in the database, whichever partition it lands in, so a
 * device can pull the Library and its own Progress as one ordered stream with one cursor.
 *
 * The keys start with `*`, which no User id does (the first User's is `owner`, every other one a UUID).
 */
import { LIBRARY_TABLES, isLibraryTable, type SyncTable } from '@lernzeit/core/sync'

/** The partition of the Library. */
export const LIBRARY = '*library'

/** The partition of OpenRouter audio of Library material, in `blobs` only (voices.ts). */
export const VOICES = '*voices'

/** The `counters` row of the one change counter. */
export const COUNTER = '*'

/** The Library tables as an SQL list, for `tbl IN (...)`. */
export const LIBRARY_TABLES_SQL = LIBRARY_TABLES.map((tbl) => `'${tbl}'`).join(', ')

/** The partition a record of `tbl` belongs to, for the User `userId`. */
export function partitionOf(tbl: SyncTable, userId: string): string {
  return isLibraryTable(tbl) ? LIBRARY : userId
}
