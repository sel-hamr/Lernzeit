import { fireEvent, renderRouter, screen } from 'expo-router/testing-library'
import type { Card, ReviewLog } from '@lernzeit/core/types'
import { dayKeyAt } from '@lernzeit/core/today'
import { addDays } from '@lernzeit/core/time'
import { createAccountService } from '../src/account'
import { createDeck, quickAddCard } from '../src/cards/data'
import type { Services } from '../src/services'
import { createLocalLibrary } from '../src/store/library'
import { setSyncStatus } from '../src/sync/status'
import { routes } from './routes'
import { nodeSqliteAdapter } from './store/nodeSqlite'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

function useServices() {
  const library = createLocalLibrary(nodeSqliteAdapter())
  library.setMeta('account', { email: 'a@b.c' })
  library.put('kv', { key: 'starterOffer', value: 'done' })
  library.put('kv', { key: 'timeZone', value: 'Europe/Berlin' })
  const tokens = { get: async () => 'tok', set: async () => {}, clear: async () => {} }
  const api = { login: jest.fn(), logout: jest.fn(async () => {}), authStatus: jest.fn(async () => ({ signedIn: false })) }
  mockServices = { library, account: createAccountService({ library, api, tokens }), engine: undefined }
  return library
}

beforeEach(() => setSyncStatus({ state: 'idle' }))

describe('practice days', () => {
  it('lists each day, opens its words and practises them all again', async () => {
    const library = useServices()
    const deck = createDeck(library, { name: 'A1' })
    for (const [german, english] of [['der Hund', 'dog'], ['die Katze', 'cat'], ['das Haus', 'house']]) quickAddCard(library, { english, german, deckId: deck.id })
    const cards = library.list<Card>('cards')
    const byEnglish = (e: string) => cards.find((c) => c.english === e)!
    const today = dayKeyAt(Date.now(), 'Europe/Berlin')
    const yesterday = addDays(today, -1)
    let n = 0
    const log = (card: Card, day: string): ReviewLog => ({ id: `l${n++}`, reviewId: `${card.id}:enToDe`, cardId: card.id, deckId: deck.id, direction: 'enToDe', rating: 3, prevState: 2, reviewedAt: n, durationMs: 1000, day })
    library.put('reviewLogs', log(byEnglish('dog'), yesterday))
    library.put('reviewLogs', log(byEnglish('cat'), yesterday))
    library.put('reviewLogs', log(byEnglish('house'), today))

    await renderRouter(routes, { initialUrl: '/practice-days' })
    expect(await screen.findByRole('button', { name: 'Today: 1 word' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Practise today · 1' })).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Yesterday: 2 words' }))
    expect(await screen.findByText('dog')).toBeTruthy()
    expect(screen.getByText('cat')).toBeTruthy()
    expect(screen.queryByText('house')).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Practise all 2' }))
    // The day's two words, English to German (a new deck's only direction for cards without a picture).
    expect(await screen.findByText('0 done · 2 left', {}, { timeout: 5000 })).toBeTruthy()
  }, 30_000)
})
