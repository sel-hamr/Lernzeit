import { useMemo } from 'react'
import { useNavigate } from 'react-router'
import { useCards, useLanguage, usePracticeDays } from '@/data/hooks'
import type { Card } from '@lernzeit/core/types'
import { pickedState } from '@lernzeit/core/picked'
import { livingCards } from '@lernzeit/core/practiceDays'

/** A practice day with its words that still exist. */
export interface DayWords {
  day: string
  words: Card[]
}

/** Every practice day with its cards, newest first; undefined while loading. Days whose cards were all deleted are left out. */
export function useDayWords(): DayWords[] | undefined {
  const days = usePracticeDays()
  const cards = useCards()
  return useMemo(() => {
    if (!days || !cards) return undefined
    const byId = new Map(cards.map((c) => [c.id, c]))
    return days
      .map((d) => ({ day: d.day, words: livingCards(d, (id) => byId.has(id)).map((id) => byId.get(id)!) }))
      .filter((d) => d.words.length)
  }, [days, cards])
}

/** Starts a practice round with these cards, in the page's Learning language. */
export function usePractise(): (cards: Card[]) => void {
  const navigate = useNavigate()
  const { code } = useLanguage()
  return (cards) => navigate('/flashcards/review', { state: { ...pickedState(cards.map((c) => c.id)), language: code } })
}
