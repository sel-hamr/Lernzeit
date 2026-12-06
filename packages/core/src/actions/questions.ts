import {
  MAX_HINT_WORDS,
  MAX_QUESTION_CHARS,
  MAX_QUESTIONS_PER_CALL,
  MAX_QUESTIONS_PER_LIST,
  MAX_SET_NAME,
  type CreateQuestionsParams,
  type CreateQuestionsResult,
  type ListQuestionsParams,
  type ListQuestionsResult,
  type QuestionDetails,
} from '../protocol'
import { groupBySet, normalizeQuestion } from '../questions'
import { foldText } from '../text'
import { withAnswers } from '../personal'
import type { Question, QuestionAnswer, QuestionResponse, QuestionWithAnswer } from '../types'
import { parseLevel } from '../stories'
import { AI_TAG, byId, invalid, key, localDateTime, page, type ActionContext } from './shared'

export async function listQuestions({ set, search, tag, limit, offset }: ListQuestionsParams, ctx: ActionContext): Promise<ListQuestionsResult> {
  const range = page(limit, offset, MAX_QUESTIONS_PER_LIST)
  const [questions, answers, responses] = await Promise.all([
    ctx.store.list<Question>('questions'),
    ctx.store.list<QuestionAnswer>('answers'),
    ctx.store.list<QuestionResponse>('responses'),
  ])
  // With the User's own answer to each, which is their Progress.
  const groups = groupBySet(withAnswers(questions, answers).sort(byId))
  const sets = groups.map((g) => ({ name: g.set, questions: g.questions.length }))
  const inSet = set?.trim() ? groups.filter((g) => key(g.set) === key(set)) : groups
  if (set?.trim() && !inSet.length) throw invalid(`There is no question set "${set}". Sets: ${sets.map((s) => s.name).join(', ') || 'none'}.`)

  const query = foldText(search?.trim() ?? '')
  const wanted = key(tag ?? '')
  const matches = inSet
    .flatMap((g) => g.questions)
    .filter((q) => !wanted || q.tags.some((t) => key(t) === wanted))
    .filter((q) => !query || foldText([q.question, q.english, q.myAnswer, q.suggested].filter(Boolean).join('\n')).includes(query))

  const shown = matches.slice(range.offset, range.offset + range.limit)
  const shownIds = new Set(shown.map((q) => q.id))
  const practice = new Map<string, QuestionResponse[]>()
  for (const r of responses) {
    if (!shownIds.has(r.questionId)) continue
    const list = practice.get(r.questionId)
    if (list) list.push(r)
    else practice.set(r.questionId, [r])
  }
  const describe = (q: QuestionWithAnswer): QuestionDetails => {
    const typed = practice.get(q.id) ?? []
    const last = typed.reduce<QuestionResponse | undefined>((latest, r) => (!latest || r.at > latest.at ? r : latest), undefined)
    return {
      id: q.id,
      set: q.set,
      question: q.question,
      english: q.english,
      myAnswer: q.myAnswer,
      suggested: q.suggested,
      words: q.words?.length ? q.words : undefined,
      level: q.level,
      tags: q.tags,
      practised: typed.length,
      lastPractice: last && { text: last.text, at: localDateTime(ctx, last.at) },
    }
  }
  return { sets, total: matches.length, offset: range.offset, questions: shown.map(describe) }
}

export async function createQuestions({ set, questions }: CreateQuestionsParams, ctx: ActionContext): Promise<CreateQuestionsResult> {
  const name = set.trim().replace(/\s+/g, ' ')
  if (!name) throw invalid('A set needs a name.')
  if (name.length > MAX_SET_NAME) throw invalid(`Keep the set name under ${MAX_SET_NAME} characters.`)
  if (!questions.length) throw invalid('Send at least one question.')
  if (questions.length > MAX_QUESTIONS_PER_CALL) throw invalid(`Send at most ${MAX_QUESTIONS_PER_CALL} questions per call.`)
  questions.forEach((q, i) => {
    if (!q.question.trim()) throw invalid(`Question ${i + 1} needs text.`)
    if ([q.question, q.english, q.suggested].some((text) => (text?.length ?? 0) > MAX_QUESTION_CHARS)) {
      throw invalid(`Keep question ${i + 1} and its answers under ${MAX_QUESTION_CHARS} characters each.`)
    }
    if (q.level !== undefined && !parseLevel(q.level)) throw invalid(`Question ${i + 1}: level must be one of A1, A2, B1, B2, C1 or C2.`)
    if ((q.words?.length ?? 0) > MAX_HINT_WORDS) throw invalid(`Give question ${i + 1} at most ${MAX_HINT_WORDS} words.`)
  })

  // Sets are matched without case, so "arbeit" adds to "Arbeit".
  const existing = (await ctx.store.list<Question>('questions')).sort(byId).filter((q) => key(q.set) === key(name))
  const setName = existing[0]?.set ?? name
  const seen = new Set(existing.map((q) => key(q.question)))
  const skipped: string[] = []
  let added = 0
  for (const q of questions) {
    if (seen.has(key(q.question))) {
      skipped.push(q.question.trim())
      continue
    }
    seen.add(key(q.question))
    // As the question editor saves a new question. The user's own answer is theirs to write, so the AI never sets it.
    const question: Question = {
      ...normalizeQuestion({ set: setName, question: q.question, english: q.english, suggested: q.suggested, words: q.words, level: q.level, tags: [...(q.tags ?? []), AI_TAG] }),
      id: ctx.newId(),
      createdAt: ctx.now,
      updatedAt: ctx.now,
    }
    ctx.store.put('questions', question)
    added++
  }
  return { set: setName, added, skipped }
}
