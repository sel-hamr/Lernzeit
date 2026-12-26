import { reviewStep, type ReviewStep } from '@lernzeit/core/dayPlan'
import { practiceTotals } from '@lernzeit/core/practice'
import { MINUTE } from '@lernzeit/core/time'
import { dayKeyAt } from '@lernzeit/core/today'
import type { PracticeRun, ReviewLog } from '@lernzeit/core/types'
import { useMemo } from 'react'
import { useCards, useDecks, useReviews } from '../cards/data'
import { useInLanguage } from '../data/learningLanguage'
import { useLiveQuery, useLocalLibrary } from '../store/live'
import { useNow } from '../timer/hooks'
import { zoneOf } from '../timer/timerStore'
import { dueReview } from './round'

/** What a Review holds now: the cards due and the day's new words, of one deck or of the Learning language. */
export function useReviewStep(deckId?: string): ReviewStep & { total: number } {
  const library = useLocalLibrary()
  const cards = useCards()
  const decks = useDecks()
  const reviews = useReviews()
  const now = useNow(true, MINUTE)
  const today = dayKeyAt(now, zoneOf(library))
  const logs = useLiveQuery(['reviewLogs'], (l) => l.list<ReviewLog>('reviewLogs', { day: today }), [today])
  const runs = useInLanguage(useLiveQuery(['practiceRuns'], (l) => l.list<PracticeRun>('practiceRuns'), []))
  return useMemo(() => {
    const { counts } = dueReview({ deckIds: deckId ? [deckId] : [], directions: [] }, { cards, decks, reviews, logs, today, now })
    return { ...reviewStep(counts, practiceTotals(runs), practiceTotals(runs.filter((r) => r.day === today)).reviewed), total: counts.total }
  }, [deckId, cards, decks, reviews, logs, runs, today, now])
}
