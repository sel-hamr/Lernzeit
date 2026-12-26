import type { Question, QuestionResponse, QuestionWithAnswer } from './types'
import { checkAnswer, type DiffPart } from './answer'
import { PLAN_QUESTIONS } from './dayPlan'
import type { LanguageCode } from './languages'
import { parseLevel } from './stories'
import { count } from './text'

/** Sets in the order their first question was added, each with its questions oldest first. */
export function groupBySet<Q extends Pick<Question, 'set' | 'createdAt'>>(questions: Q[]): { set: string; questions: Q[] }[] {
  const groups = new Map<string, Q[]>()
  for (const q of [...questions].sort((a, b) => a.createdAt - b.createdAt)) {
    const group = groups.get(q.set)
    if (group) group.push(q)
    else groups.set(q.set, [q])
  }
  return [...groups].map(([set, items]) => ({ set, questions: items }))
}

/** When each question was last answered. */
export function lastAnswered(responses: Pick<QuestionResponse, 'questionId' | 'at'>[]): Map<string, number> {
  const last = new Map<string, number>()
  for (const r of responses) last.set(r.questionId, Math.max(last.get(r.questionId) ?? 0, r.at))
  return last
}

/**
 * The order to practise in: questions never answered first, in list order,
 * then the ones answered longest ago. With no grades, this is what brings
 * every question back in turn.
 */
export function practiceOrder<Q extends Pick<Question, 'id' | 'set' | 'createdAt'>>(questions: Q[], answeredAt: Map<string, number>): Q[] {
  const listed = groupBySet(questions).flatMap((g) => g.questions)
  const position = new Map(listed.map((q, i) => [q.id, i]))
  return listed.sort((a, b) => (answeredAt.get(a.id) ?? 0) - (answeredAt.get(b.id) ?? 0) || position.get(a.id)! - position.get(b.id)!)
}

export type Comparison =
  | { kind: 'same' }
  /** Small slips, shown letter by letter. */
  | { kind: 'close'; notes: string[]; diff: DiffPart[] }
  /** Another sentence altogether, which is fine for a personal question. */
  | { kind: 'different' }

/** Share of the longer text that lines up letter for letter. */
function similarity(diff: DiffPart[]): number {
  let same = 0
  let typed = 0
  let target = 0
  for (const part of diff) {
    const n = [...part.text].length
    if (part.kind === 'ok') same += n
    if (part.kind !== 'missing') typed += n
    if (part.kind !== 'extra') target += n
  }
  return same / Math.max(typed, target, 1)
}

/** How close enough counts as a slip rather than a different answer. */
const CLOSE_ENOUGH = 0.75

/** Compares what was typed with the user's own answer. */
export function compareWithAnswer(typed: string, answer: string, language: LanguageCode): Comparison {
  const check = checkAnswer(typed, answer, { language })
  if (check.verdict === 'exact') return { kind: 'same' }
  if (check.verdict === 'close' || similarity(check.diff) >= CLOSE_ENOUGH) return { kind: 'close', notes: check.notes, diff: check.diff }
  return { kind: 'different' }
}

/** A word of an answer, and whether it is missing from the other one. */
export interface MarkedWord {
  text: string
  differs: boolean
}

/**
 * The words of what was typed and of the answer beside it, each marked when the other has no word
 * for it in the same place. Punctuation and a capital at the start of a sentence do not count, and
 * "I am" is "I'm". A marked word is not always wrong: another name differs too.
 */
export function markDifferences(typed: string, answer: string, language: LanguageCode): { typed: MarkedWord[]; answer: MarkedWord[] } {
  const split = (text: string): MarkedWord[] => text.trim().split(/\s+/).filter(Boolean).map((word) => ({ text: word, differs: /[\p{L}\p{N}]/u.test(word) }))
  const marked = { typed: split(typed), answer: split(answer) }
  const a = marked.typed.filter((w) => w.differs)
  const b = marked.answer.filter((w) => w.differs)

  const same = (i: number, iLength: number, j: number, jLength: number) => {
    if (i + iLength > a.length || j + jLength > b.length) return false
    const [left, right] = [a.slice(i, i + iLength), b.slice(j, j + jLength)].map((words) => words.map((w) => w.text).join(' '))
    const starts = i === 0 || j === 0
    return checkAnswer(starts ? left.toLowerCase() : left, starts ? right.toLowerCase() : right, { language, exercise: true }).verdict === 'exact'
  }

  // The most words that line up from (i, j) on, and the step that gets there.
  const STEPS = [[1, 1], [1, 2], [2, 1]] as const
  const best = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  const step = Array.from({ length: a.length + 1 }, () => new Array<readonly [number, number] | undefined>(b.length + 1).fill(undefined))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1])
      for (const [x, y] of STEPS) {
        if (same(i, x, j, y) && 1 + best[i + x][j + y] > best[i][j]) {
          best[i][j] = 1 + best[i + x][j + y]
          step[i][j] = [x, y]
        }
      }
    }
  }
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    const match = step[i][j]
    if (match) {
      for (const word of [...a.slice(i, i + match[0]), ...b.slice(j, j + match[1])]) word.differs = false
      i += match[0]
      j += match[1]
    } else if (best[i + 1][j] >= best[i][j + 1]) i++
    else j++
  }
  return marked
}

