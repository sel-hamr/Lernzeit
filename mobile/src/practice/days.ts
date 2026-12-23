/*
 * Practice days, as the web has them: every word practised on a day, grouped by day from the
 * review logs (core's practiceDays), so a day can be practised again.
 */
import { livingCards, practiceDays } from '@lernzeit/core/practiceDays'
import type { Card, ReviewLog } from '@lernzeit/core/types'
import { useCards } from '../cards/data'
import { useLiveQuery } from '../store/live'

export interface DayWords {
  day: string
  words: Card[]
}

/** The days with the cards that still exist, newest first; a day whose cards were all deleted is left out. */
export function dayWords(logs: ReviewLog[], cards: Card[]): DayWords[] {
  const byId = new Map(cards.map((c) => [c.id, c]))
  return practiceDays(logs)
    .map((d) => ({ day: d.day, words: livingCards(d, (id) => byId.has(id)).map((id) => byId.get(id)!) }))
    .filter((d) => d.words.length)
}

/** Every practice day of this screen's Learning language. */
export function usePracticeDays(): DayWords[] {
  const cards = useCards()
  return useLiveQuery(['reviewLogs'], (l) => dayWords(l.list<ReviewLog>('reviewLogs'), cards), [cards])
}

/** One day's words in this screen's Learning language, empty when it has none. */
export function useDayWords(day: string): Card[] {
  const cards = useCards()
  return useLiveQuery(['reviewLogs'], (l) => dayWords(l.list<ReviewLog>('reviewLogs', { day }), cards)[0]?.words ?? [], [day, cards])
}
