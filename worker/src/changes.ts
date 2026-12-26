/**
 * Writing records: the one path every write takes, whether a device pushes it (`POST /api/sync/push`)
 * or the MCP server makes it. `validateChanges` checks what comes in; `applyChanges` stores it with
 * newest `updatedAt` winning per record (a tie goes to the later arrival), puts each record in its
 * partition (the shared Library or the User's Progress, see partition.ts), stamps every record it
 * changes with one new `seq` from the database's one counter, and drops the bytes of images it deleted.
 * Deleting a Library card deletes every User's Progress on it in the same write (see CARD_PROGRESS_TABLES).
 * Progress that arrives later for a deleted card is stored: the card may be on its way back (a restore
 * empties the Library before it uploads the backup), and the apps' queues leave out a review with no card.
 *
 * Devices stamp their changes with their own clocks. A time ahead of the server's is brought back to it
 * (MAX_CLOCK_AHEAD), or a device with a fast clock would beat every later edit. A change that loses has
 * the record it lost to numbered again, so the device that pushed it pulls the winner although its
 * cursor was past it. That needs nothing of the apps, so older ones get it too.
 *
 * A Library record comes in without the fields that are a User's own (a Question's answer, doc and
 * story reading, a Topic's Goal: PERSONAL_FIELDS in core's personal.ts), which an older app still
 * sends: they live in the User's Progress now, and kept on the Library every User would read them.
 *
 * A tool call writes only if nothing else wrote since it started (`expectSeq`): D1 gives a call no
 * isolation, and an action rewrites whole records it read (a grammar topic with its exercises), so
 * two calls at once would otherwise lose one's work.
 */
import {
  MAX_ID_LENGTH,
  MAX_PUSH_CHANGES,
  MAX_RECORD_BYTES,
  SYNC_TABLES,
  isSynced,
  recordId,
  type SyncChange,
  type SyncTable,
} from '@lernzeit/core/sync'
import { CARD_PROGRESS_TABLES } from '@lernzeit/core/cardPack'
import { withoutPersonalFields } from '@lernzeit/core/personal'
import { COUNTER, LIBRARY, LIBRARY_TABLES_SQL } from './partition.ts'

/**
 * D1 takes strings of at most 2 MB. The changes go to D1 as one JSON string in which each record's
 * data is a JSON string again, so its escapes are escaped twice and it can outgrow the body.
 */
export const D1_MAX_VALUE_BYTES = 2_000_000

/** How far ahead of the server's clock a change's time may be, in ms: clocks that keep themselves right are off by less. */
export const MAX_CLOCK_AHEAD = 5_000

export const BUMP_COUNTER = `INSERT INTO counters (owner, seq) VALUES ('${COUNTER}', 1) ON CONFLICT (owner) DO UPDATE SET seq = seq + 1`
export const CURRENT_SEQ = `(SELECT seq FROM counters WHERE owner = '${COUNTER}')`

/**
 * BUMP_COUNTER for a write that expects the counter at ?1: anything else sets it to NULL, which
 * counters.seq refuses, so the batch fails and D1 rolls all of it back. With ?1 = 0 (nothing was
 * written yet) any row at all is a later write. When the counter row is missing while a seq is
 * expected, the records' NOT NULL seq refuses the write the same way.
 */
const BUMP_COUNTER_FROM_NOTHING = `INSERT INTO counters (owner, seq) VALUES ('${COUNTER}', 1) ON CONFLICT (owner) DO UPDATE SET seq = NULL`
const BUMP_COUNTER_FROM = `UPDATE counters SET seq = CASE WHEN seq = ?1 THEN seq + 1 ELSE NULL END WHERE owner = '${COUNTER}'`
const MOVED_ON = /NOT NULL constraint failed: (counters|records)\.seq/

/** The partition of the change `j.value`, written by the User ?1: their own for Progress, the Library's for Library records. */
const CHANGE_PARTITION = `CASE WHEN j.value ->> 'tbl' IN (${LIBRARY_TABLES_SQL}) THEN '${LIBRARY}' ELSE ?1 END`

/**
 * ?1 is the User writing, ?2 the changes and ?3 the latest time a change may have now. A record stored
 * with a later time than that (before times were brought back) says nothing about when it was written,
 * so it gives way.
 */
const UPSERT_RECORDS = `INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq)
SELECT ${CHANGE_PARTITION}, j.value ->> 'tbl', j.value ->> 'id', j.value ->> 'data', j.value ->> 'updatedAt', j.value ->> 'deleted',
       ${CURRENT_SEQ}
FROM json_each(?2) AS j WHERE true
ON CONFLICT (owner, tbl, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at,
  deleted = excluded.deleted, seq = excluded.seq
WHERE excluded.updated_at >= records.updated_at OR records.updated_at > ?3`

