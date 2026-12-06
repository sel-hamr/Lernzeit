/*
 * The database upgrade that moved a User's own state off the Library records (a Question's answer,
 * a doc's and a story's reading state, a Topic's Goal) into Progress tables of its own
 * (@lernzeit/core/personal).
 *
 * It moves the fields only on a browser whose library is its own: one that never merged into the
 * cloud. On a browser that did, the Library records came from the cloud, and their fields are the
 * values of whoever wrote them: the cloud's migration (worker/migrations/0006) moved the first
 * Admin's into their Progress and stripped them from the Library, which this browser pulls. Until
 * then the screens ignore the old fields.
 */
import type { Transaction } from 'dexie'
import { movePersonalFields, PROGRESS_TABLE_OF } from '@lernzeit/core/personal'

/** The `meta` key the first sign-in sets (MERGED_KEY in src/sync/firstSignIn.ts). */
const MERGED = 'merged'

export async function moveOwnFields(tx: Transaction): Promise<void> {
  if ((await tx.table('meta').get(MERGED))?.value) return
  for (const tbl of Object.keys(PROGRESS_TABLE_OF) as (keyof typeof PROGRESS_TABLE_OF)[]) {
    const before = (await tx.table(tbl).toArray()) as Record<string, unknown>[]
    const { rows, progress } = movePersonalFields(tbl, before)
    await tx.table(tbl).bulkPut(rows.filter((row, i) => row !== before[i]))
    await tx.table(PROGRESS_TABLE_OF[tbl]).bulkPut(progress.map(({ row }) => row))
  }
}