/* ------------------------------------------------------ A round of questions ---- */

/** The questions of the next round, as many as the Day plan asks for, without the ones in `done` (earlier rounds of this visit). */
export function questionRound<Q extends Pick<Question, 'id' | 'set' | 'createdAt'>>(questions: Q[], answeredAt: Map<string, number>, done: ReadonlySet<string> = new Set()): Q[] {
  return practiceOrder(questions.filter((q) => !done.has(q.id)), answeredAt).slice(0, PLAN_QUESTIONS)
}

/** How a question of a round went. The User judges their own answer (`right`, `almost`, `wrong`), because a personal answer has no single right one. */
export type QuestionOutcome = 'right' | 'almost' | 'wrong' | 'shown' | 'skipped'

export const OUTCOME_LABEL: Record<QuestionOutcome, string> = { right: 'right', almost: 'almost right', wrong: 'not right yet', shown: 'answer shown', skipped: 'skipped' }

export interface QuestionResult {
  id: string
  outcome: QuestionOutcome
}

export interface QuestionRoundSummary {
  /** Questions the User wrote an answer to. */
  answered: number
  /** At least half were answered: a round to be pleased with. */
  mostAnswered: boolean
  title: string
  /** "3 right · 1 almost right · 1 skipped" */
  detail: string
  /** The questions worth another try: every one that was not right. */
  again: QuestionResult[]
}

/** What a finished round says. Only written answers count as answered; a shown or skipped question does not. */
export function questionRoundSummary(results: QuestionResult[]): QuestionRoundSummary {
  const answered = results.filter((r) => r.outcome !== 'shown' && r.outcome !== 'skipped').length
  const title = !answered ? 'No answers this time' : answered === results.length ? `${count(answered, 'question')} answered` : `${answered} of ${results.length} questions answered`
  const detail = (Object.keys(OUTCOME_LABEL) as QuestionOutcome[])
    .map((outcome) => ({ outcome, n: results.filter((r) => r.outcome === outcome).length }))
    .filter(({ n }) => n > 0)
    .map(({ outcome, n }) => `${n} ${OUTCOME_LABEL[outcome]}`)
    .join(' · ')
  return { answered, mostAnswered: answered > 0 && answered * 2 >= results.length, title, detail, again: results.filter((r) => r.outcome !== 'right') }
}

/** The same order every time for the same seed, so hint chips do not jump about. */
function seededShuffle<T>(items: T[], seed: string): T[] {
  let h = 2166136261
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  const random = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * Words to offer as hints: the question's useful words, then the words of
 * your own answer (or the suggested one) in a shuffled order, each once.
 */
export function hintWords(question: Pick<QuestionWithAnswer, 'id' | 'words' | 'myAnswer' | 'suggested'>): string[] {
  const answer = (question.myAnswer ?? question.suggested ?? '')
    .split(/\s+/)
    .map((w) => w.replace(/^[.,!?;:"„“”«»()¿¡،؟؛]+|[.,!?;:"„“”«»()¿¡،؟؛]+$/g, ''))
    .filter(Boolean)
  const seen = new Set<string>()
  return [...(question.words ?? []), ...seededShuffle(answer, question.id)].filter((w) => !seen.has(w.toLowerCase()) && seen.add(w.toLowerCase()))
}

/* ---------------------------------------------------- Saving questions ---- */

/** Questions added without a set go here. */
export const DEFAULT_SET = 'My questions'

/** A Question's Library fields. The User's own answer is their Progress, saved apart (see personal.ts). */
export type QuestionInput = Pick<Question, 'set' | 'question' | 'english' | 'suggested' | 'words' | 'level' | 'tags'>

/** Trimmed, without blanks or repeats (ignoring case). */
export function uniqueTexts(items: string[]): string[] {
  const seen = new Set<string>()
  return items
    .map((item) => item.trim().replace(/\s+/g, ' '))
    .filter((item) => item && !seen.has(item.toLowerCase()) && seen.add(item.toLowerCase()))
}

/** A question's fields as they are saved, by the question editor and the AI's create_questions alike. */
export function normalizeQuestion(input: QuestionInput): QuestionInput {
  const clean = (s?: string) => s?.trim() || undefined
  const words = uniqueTexts(input.words ?? [])
  return {
    set: input.set.trim().replace(/\s+/g, ' ') || DEFAULT_SET,
    question: input.question.trim(),
    english: clean(input.english),
    suggested: clean(input.suggested),
    words: words.length ? words : undefined,
    level: parseLevel(input.level),
    tags: uniqueTexts(input.tags),
  }
}
