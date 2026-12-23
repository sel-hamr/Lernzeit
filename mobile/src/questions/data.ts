/*
 * Questions over the local library, with the web's rules (src/data/questions.ts): deleting a
 * question takes its old answers along, and blank answers typed in practice are not kept. The
 * answer a User wrote about their own life is their Progress (the `answers` table, see core's personal.ts),
 * joined onto the Question for the screens.
 */
import type { LanguageCode } from '@lernzeit/core/languages'
import { normalizeQuestion, type QuestionInput } from '@lernzeit/core/questions'
import { answerRecord, withAnswers } from '@lernzeit/core/personal'
import type { Question, QuestionAnswer, QuestionResponse, QuestionWithAnswer } from '@lernzeit/core/types'
import { newId } from '../data/ids'
import { useInLanguage } from '../data/learningLanguage'
import type { LocalLibrary } from '../store/library'
import { useLiveQuery } from '../store/live'

/** Every Question with the signed-in User's own answer. */
export const readQuestions = (library: LocalLibrary): QuestionWithAnswer[] => withAnswers(library.list<Question>('questions'), library.list<QuestionAnswer>('answers'))

/** The Questions of this screen's Learning language. */
export const useQuestions = (): QuestionWithAnswer[] => useInLanguage(useLiveQuery(['questions', 'answers'], readQuestions, []))
export const useResponses = (): QuestionResponse[] => useLiveQuery(['responses'], (l) => l.list<QuestionResponse>('responses'), [])

/** A new Question gets `language`; an edited one keeps the one it has. */
export function saveQuestion(library: LocalLibrary, { language, ...input }: QuestionInput & { language: LanguageCode }, existingId?: string): Question {
  const data = normalizeQuestion(input)
  if (!data.question) throw new Error('A question needs some text')
  return library.write(() => {
    const now = Date.now()
    const previous = existingId ? library.get<Question>('questions', existingId) : undefined
    const question: Question = { ...(previous ?? { language }), ...data, id: previous?.id ?? newId(), createdAt: previous?.createdAt ?? now, updatedAt: now }
    library.put('questions', question)
    return question
  })
}

export function deleteQuestion(library: LocalLibrary, id: string): void {
  library.write(() => {
    library.remove('questions', id)
    if (library.get('answers', id)) library.remove('answers', id)
    for (const rid of library.listIds('responses', { questionId: id })) library.remove('responses', rid)
  })
}

/** Keeps the User's own answer to the Question; a blank one removes it. Any User may, the Question itself stays as it is. */
export function saveMyAnswer(library: LocalLibrary, questionId: string, text: string | undefined, now = Date.now()): void {
  const answer = answerRecord(questionId, text, now)
  if (answer) library.put('answers', answer)
  else if (library.get('answers', questionId)) library.remove('answers', questionId)
}

export function saveResponse(library: LocalLibrary, questionId: string, text: string, now = Date.now()): QuestionResponse | undefined {
  const trimmed = text.trim()
  if (!trimmed) return undefined
  const response: QuestionResponse = { id: newId(), questionId, text: trimmed, at: now }
  library.put('responses', response)
  return response
}

/** "Lehrer, Ärztin,, arbeiten als " is ["Lehrer", "Ärztin", "arbeiten als"]. */
export const parseWords = (text: string): string[] =>
  text
    .split(/[,;\n]/)
    .map((w) => w.trim())
    .filter(Boolean)
