// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { db } from '@/db/db'
import { newReview } from '@lernzeit/core/srs'
import type { Card, Deck } from '@lernzeit/core/types'
import { renderPage, type Screen } from '@/test/screen'
import { useStudyQueue } from './hooks'

let screen: Screen | undefined

afterEach(async () => {
  screen?.unmount()
  vi.restoreAllMocks()
  await Promise.all(db.tables.map((table) => table.clear()))
})

it('is loaded only once the ratings of today are read, or a round could hold more new words than the day allows', async () => {
  const deck: Deck = { id: 'd', name: 'Words', newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 }
  const card: Card = { id: 'c', deckId: 'd', type: 'word', german: 'Hund', english: 'dog', tags: [], createdAt: 1, updatedAt: 1 }
  await db.open()
  await db.decks.put(deck)
  await db.cards.put(card)
  await db.reviews.put(newReview(card, 'enToDe', 1))
  let logsRead = () => {}
  const reading = new Promise<never[]>((resolve) => (logsRead = () => resolve([])))
  vi.spyOn(db.reviewLogs, 'where').mockReturnValue({ aboveOrEqual: () => ({ toArray: () => reading }) } as never)
  const Queue = () => {
    const { loaded, total } = useStudyQueue()
    return createElement('p', null, loaded ? `${total} waiting` : 'loading')
  }
  screen = await renderPage(createElement(Queue), { viewer: 'admin' })
  await act(async () => new Promise((resolve) => setTimeout(resolve, 200)))
  expect(screen.container.textContent).toContain('loading')
  await act(async () => logsRead())
  await screen.findText('1 waiting')
})
