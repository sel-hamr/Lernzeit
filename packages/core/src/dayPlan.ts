/*
 * The day's study plan on Today: one short step per way of learning, in the order that works best.
 * Recall what is about to be forgotten first, then meet the words in a text, then a rule, then use them.
 * Plain functions of what the app already keeps; a step holds no text, so each app words its own.
 */
import type { GrammarTopic, StoryLevel } from './types'
import { STORY_LEVELS } from './stories'

/** What a card takes when the User has no practice of their own to measure. */
export const SECONDS_PER_CARD = 8

/** How often a new card is asked on its first day: it comes back until it sticks. */
export const NEW_CARD_ASKS = 3

/** Questions one round of speaking is planned as. */
export const PLAN_QUESTIONS = 5

export type PlanStepId = 'review' | 'story' | 'grammar' | 'questions'

/** `done`: studied today and nothing waits. `none`: nothing to do and nothing done, so the step rests. */
export type PlanStatus = 'todo' | 'done' | 'none'

export interface PlanStep<Id extends PlanStepId = PlanStepId> {
  id: Id
  status: PlanStatus
}

const statusOf = (waits: boolean, didToday: boolean): PlanStatus => (waits ? 'todo' : didToday ? 'done' : 'none')

export interface ReviewStep extends PlanStep<'review'> {
  /** Questions today, as Flashcards and the round count them: `due` and `newWords` together. */
  questions: number
  /** Questions about words met before: what comes back today, and their next Direction. */
  due: number
  /** New words today brings in, each one question. */
  newWords: number
  minutes: number
}

/** Minutes for asking `cards` cards at the pace of `practised`, once that is enough cards to tell. At least one. */
export function reviewMinutes(cards: number, practised: { ms: number; reviewed: number }): number {
  const seconds = practised.reviewed >= 20 ? practised.ms / practised.reviewed / 1000 : SECONDS_PER_CARD
  return Math.max(1, Math.round((cards * seconds) / 60))
}

export function reviewStep(queue: { total: number; newCount: number; newWords: number }, practised: { ms: number; reviewed: number }, reviewedToday: number): ReviewStep {
  return {
    id: 'review',
    status: statusOf(queue.total > 0, reviewedToday > 0),
    questions: queue.total,
    due: queue.total - queue.newWords,
    newWords: queue.newWords,
    minutes: reviewMinutes(queue.total - queue.newCount + queue.newCount * NEW_CARD_ASKS, practised),
  }
}

/** The stories worth weighing for `nextStory`: the unread ones of the easiest level, at most `limit`. */
export function storyCandidates<S extends { level?: StoryLevel; readCount: number }>(stories: readonly S[], limit = 12): S[] {
  const rank = (s: S) => (s.level ? STORY_LEVELS.indexOf(s.level) : STORY_LEVELS.length)
  const unread = stories.filter((s) => s.readCount === 0)
  const easiest = Math.min(...unread.map(rank))
  return unread.filter((s) => rank(s) === easiest).slice(0, limit)
}

/** The candidate with the most words the User is learning or knows, then the most words in their decks. */
export function nextStory<S>(candidates: readonly S[], coverageOf: (story: S) => { words: number; known: number; learning: number; unknown: number }): S | undefined {
  let best: { story: S; familiar: number; inDecks: number } | undefined
  for (const story of candidates) {
    const c = coverageOf(story)
    const words = c.words || 1
    const familiar = (c.known + c.learning) / words
    const inDecks = (words - c.unknown) / words
    if (!best || familiar > best.familiar || (familiar === best.familiar && inDecks > best.inDecks)) best = { story, familiar, inDecks }
  }
  return best?.story
}

export interface StoryStep<S> extends PlanStep<'story'> {
  story?: S
}

/** One story a day: done once a story that was read is opened today. */
export function storyStep<S extends { readCount: number; openedAt?: number }>(stories: readonly S[], next: S | undefined, dayStart: number): StoryStep<S> {
  const read = stories.some((s) => s.readCount > 0 && (s.openedAt ?? 0) >= dayStart)
  return { id: 'story', status: statusOf(!read && !!next, read), story: next }
}

export interface GrammarStep extends PlanStep<'grammar'> {
  /** Exercises due for review. */
  due: number
  /** The next topic on the path, for a day with nothing due. */
  topic?: GrammarTopic
}

/** Exercises due come first. With none due, the next topic waits until the User has practised today. */
export function grammarStep(due: number, topic: GrammarTopic | undefined, practisedToday: boolean): GrammarStep {
  return { id: 'grammar', status: statusOf(due > 0 || (!!topic && !practisedToday), practisedToday), due, topic }
}

export interface QuestionsStep extends PlanStep<'questions'> {
  answered: number
  goal: number
}

/** A few questions a day, never more than there are. */
export function questionsStep(total: number, answeredToday: number): QuestionsStep {
  const goal = Math.min(PLAN_QUESTIONS, total)
  return { id: 'questions', status: statusOf(answeredToday < goal, answeredToday > 0), answered: answeredToday, goal }
}
