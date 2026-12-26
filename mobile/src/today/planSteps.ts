/*
 * The day plan's words on the phone: what each of core's steps says and where it leads. The order,
 * and when a step waits or is done, are core's (dayPlan.ts), the same as on the web.
 */
import type { GrammarStep, PlanStepId, QuestionsStep, ReviewStep, StoryStep } from '@lernzeit/core/dayPlan'
import type { LanguageCode } from '@lernzeit/core/languages'
import { count } from '@lernzeit/core/text'
import { parseLocalDateTimeIn, startOfDayMs } from '@lernzeit/core/time'
import type { StoryWithReading } from '@lernzeit/core/types'
import type { Href } from 'expo-router'

export type DayPlanStep = ReviewStep | StoryStep<StoryWithReading> | GrammarStep | QuestionsStep

/** The feature each step belongs to: a feature you turned off takes its step with it. */
export const FEATURE_OF: Record<PlanStepId, string> = { review: 'flashcards', story: 'stories', grammar: 'grammar', questions: 'questions' }

export interface StepText {
  title: string
  detail: string
  /** What the main button says when this step is the next one. */
  action: string
  /** Where the row and the button go. */
  href: Href
}

export function describeStep(step: DayPlanStep, language: LanguageCode): StepText {
  const waits = step.status === 'todo'
  switch (step.id) {
    case 'review': {
      const parts = [count(step.questions, 'question'), step.newWords > 0 && count(step.newWords, 'new word'), `about ${step.minutes} min`]
      return {
        title: 'Review your words',
        detail: waits ? parts.filter(Boolean).join(' · ') : step.status === 'done' ? 'Nothing else is due today' : 'No cards yet',
        action: 'Start review',
        href: waits ? { pathname: '/practice', params: { language } } : '/flashcards',
      }
    }
    case 'story':
      return {
        title: 'Read a story',
        detail: step.status === 'done' ? 'Read today' : (step.story?.title ?? 'No new story to read'),
        action: 'Read the story',
        href: waits && step.story ? `/story/${step.story.id}` : '/stories',
      }
    case 'grammar': {
      const title = 'Practise grammar'
      if (!waits) return { title, detail: step.status === 'done' ? 'Practised today' : 'Nothing due', action: 'Open grammar', href: '/more/grammar' }
      if (step.due > 0 || !step.topic) return { title, detail: `${count(step.due, 'exercise')} due`, action: 'Practise grammar', href: { pathname: '/grammar/practice', params: { review: '1' } } }
      return { title, detail: step.topic.title, action: 'Read the rule', href: `/grammar/${step.topic.id}` }
    }
    case 'questions':
      return {
        title: 'Answer questions',
        detail: step.status === 'none' ? 'No questions yet' : step.status === 'done' ? `${count(step.answered, 'question')} answered` : `${step.answered} of ${count(step.goal, 'question')}`,
        action: 'Answer questions',
        href: waits ? '/questions/practice' : '/more/questions',
      }
  }
}

/** When the day `today` began in `timeZone`; in the phone's own zone when that one is unknown. */
export function dayStartIn(today: string, now: number, timeZone: string): number {
  try {
    return parseLocalDateTimeIn(`${today}T00:00`, timeZone)
  } catch {
    return startOfDayMs(now)
  }
}
