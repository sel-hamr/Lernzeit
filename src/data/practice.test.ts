import 'fake-indexeddb/auto'
import { afterEach, expect, it, vi } from 'vitest'
import { LernzeitDB } from '@/db/db'
import type { ReviewLog } from '@lernzeit/core/types'
import { recentPracticeDays } from './practice'

const database = new LernzeitDB('recent-practice-days')
afterEach(() => database.delete())

it('reads only the newest days, and skips a day whose cards are all gone', async () => {
  const log = (day: string, cardId: string): ReviewLog => ({ id: day + cardId, reviewId: `${cardId}:enToDe`, cardId, deckId: 'd', direction: 'enToDe', rating: 3, prevState: 0, reviewedAt: 1, durationMs: 1, day })
  await database.reviewLogs.bulkPut([
    ...Array.from({ length: 20 }, (_, i) => log(`2026-09-${i + 10}`, 'a')),
    log('2026-10-02', 'gone'),
    log('2026-10-03', 'a'),
    log('2026-10-03', 'b'),
    log('2026-10-03', 'gone'),
  ])
  const all = vi.spyOn(database.reviewLogs, 'toArray')
  const read = vi.spyOn(database.reviewLogs, 'where')
  expect(await recentPracticeDays(2, (id) => id !== 'gone', database)).toEqual([
    { day: '2026-10-03', cardIds: ['a', 'b'] },
    { day: '2026-09-29', cardIds: ['a'] },
  ])
  expect(all).not.toHaveBeenCalled()
  expect(read).toHaveBeenCalledTimes(3)
})
