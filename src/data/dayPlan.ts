import { useDeferredValue, useMemo } from 'react'
import { grammarStep, nextStory, questionsStep, reviewStep, storyCandidates, storyStep, type GrammarStep, type QuestionsStep, type ReviewStep, type StoryStep } from '@lernzeit/core/dayPlan'
import { dueExercises, nextTopic } from '@lernzeit/core/grammar'
import { practiceTotals } from '@lernzeit/core/practice'
import { MINUTE, startOfDayMs } from '@lernzeit/core/time'
import type { StoryWithReading } from '@lernzeit/core/types'
import { annotateStory, useVocabulary } from '@/features/stories/vocabulary'
import { useExerciseStats, useGrammarTopics, useNow, usePracticeRuns, useQuestions, useResponses, useStories, useStudyQueue, useToday } from './hooks'

export type DayPlanStep = ReviewStep | StoryStep<StoryWithReading> | GrammarStep | QuestionsStep

/** Today's study plan in the page's Learning language (core's dayPlan). Undefined until everything it reads has loaded. */
export function useDayPlan(): DayPlanStep[] | undefined {
  const today = useToday()
  const now = useNow(MINUTE)
  const queue = useStudyQueue()
  const runs = usePracticeRuns()
  const stories = useStories()
  // Matching stories to the decks takes a moment, so the page paints first.
  const vocabulary = useDeferredValue(useVocabulary())
  const topics = useGrammarTopics()
  const stats = useExerciseStats()
  const questions = useQuestions()
  const responses = useResponses()

  const story = useMemo(
    () => (stories && vocabulary.loaded ? nextStory(storyCandidates(stories, stories.length), (s) => annotateStory(s, vocabulary).coverage) : undefined),
    [stories, vocabulary],
  )

  return useMemo(() => {
    if (!queue.loaded || !runs || !stories || !vocabulary.loaded || !topics || !stats || !questions || !responses) return undefined
    const dayStart = startOfDayMs(now)
    const topicIds = new Set(topics.map((t) => t.id))
    const questionIds = new Set(questions.map((q) => q.id))
    const answered = new Set(responses.filter((r) => r.at >= dayStart && questionIds.has(r.questionId)).map((r) => r.questionId))
    return [
      reviewStep(queue, practiceTotals(runs), practiceTotals(runs.filter((r) => r.day === today)).reviewed),
      storyStep(stories, story, dayStart),
      grammarStep(
        dueExercises(topics, stats, now).length,
        nextTopic(topics, new Map(stats.map((s) => [s.id, s]))),
        stats.some((s) => s.lastAt >= dayStart && topicIds.has(s.topicId)),
      ),
      questionsStep(questions.length, answered.size),
    ]
  }, [queue, runs, stories, vocabulary, story, topics, stats, questions, responses, now, today])
}