/**
 * Gives the records this write's changes lost to its `seq`, so that they are pulled again (?1 and ?2
 * as in UPSERT_RECORDS, which numbered the changes that won).
 */
const RENUMBER_WINNERS = `UPDATE records SET seq = ${CURRENT_SEQ}
WHERE seq < ${CURRENT_SEQ} AND (owner, tbl, id) IN (SELECT ${CHANGE_PARTITION}, j.value ->> 'tbl', j.value ->> 'id' FROM json_each(?2) AS j)`

/** The bytes of the images this write deleted go with them. */
const DELETE_TOMBSTONED_BLOBS = `DELETE FROM blobs WHERE owner = '${LIBRARY}' AND id IN (SELECT id FROM records WHERE owner = '${LIBRARY}'
  AND tbl = 'images' AND deleted = 1 AND seq = ${CURRENT_SEQ})`

/**
 * One statement per card Progress table (reviews, review logs, drill scores) that turns every User's
 * live rows matching `cards`, a condition on the row, into tombstones at `updatedAt`, stamped with
 * the current `seq` so each User's devices pull the deletes. Deleting cards through a push uses it,
 * and so does an Admin's reset (reset.ts).
 */
export function tombstoneCardProgress(updatedAt: string, cards: string): string[] {
  return CARD_PROGRESS_TABLES.map(
    (tbl) => `UPDATE records SET data = NULL, deleted = 1, updated_at = ${updatedAt}, seq = ${CURRENT_SEQ}
WHERE owner IN (SELECT id FROM users) AND tbl = '${tbl}' AND deleted = 0
  AND ${cards}`,
  )
}

/** The deleted Library card a card Progress row (`records`) is about, in the subquery `card`. */
const ITS_CARD = `card.owner = '${LIBRARY}' AND card.tbl = 'cards' AND card.id = json_extract(records.data, '$.cardId')`

/**
 * Every User's Progress on the Library cards this write deleted becomes tombstones with the same
 * `seq`. ?1 is a JSON array of the ids of the cards the write sends as deleted; only those whose
 * tombstone was stored count (newest wins, so an older delete is not). Each statement looks up
 * every User's live rows of each card in that table's index on (owner, cardId) (migrations/0002),
 * so a write without card deletes reads nothing. The tombstone's time never goes back from the
 * record's own.
 */
const TOMBSTONE_CARD_PROGRESS = tombstoneCardProgress(
  `MAX(updated_at, (SELECT card.updated_at FROM records AS card WHERE ${ITS_CARD}))`,
  `json_extract(data, '$.cardId') IN (SELECT value FROM json_each(?1))
  AND EXISTS (SELECT 1 FROM records AS card WHERE ${ITS_CARD} AND card.deleted = 1 AND card.seq = ${CURRENT_SEQ})`,
)

const READ_SEQ = `SELECT ${CURRENT_SEQ} AS seq`

/** A change as statement UPSERT_RECORDS reads it from the JSON array. */
interface StoredChange {
  tbl: SyncTable
  id: string
  data: string | null
  updatedAt: number
  deleted: 0 | 1
}

const tables = new Set<string>(SYNC_TABLES)
const encoder = new TextEncoder()

/** What is wrong with a write, in words for whoever sent it. The push route answers it with `status`. */
export class ChangeError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 413 = 400,
  ) {
    super(message)
  }
}

/** Something else was written after `expectSeq`, so nothing of this write was stored. */
export class BusyError extends Error {
  constructor() {
    super('The library changed while the call ran.')
  }
}

/** The changes, checked. Throws ChangeError naming the first bad change. */
export function validateChanges(changes: unknown): SyncChange[] {
  if (!Array.isArray(changes)) throw new ChangeError('Send { changes: [...] }.')
  if (changes.length > MAX_PUSH_CHANGES) throw new ChangeError(`Push at most ${MAX_PUSH_CHANGES} changes at a time.`)
  return changes.map((change, i) => validateChange(change, i))
}

