import { db, type LernzeitDB } from '@/db/db'
import { livingCards, practiceDays, type PracticeDay } from '@lernzeit/core/practiceDays'
import type { PracticeRun } from '@lernzeit/core/types'

/**
 * Saves a review session as it stands. The review page calls this after every
 * rating and undo, so a session left half-way is kept too. A session with no
 * rating left (all of them undone) is removed.
 */
export async function savePracticeRun(run: PracticeRun, database: LernzeitDB = db) {
  if (run.reviewed > 0) await database.practiceRuns.put(run)
  else await database.practiceRuns.delete(run.id)
}

/**
 * The newest `count` days with practice of cards that still exist (`isCard`), newest first. It reads the
 * review logs a day at a time, since the whole history grows without limit.
 */
export async function recentPracticeDays(count: number, isCard: (cardId: string) => boolean, database: LernzeitDB = db): Promise<PracticeDay[]> {
  const found: PracticeDay[] = []
  for (const day of (await database.reviewLogs.orderBy('day').uniqueKeys()).reverse()) {
    if (found.length === count) break
    const [practised] = practiceDays(await database.reviewLogs.where('day').equals(day).toArray())
    const cardIds = practised ? livingCards(practised, isCard) : []
    if (cardIds.length) found.push({ day: practised.day, cardIds })
  }
  return found
}
