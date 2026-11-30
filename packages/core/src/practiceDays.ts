import type { ReviewLog } from './types'
import { addDays, formatDayMonthShort, formatLongDate, weekdayOf, WEEKDAY_SHORT } from './time'

/** One day of flashcard practice: every word it asked, from its review logs. */
export interface PracticeDay {
  /** Local date, YYYY-MM-DD. */
  day: string
  /** Each card once, in the order it was first practised that day. */
  cardIds: string[]
}

/** Practice grouped by day, newest day first. A card practised in two directions counts once. */
export function practiceDays(logs: ReviewLog[]): PracticeDay[] {
  const byDay = new Map<string, ReviewLog[]>()
  for (const log of logs) {
    const list = byDay.get(log.day)
    if (list) list.push(log)
    else byDay.set(log.day, [log])
  }
  const days: PracticeDay[] = []
  for (const [day, dayLogs] of byDay) {
    dayLogs.sort((a, b) => a.reviewedAt - b.reviewedAt)
    days.push({ day, cardIds: [...new Set(dayLogs.map((l) => l.cardId))] })
  }
  return days.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
}

/** The day's cards that still exist, so a day keeps working after cards are deleted. */
export function livingCards(day: Pick<PracticeDay, 'cardIds'>, exists: (cardId: string) => boolean): string[] {
  return day.cardIds.filter(exists)
}

/** "Today", "Yesterday", or "Sat, 28 Nov". */
export function formatPracticeDay(day: string, today: string): string {
  if (day === today) return 'Today'
  if (day === addDays(today, -1)) return 'Yesterday'
  return `${WEEKDAY_SHORT[weekdayOf(day)]}, ${formatDayMonthShort(day)}`
}

/** "Today · Monday, 30 November", or "Saturday, 28 November" for an older day. */
export function formatPracticeDayLong(day: string, today: string): string {
  const short = formatPracticeDay(day, today)
  return short === 'Today' || short === 'Yesterday' ? `${short} · ${formatLongDate(day)}` : formatLongDate(day)
}

/** "12 words", "1 word". */
export function wordCount(n: number): string {
  return `${n.toLocaleString('en')} ${n === 1 ? 'word' : 'words'}`
}

/** "2026-11" for grouping days by month. */
export const monthOf = (day: string): string => day.slice(0, 7)

/** Whether a card matches a filter typed by the user: its word, article or meaning, ignoring case. */
export function matchesWord(card: { german: string; english: string; gender?: string }, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const german = card.german.replace(/\{\{|\}\}/g, '').toLowerCase()
  return german.includes(q) || `${card.gender ?? ''} ${german}`.includes(q) || card.english.toLowerCase().includes(q)
}
