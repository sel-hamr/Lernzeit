import { inLanguage, languageOf, learningLanguage, type LanguageCode } from './languages'
import { contrastsOf } from './soundPairs'
import { addDays, dateKey, MINUTE } from './time'
import type { Deck, DrillStat, ExerciseStat, PracticeRun, QuestionResponse, SentenceStudy, Session, Topic } from './types'

/**
 * Active time on a page where people mostly read: time counts while the page
 * is visible and the person scrolled, tapped or typed within the last
 * `idleMs`. A reader who walks away stops counting after that window.
 */
export interface Activity {
  activeMs: number
  /** Last scroll, tap or key press. */
  lastInput: number
  /** Time is counted up to here. */
  countedTo: number
  visible: boolean
}

/** Long enough to read a paragraph without touching the screen. */
export const READING_IDLE_MS = 2 * MINUTE

export function startActivity(now: number): Activity {
  return { activeMs: 0, lastInput: now, countedTo: now, visible: true }
}

/** Counts the time since the last call that falls inside the active window. */
export function tickActivity(a: Activity, now: number, idleMs = READING_IDLE_MS): Activity {
  if (!a.visible) return { ...a, countedTo: now }
  const activeUntil = Math.min(now, a.lastInput + idleMs)
  return { ...a, activeMs: a.activeMs + Math.max(0, activeUntil - a.countedTo), countedTo: now }
}

export function noteInput(a: Activity, now: number, idleMs = READING_IDLE_MS): Activity {
  return { ...tickActivity(a, now, idleMs), lastInput: now }
}

export function hideActivity(a: Activity, now: number, idleMs = READING_IDLE_MS): Activity {
  return { ...tickActivity(a, now, idleMs), visible: false }
}

/** Coming back to the page counts as input. */
export function showActivity(a: Activity, now: number): Activity {
  return { ...a, visible: true, lastInput: now, countedTo: now }
}

/* ------------------------------------------------- Days of study ---- */

/** The User's records that say when they studied, and the material that says in which Learning language. */
export interface StudyRecords {
  /** Of the Learning language only. */
  practiceRuns: Pick<PracticeRun, 'day' | 'reviewed'>[]
  cards: { id: string }[]
  stories: { id: string; readCount: number; openedAt?: number }[]
  questions: { id: string }[]
  grammarTopics: { id: string }[]
  exerciseStats: Pick<ExerciseStat, 'lastAt'>[]
  /** Of every Learning language. */
  decks: Pick<Deck, 'topicId' | 'language'>[]
  topics: Pick<Topic, 'id' | 'name'>[]
  sentences: { id: string; language?: LanguageCode }[]
  sentenceStudies: Pick<SentenceStudy, 'id' | 'seenAt'>[]
  sessions: Pick<Session, 'date' | 'source' | 'topicId' | 'runId'>[]
  responses: Pick<QuestionResponse, 'questionId' | 'at'>[]
  drillStats: Pick<DrillStat, 'cardId' | 'drill' | 'lastAt'>[]
  /** When the Train features that keep no record of their own last went, in the Learning language. */
  trainedAt: number[]
}

/** The topics whose time is time in a Learning language: those its Decks count toward, and one with its name. */
function languageTopicIds(decks: StudyRecords['decks'], topics: StudyRecords['topics'], code: LanguageCode): Set<string> {
  const { name } = learningLanguage(code)
  const ids = [...decks.filter((d) => languageOf(d) === code).map((d) => d.topicId), ...topics.filter((t) => t.name.trim().toLowerCase() === name.toLowerCase()).map((t) => t.id)]
  return new Set(ids.filter((id) => id !== undefined))
}

/** The topic to study a Learning language under: the first one of `topics` that is the language's. */
export function languageTopicId(decks: StudyRecords['decks'], topics: StudyRecords['topics'], code: LanguageCode): string | undefined {
  const ids = languageTopicIds(decks, topics, code)
  return topics.find((t) => ids.has(t.id))?.id
}

/** "reading:story-1:x7" -> "story-1": what the time of a page was spent on. */
function studiedId(runId = ''): string {
  return runId.slice(runId.indexOf(':') + 1, runId.lastIndexOf(':'))
}

