import { readLanguageCode, type LanguageCode } from '@lernzeit/core/languages'
import { db, KV_KEYS, type LernzeitDB } from '@/db/db'

/** The User's current Learning language: German until one is picked. */
export async function getLearningLanguage(database: LernzeitDB = db): Promise<LanguageCode> {
  return readLanguageCode((await database.kv.get(KV_KEYS.learningLanguage))?.value)
}

/**
 * Switches the User to another Learning language. It is a synced record of its own
 * (`kv/learningLanguage`), as the time zone is, so a switch never rewrites the shared settings.
 */
export async function setLearningLanguage(code: LanguageCode, database: LernzeitDB = db): Promise<void> {
  await database.transaction('rw', database.kv, async () => {
    if ((await database.kv.get(KV_KEYS.learningLanguage))?.value === code) return
    await database.kv.put({ key: KV_KEYS.learningLanguage, value: code })
  })
}
