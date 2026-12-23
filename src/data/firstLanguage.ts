import { STUDY_TABLES } from '@lernzeit/core/firstLanguage'
import type { LanguageCode } from '@lernzeit/core/languages'
import { db, KV_KEYS, type LernzeitDB } from '@/db/db'
import { setLearningLanguage } from './learningLanguage'
import { queueTour } from './tour'

/** Whether a current Learning language is saved here, and any Progress from studying: who is asked what they want to learn. */
export async function readFirstLanguageFacts(database: LernzeitDB = db): Promise<{ picked: boolean; studied: boolean }> {
  const [saved, ...studied] = await Promise.all([database.kv.get(KV_KEYS.learningLanguage), ...STUDY_TABLES.map((tbl) => database.table(tbl).limit(1).count())])
  return { picked: saved !== undefined, studied: studied.some((n) => n > 0) }
}

/** Saves what a new User wants to learn. The tour then starts by itself, in that language. */
export async function pickFirstLanguage(code: LanguageCode, database: LernzeitDB = db): Promise<void> {
  await database.transaction('rw', database.kv, async () => {
    await setLearningLanguage(code, database)
    await queueTour(database)
  })
}
