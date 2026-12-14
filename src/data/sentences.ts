import { db, type LernzeitDB } from '@/db/db'
import { sentenceSeen } from '@lernzeit/core/sentences'

/*
 * The User's Sentences (docs/sentences.md). Claude adds and changes them; the app shows them,
 * counts how often each was seen, and deletes them.
 */

/** Counts the Sentence as seen now that it is on screen, at most once per local day. */
export async function markSentenceSeen(id: string, database: LernzeitDB = db) {
  await database.transaction('rw', database.sentences, database.sentenceStudy, async () => {
    if (!(await database.sentences.get(id))) return
    const seen = sentenceSeen(id, await database.sentenceStudy.get(id), Date.now())
    if (seen) await database.sentenceStudy.put(seen)
  })
}

/** Deletes a Sentence and its study record in the same write. Study time already saved stays in History. */
export async function deleteSentence(id: string, database: LernzeitDB = db) {
  await database.transaction('rw', database.sentences, database.sentenceStudy, async () => {
    await database.sentences.delete(id)
    await database.sentenceStudy.delete(id)
  })
}