/**
 * The days with any study in a Learning language, as YYYY-MM-DD. Time away from the timer is saved
 * under one topic for every language, so there its story, grammar topic, Question or contrast tells the
 * language. Genders and Sentences name none: their time counts when all they hold is in this language.
 */
export function studyDays(records: StudyRecords, code: LanguageCode): Set<string> {
  const { cards, stories, questions, grammarTopics, sentences } = records
  const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id))
  const [cardIds, questionIds, sentenceIds] = [ids(cards), ids(questions), ids(inLanguage(sentences, code))]
  const material = ids([...stories, ...grammarTopics, ...questions, ...contrastsOf(code)])
  const topicIds = languageTopicIds(records.decks, records.topics, code)
  const genderStats = records.drillStats.filter((s) => s.drill === 'gender')
  const onlyGenders = genderStats.length > 0 && genderStats.every((s) => cardIds.has(s.cardId))
  const onlySentences = sentences.length > 0 && sentenceIds.size === sentences.length

  const isOurs = (s: StudyRecords['sessions'][number]) => {
    if (s.source === 'timer') return topicIds.has(s.topicId)
    if (s.source === 'sentences') return onlySentences
    const id = studiedId(s.runId)
    return material.has(id) || (id === 'genders' && onlyGenders)
  }
  const times = [
    ...stories.filter((s) => s.readCount > 0).map((s) => s.openedAt ?? 0),
    ...records.exerciseStats.map((s) => s.lastAt),
    ...records.responses.filter((r) => questionIds.has(r.questionId)).map((r) => r.at),
    ...records.drillStats.filter((s) => cardIds.has(s.cardId)).map((s) => s.lastAt),
    ...records.sentenceStudies.filter((s) => sentenceIds.has(s.id)).map((s) => s.seenAt),
    ...records.trainedAt,
  ]
  return new Set([
    ...records.practiceRuns.filter((r) => r.reviewed > 0).map((r) => r.day),
    ...records.sessions.filter(isOurs).map((s) => s.date),
    ...times.filter((at) => at > 0).map((at) => dateKey(at)),
  ])
}

/** Days of study in a row up to today. A today without study yet does not break it. */
export function studyStreak(days: ReadonlySet<string>, today: string): number {
  let day = days.has(today) ? today : addDays(today, -1)
  let streak = 0
  for (; days.has(day); day = addDays(day, -1)) streak++
  return streak
}

/** What was studied since `dayStart` in the Learning language. */
export interface StudiedToday {
  cards: number
  stories: number
  exercises: number
  questions: number
}

export function studiedToday(records: Pick<StudyRecords, 'practiceRuns' | 'stories' | 'exerciseStats' | 'questions' | 'responses'>, dayStart: number): StudiedToday {
  const today = dateKey(dayStart)
  const questionIds = new Set(records.questions.map((q) => q.id))
  return {
    cards: records.practiceRuns.filter((r) => r.day === today).reduce((sum, r) => sum + r.reviewed, 0),
    stories: records.stories.filter((s) => s.readCount > 0 && (s.openedAt ?? 0) >= dayStart).length,
    exercises: records.exerciseStats.filter((s) => s.lastAt >= dayStart).length,
    questions: new Set(records.responses.filter((r) => r.at >= dayStart && questionIds.has(r.questionId)).map((r) => r.questionId)).size,
  }
}

/** The Train features offered once the day's plan is done, in menu order (plugin ids). */
export const EXTRA_PRACTICE = ['genders', 'recall', 'sounds', 'speak'] as const
export type ExtraPractice = (typeof EXTRA_PRACTICE)[number]

/**
 * One more thing to train after the plan: of those that are ready (turned on, with something to train),
 * the one trained longest ago, never first. One trained today is not offered again.
 */
export function extraPractice(ready: Record<ExtraPractice, boolean>, lastAt: Partial<Record<ExtraPractice, number>>, dayStart: number): ExtraPractice | undefined {
  return EXTRA_PRACTICE.filter((id) => ready[id] && (lastAt[id] ?? 0) < dayStart).sort((a, b) => (lastAt[a] ?? 0) - (lastAt[b] ?? 0))[0]
}