function validateChange(change: unknown, i: number): SyncChange {
  const bad = (problem: string) => new ChangeError(`Change ${i} ${problem}`)
  if (typeof change !== 'object' || change === null || Array.isArray(change)) throw bad('is not an object.')
  const { tbl, id, data, updatedAt, deleted } = change as Record<string, unknown>
  if (typeof tbl !== 'string' || !tables.has(tbl)) throw bad(`has an unknown table ${JSON.stringify(tbl)}.`)
  if (typeof id !== 'string' || id.length === 0 || id.length > MAX_ID_LENGTH) throw bad(`needs an id of 1 to ${MAX_ID_LENGTH} characters.`)
  if (!isSynced(tbl, id)) throw bad(`is the kv key "${id}", which does not sync.`)
  if (typeof updatedAt !== 'number' || !Number.isSafeInteger(updatedAt) || updatedAt < 0) {
    throw bad('needs updatedAt as a whole number of milliseconds, 0 or more.')
  }
  if (typeof deleted !== 'boolean') throw bad('needs deleted as true or false.')
  if (deleted) return { tbl: tbl as SyncTable, id, data: null, updatedAt, deleted: true }
  if (data === undefined || data === null) throw bad('needs data unless it is deleted.')
  if (typeof data !== 'object' || Array.isArray(data)) throw bad('needs data as an object.')
  const field = tbl === 'kv' ? 'key' : 'id'
  if (recordId(tbl as SyncTable, data) !== id) throw bad(`has data whose ${field} is not "${id}".`)
  if (encoder.encode(JSON.stringify(data)).byteLength > MAX_RECORD_BYTES) throw bad(`(${tbl}/${id}) is over ${MAX_RECORD_BYTES} bytes.`)
  return { tbl: tbl as SyncTable, id, data: withoutPersonalFields(tbl, data), updatedAt, deleted: false }
}

/**
 * Stores validated changes from the User `userId` in one batch, Library records in the shared
 * Library and the rest in the User's Progress. Whether the User may change the Library is the
 * caller's to check. Returns how many records changed and the `seq` stamped on them (the current
 * counter when there was nothing to write).
 *
 * With `expectSeq` (the counter when the caller read the library, 0 for none), it stores them only
 * if the counter is still there, and otherwise throws BusyError having stored nothing. A device's
 * push leaves it out: newest `updatedAt` wins per record.
 */
export async function applyChanges(
  db: D1Database,
  userId: string,
  changes: SyncChange[],
  options: { expectSeq?: number } = {},
): Promise<{ applied: number; seq: number }> {
  if (changes.length === 0) {
    const row = await db.prepare(READ_SEQ).first<{ seq: number | null }>()
    return { applied: 0, seq: row?.seq ?? 0 }
  }
  const latest = Date.now() + MAX_CLOCK_AHEAD
  const stored: StoredChange[] = changes.map((change) => ({
    tbl: change.tbl,
    id: change.id,
    data: change.deleted ? null : JSON.stringify(change.data),
    updatedAt: Math.min(change.updatedAt, latest),
    deleted: change.deleted ? 1 : 0,
  }))
  const payload = JSON.stringify(stored)
  if (encoder.encode(payload).byteLength > D1_MAX_VALUE_BYTES) {
    throw new ChangeError('That push is too large to store at once. Push fewer changes at a time.', 413)
  }
  const deletedCards = JSON.stringify(changes.flatMap((change) => (change.tbl === 'cards' && change.deleted ? [change.id] : [])))
  const { expectSeq } = options
  const bump =
    expectSeq === undefined
      ? db.prepare(BUMP_COUNTER)
      : expectSeq === 0
        ? db.prepare(BUMP_COUNTER_FROM_NOTHING)
        : db.prepare(BUMP_COUNTER_FROM).bind(expectSeq)
  let results: D1Result[]
  try {
    results = await db.batch([
      bump,
      db.prepare(UPSERT_RECORDS).bind(userId, payload, latest),
      db.prepare(DELETE_TOMBSTONED_BLOBS),
      ...TOMBSTONE_CARD_PROGRESS.map((sql) => db.prepare(sql).bind(deletedCards)),
      db.prepare(RENUMBER_WINNERS).bind(userId, payload),
      db.prepare(READ_SEQ),
    ])
  } catch (error) {
    if (expectSeq !== undefined) {
      if (error instanceof Error && MOVED_ON.test(error.message)) throw new BusyError()
      // D1 may word the refusal differently: whatever failed, a moved counter means someone else wrote first.
      // A failure that did commit (a timeout, say) shows a moved counter and is retried as busy: the safe direction.
      // If the re-read fails too, the batch's own error is the root cause and is the one thrown.
      let current: number | undefined
      try {
        current = (await db.prepare(READ_SEQ).first<{ seq: number | null }>())?.seq ?? 0
      } catch {
        throw error
      }
      if (current !== expectSeq) throw new BusyError()
    }
    throw error
  }
  const upserted = results[1]
  const current = results[results.length - 1]
  return { applied: upserted.meta.changes, seq: (current.results[0] as { seq: number }).seq }
}
