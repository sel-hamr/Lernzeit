/*
 * The User's Sentences over the local library, with the web's rules (src/data/sentences.ts,
 * docs/sentences.md). Claude adds and changes them; the phone shows them, counts how often each was
 * seen (`sentenceStudy`, the User's Progress) and deletes them.
 */
import { sentenceSeen } from '@lernzeit/core/sentences'
import type { Sentence, SentenceStudy } from '@lernzeit/core/types'
import { useInLanguage } from '../data/learningLanguage'
import type { LocalLibrary } from '../store/library'
import { useLiveQuery } from '../store/live'

/** The User's Sentences in this screen's Learning language, in no order: the screen orders them (@lernzeit/core/sentences). */
export const useSentences = (): Sentence[] => useInLanguage(useLiveQuery(['sentences'], (l) => l.list<Sentence>('sentences'), []))

/** How often the User has seen each Sentence. A record may outlive its Sentence, and is then ignored. */
export const useSentenceStudies = (): SentenceStudy[] => useLiveQuery(['sentenceStudy'], (l) => l.list<SentenceStudy>('sentenceStudy'), [])

/** Counts the Sentence as seen now that it is on screen, at most once per local day. */
export function markSentenceSeen(library: LocalLibrary, id: string, now = Date.now()): void {
  library.write(() => {
    if (!library.get('sentences', id)) return
    const seen = sentenceSeen(id, library.get<SentenceStudy>('sentenceStudy', id), now)
    if (seen) library.put('sentenceStudy', seen)
  })
}

/** Deletes a Sentence and its study record in the same write. Study time already saved stays in History. */
export function deleteSentence(library: LocalLibrary, id: string): void {
  library.write(() => {
    if (library.get('sentences', id)) library.remove('sentences', id)
    if (library.get('sentenceStudy', id)) library.remove('sentenceStudy', id)
  })
}
