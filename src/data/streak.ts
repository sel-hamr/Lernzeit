import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { languageTopicId, studiedToday, studyDays, studyStreak, type StudiedToday } from '@lernzeit/core/activity'
import type { SoundResult } from '@lernzeit/core/soundPairs'
import type { SpeakResult } from '@lernzeit/core/speakRounds'
import type { RecallScore } from '@lernzeit/core/storyRecall'
import { parseDateKey } from '@lernzeit/core/time'
import { db } from '@/db/db'
import {
  useAllDecks,
  useAllSessions,
  useCards,
  useDrillStats,
  useExerciseStats,
  useGrammarTopics,
  useLanguage,
  usePracticeRuns,
  useQuestions,
  useResponses,
  useSentenceStudies,
  useStories,
  useToday,
  useTopics,
} from './hooks'
import { useLocalResults } from './localProgress'

/** The active topic that time in the page's Learning language goes to, if there is one. */
export function useLanguageTopicId(): string | undefined {
  const { code } = useLanguage()
  const decks = useAllDecks()
  const topics = useTopics()
  return useMemo(() => languageTopicId(decks ?? [], topics, code), [decks, topics, code])
}

/** When each Train feature without records of its own last went in the page's Learning language, on this device. Undefined while loading. */
export function useLastTrained(): Record<'recall' | 'sounds' | 'speak', number> | undefined {
  const { code } = useLanguage()
  const recall = useLocalResults<RecallScore>('recall', code)
  const sounds = useLocalResults<SoundResult>('sounds', code)
  const speak = useLocalResults<SpeakResult>('speak', code)
  return useMemo(() => {
    if (!recall || !sounds || !speak) return undefined
    const last = (times: number[]) => times.reduce((a, b) => Math.max(a, b), 0)
    return {
      recall: last(Object.values(recall).map((r) => r.at)),
      sounds: last(Object.values(sounds).map((r) => r.lastAt)),
      speak: last(Object.values(speak).map((r) => r.at)),
    }
  }, [recall, sounds, speak])
}

/** The days in a row with any study in the page's Learning language, and what was studied today. Undefined while loading. */
export function useStudyActivity(): { streak: number; studied: StudiedToday } | undefined {
  const { code } = useLanguage()
  const today = useToday()
  const practiceRuns = usePracticeRuns()
  const cards = useCards()
  const stories = useStories()
  const questions = useQuestions()
  const grammarTopics = useGrammarTopics()
  const exerciseStats = useExerciseStats()
  const decks = useAllDecks()
  const topics = useTopics(true)
  const sentences = useLiveQuery(() => db.sentences.toArray(), [])
  const sentenceStudies = useSentenceStudies()
  const sessions = useAllSessions()
  const responses = useResponses()
  const drillStats = useDrillStats()
  const trained = useLastTrained()
  return useMemo(() => {
    if (!practiceRuns || !cards || !stories || !questions || !grammarTopics || !exerciseStats || !decks || !sentences || !sentenceStudies || !sessions || !responses || !drillStats || !trained) return undefined
    const records = { practiceRuns, cards, stories, questions, grammarTopics, exerciseStats, decks, topics, sentences, sentenceStudies, sessions, responses, drillStats, trainedAt: Object.values(trained) }
    return { streak: studyStreak(studyDays(records, code), today), studied: studiedToday(records, parseDateKey(today).getTime()) }
  }, [practiceRuns, cards, stories, questions, grammarTopics, exerciseStats, decks, topics, sentences, sentenceStudies, sessions, responses, drillStats, trained, code, today])
}
