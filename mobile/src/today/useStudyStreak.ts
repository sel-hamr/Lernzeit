import { studyDays, studyStreak } from '@lernzeit/core/activity'
import type { PracticeRun, Sentence, Session } from '@lernzeit/core/types'
import { useMemo } from 'react'
import { useAllDecks, useCards } from '../cards/data'
import { useInLanguage, useLanguage } from '../data/learningLanguage'
import { readTopics, TOPIC_TABLES } from '../data/topics'
import { useDrillStats, useExerciseStats, useGrammarTopics } from '../grammar/data'
import { useQuestions, useResponses } from '../questions/data'
import { useSentenceStudies } from '../sentences/data'
import { useLiveQuery } from '../store/live'
import { useStories } from '../stories/data'

/** The days in a row up to `today` with any study in the current Learning language, by core's rule, as on the web. */
export function useStudyStreak(today: string): number {
  const { code } = useLanguage()
  const practiceRuns = useInLanguage(useLiveQuery(['practiceRuns'], (l) => l.list<PracticeRun>('practiceRuns'), []))
  const cards = useCards()
  const stories = useStories()
  const questions = useQuestions()
  const grammarTopics = useGrammarTopics()
  const exerciseStats = useExerciseStats()
  const decks = useAllDecks()
  const topics = useLiveQuery(TOPIC_TABLES, readTopics, [])
  const sentences = useLiveQuery(['sentences'], (l) => l.list<Sentence>('sentences'), [])
  const sentenceStudies = useSentenceStudies()
  const sessions = useLiveQuery(['sessions'], (l) => l.list<Session>('sessions'), [])
  const responses = useResponses()
  const drillStats = useDrillStats()
  return useMemo(() => {
    // The Train features that keep their own results are only on the web, so the phone has none.
    const records = { practiceRuns, cards, stories, questions, grammarTopics, exerciseStats, decks, topics, sentences, sentenceStudies, sessions, responses, drillStats, trainedAt: [] }
    return studyStreak(studyDays(records, code), today)
  }, [practiceRuns, cards, stories, questions, grammarTopics, exerciseStats, decks, topics, sentences, sentenceStudies, sessions, responses, drillStats, code, today])
}
