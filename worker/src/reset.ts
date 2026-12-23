/**
 * Starting over in the cloud. Records are never removed: each one becomes a tombstone stamped with
 * one new `seq` from the change counter, so every device pulls the deletes (sync.ts).
 *
 * - `resetLibrary` (an Admin's Delete all data, and the first step of their restore): the whole
 *   Library with its image bytes, the Admin's own Progress, and every other User's card Progress
 *   (reviews, review logs, drill scores) on the deleted cards, as deleting a card through a push
 *   does (changes.ts). A restore names the cards its backup brings back, and everyone's Progress on
 *   those stays. The rest of the other Users' Progress (Study sessions, Goals, Tasks, answers,
 *   settings) is theirs and stays.
 * - `resetProgress` (Reset my Progress, for every User): the User's own Progress, nothing else.
 *
 * Both keep the User's current Learning language (docs/languages.md). A restore uploads the backup's after it.
 */
import { LEARNING_LANGUAGE_KEY, MAX_ID_LENGTH } from '@lernzeit/core/sync'
import { BUMP_COUNTER, CURRENT_SEQ, ChangeError, D1_MAX_VALUE_BYTES, tombstoneCardProgress } from './changes.ts'
import { LIBRARY } from './partition.ts'

const encoder = new TextEncoder()

/** Tombstones every live record of the partition ?1 at ?2, but the User's current Learning language (`keptByReset`). */
const TOMBSTONE_ALL = `UPDATE records SET data = NULL, deleted = 1, updated_at = ?2, seq = ${CURRENT_SEQ}
WHERE owner = ?1 AND deleted = 0 AND NOT (tbl = 'kv' AND id = '${LEARNING_LANGUAGE_KEY}')`

/** Every User's live card Progress at ?1, but on the cards in the JSON array ?2. */
const TOMBSTONE_CARD_PROGRESS = tombstoneCardProgress('?1', `json_extract(data, '$.cardId') NOT IN (SELECT value FROM json_each(?2))`)

/**
 * The cards a restore keeps everyone's Progress on, from the body `{ keepCards?: string[] }`; none
 * for Delete all data. Throws ChangeError when the list is not card ids, or too long to store.
 */
export function parseKeepCards(body: unknown): string[] {
  const keepCards = typeof body === 'object' && body !== null ? (body as { keepCards?: unknown }).keepCards : undefined
  if (keepCards === undefined) return []
  if (!Array.isArray(keepCards) || !keepCards.every((id) => typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH)) {
    throw new ChangeError(`keepCards must be a list of card ids of 1 to ${MAX_ID_LENGTH} characters.`)
  }
  if (encoder.encode(JSON.stringify(keepCards)).byteLength > D1_MAX_VALUE_BYTES) throw new ChangeError('keepCards is too long to store.', 413)
  return keepCards as string[]
}

/** Empties the Library for the Admin `adminId`, keeping everyone's Progress on `keepCards`. Returns the reset's time. */
export async function resetLibrary(db: D1Database, adminId: string, keepCards: string[] = []): Promise<number> {
  const at = Date.now()
  const keep = JSON.stringify(keepCards)
  await db.batch([
    db.prepare(BUMP_COUNTER),
    db.prepare(TOMBSTONE_ALL).bind(adminId, at),
    db.prepare(TOMBSTONE_ALL).bind(LIBRARY, at),
    db.prepare('DELETE FROM blobs WHERE owner = ?1').bind(LIBRARY),
    ...TOMBSTONE_CARD_PROGRESS.map((sql) => db.prepare(sql).bind(at, keep)),
  ])
  return at
}

/** Empties the Progress of the User `userId` and nothing else. Returns the reset's time. */
export async function resetProgress(db: D1Database, userId: string): Promise<number> {
  const at = Date.now()
  await db.batch([db.prepare(BUMP_COUNTER), db.prepare(TOMBSTONE_ALL).bind(userId, at)])
  return at
}
