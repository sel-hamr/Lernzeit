import { grammarStep, nextStory, questionsStep, storyCandidates, storyStep } from '@lernzeit/core/dayPlan'
import { dueExercises, nextTopic } from '@lernzeit/core/grammar'
import { MINUTE } from '@lernzeit/core/time'
import { dayKeyAt } from '@lernzeit/core/today'
import type { CardReview } from '@lernzeit/core/types'
import { useDeferredValue, useMemo } from 'react'
import { useCards } from '../cards/data'
import { useLanguage } from '../data/learningLanguage'
import { useHiddenFeatures } from '../features'
import { useExerciseStats, useGrammarTopics } from '../grammar/data'
import { useReviewStep } from '../practice/due'
import { useQuestions, useResponses } from '../questions/data'
import { useStories } from '../stories/data'
import { annotateStory, buildVocabulary } from '../stories/model'
import { useLocalLibrary } from '../store/live'
import { useFirstSync } from '../sync/status'
import { useNow } from '../timer/hooks'
import { zoneOf } from '../timer/timerStore'
import { dayStartIn, FEATURE_OF, type DayPlanStep } from './planSteps'

/**
 * The story to read next, or undefined while it is being picked. Matching stories to the cards takes a
 * moment, so the screen paints first. Today stays open under a review, so a rating does not pick again.
 */
function useNextStory() {
  const library = useLocalLibrary()
  const stories = useStories()
  const cards = useCards()
  const { code } = useLanguage()
  const source = useMemo(() => ({ stories, cards, code }), [stories, cards, code])
  const settled = useDeferredValue<typeof source | undefined>(source, undefined)
  const pick = useMemo(() => {
    if (!settled) return undefined
    const candidates = storyCandidates(settled.stories)
    if (candidates.length < 2) return { code: settled.code, story: candidates[0] }
    const vocabulary = buildVocabulary(settled.cards, library.list<CardReview>('reviews'), settled.code)
    return { code: settled.code, story: nextStory(candidates, (s) => annotateStory(s, vocabulary).coverage) }
  }, [settled, library])
  // Right after a switch the pick is still the other language's.
  return pick?.code === code ? pick : undefined
}

/** Today's study plan in the current Learning language (core's dayPlan), without the features you turned off. Undefined until it is known. */
export function useDayPlan(): DayPlanStep[] | undefined {
  const library = useLocalLibrary()
  const firstSync = useFirstSync()
  const hidden = useHiddenFeatures()
  const now = useNow(true, MINUTE)
  const review = useReviewStep()
  const stories = useStories()
  const next = useNextStory()
  const topics = useGrammarTopics()
  const stats = useExerciseStats()
  const questions = useQuestions()
  const responses = useResponses()
  const zone = zoneOf(library)

  return useMemo(() => {
    if (firstSync || !next) return undefined
    const dayStart = dayStartIn(dayKeyAt(now, zone), now, zone)
    const questionIds = new Set(questions.map((q) => q.id))
    const answered = new Set(responses.filter((r) => r.at >= dayStart && questionIds.has(r.questionId)).map((r) => r.questionId))
    const steps: DayPlanStep[] = [
      review,
      storyStep(stories, next.story, dayStart),
      grammarStep(
        dueExercises(topics, stats, now).length,
        nextTopic(topics, new Map(stats.map((s) => [s.id, s]))),
        stats.some((s) => s.lastAt >= dayStart),
      ),
      questionsStep(questions.length, answered.size),
    ]
    return steps.filter((step) => !hidden.includes(FEATURE_OF[step.id]))
  }, [firstSync, next, now, zone, review, stories, topics, stats, questions, responses, hidden])
}
