import { db, newId, type LernzeitDB } from '@/db/db'
import type { Question, QuestionResponse, QuestionWithAnswer } from '@lernzeit/core/types'
import { answerRecord, withAnswers } from '@lernzeit/core/personal'
import { normalizeQuestion, type QuestionInput } from '@lernzeit/core/questions'

export { DEFAULT_SET, type QuestionInput } from '@lernzeit/core/questions'

/** A question from the German pack, as it is installed. */
export type StarterQuestion = Pick<Question, 'id' | 'set' | 'question' | 'english' | 'suggested' | 'words' | 'level' | 'tags'>

/** "Lehrer, Ärztin,, arbeiten als " -> ["Lehrer", "Ärztin", "arbeiten als"] */
export function parseWords(text: string): string[] {
  return text.split(/[,;\n]/).map((w) => w.trim()).filter(Boolean)
}

export async function saveQuestion(input: QuestionInput, existingId?: string, database: LernzeitDB = db): Promise<Question> {
  const data = normalizeQuestion(input)
  if (!data.question) throw new Error('A question needs some text')
  return database.transaction('rw', database.questions, async () => {
    const now = Date.now()
    const previous = existingId ? await database.questions.get(existingId) : undefined
    const question: Question = { ...previous, ...data, id: previous?.id ?? newId(), createdAt: previous?.createdAt ?? now, updatedAt: now }
    await database.questions.put(question)
    return question
  })
}

/** Every question with the signed-in User's own answer. */
export async function readQuestions(database: LernzeitDB = db): Promise<QuestionWithAnswer[]> {
  const [questions, answers] = await Promise.all([database.questions.toArray(), database.answers.toArray()])
  return withAnswers(questions, answers)
}

/** Saves the User's own answer to a question, their Progress. A blank answer removes it. */
export async function saveMyAnswer(questionId: string, text: string | undefined, database: LernzeitDB = db): Promise<void> {
  const answer = answerRecord(questionId, text, Date.now())
  if (answer) await database.answers.put(answer)
  else await database.answers.delete(questionId)
}

/** Deletes a question with its old responses and the answer to it. */
export async function deleteQuestion(id: string, database: LernzeitDB = db) {
  await database.transaction('rw', [database.questions, database.answers, database.responses], async () => {
    await database.questions.delete(id)
    await database.answers.delete(id)
    await database.responses.where('questionId').equals(id).delete()
  })
}

/** Saves an answer typed in practice. Blank answers are not saved. */
export async function saveResponse(questionId: string, text: string, database: LernzeitDB = db): Promise<QuestionResponse | undefined> {
  const trimmed = text.trim()
  if (!trimmed) return undefined
  const response: QuestionResponse = { id: newId(), questionId, text: trimmed, at: Date.now() }
  await database.responses.add(response)
  return response
}

/** Adds the starter questions that are missing. Returns how many were added. */
export async function installStarterQuestions(starter: StarterQuestion[], database: LernzeitDB = db): Promise<number> {
  return database.transaction('rw', database.questions, async () => {
    const present = new Set((await database.questions.bulkGet(starter.map((q) => q.id))).filter((q) => !!q).map((q) => q.id))
    const now = Date.now()
    // The list shows questions oldest first, so later entries get later times to keep the file's order.
    const fresh: Question[] = starter.filter((q) => !present.has(q.id)).map((q, i) => ({ ...q, createdAt: now + i, updatedAt: now + i }))
    await database.questions.bulkAdd(fresh)
    return fresh.length
  })
}
