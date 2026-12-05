import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import type { ReviewLog } from '@lernzeit/core/types'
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

describe('the Cards filter', () => {
  it('filters from the sheet and shows one chip that removes it', async () => {
    const library = useServices()
    const deck = createDeck(library, { name: 'A1' })
    quickAddCard(library, { english: 'dog', german: 'der Hund', deckId: deck.id })
    library.put('cards', { id: 'c2', deckId: deck.id, type: 'word', german: 'Katze', gender: 'die', english: 'cat', tags: [], createdAt: 2 })
    await renderRouter(routes, { initialUrl: '/flashcards' })
    expect(await screen.findByText('cat')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Remove the filter/ })).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Filter and sort' }))
    await fireEvent.press(await screen.findByRole('button', { name: 'Incomplete' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByText('cat')).toBeNull())
    expect(screen.getByRole('button', { name: /^Filter and sort: Incomplete/ })).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Remove the filter Incomplete' }))
    expect(await screen.findByText('cat')).toBeTruthy()
  })
})

describe('practice', () => {
  it('shows the answer, rates it and ends on the summary', async () => {
    const library = useServices()
    const deck = createDeck(library, { name: 'A1' })
    quickAddCard(library, { english: 'dog', german: 'der Hund', deckId: deck.id })
    const card = library.list<{ id: string }>('cards')[0]!
    await renderRouter(routes, { initialUrl: `/practice?card=${card.id}` })
    expect(await screen.findByText('0 done · 1 left')).toBeTruthy()
    expect(screen.getByLabelText('Again: 0')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Easy/ })).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Show answer' }))
    await fireEvent.press(await screen.findByRole('button', { name: /^Easy, / }))
    expect(await screen.findByText('Perfect round', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText(/^1 review in .+ · 100% correct$/)).toBeTruthy()
    expect(library.list<ReviewLog>('reviewLogs')).toHaveLength(1)
  })

  it('says under each rating when the card comes back, and it comes back then', async () => {
    const library = useServices()
    const deck = createDeck(library, { name: 'A1' })
    const words = ['w0', 'w1', 'w2', 'w3', 'w4', 'w5']
    for (const w of words) quickAddCard(library, { english: w, german: `der ${w}`, deckId: deck.id })
    await renderRouter(routes, { initialUrl: `/practice?decks=${deck.id}&dirs=enToDe&cards=all` })
    // The card on top: the next one is drawn under it already, hidden from the screen reader.
    const shown = () => words.filter((w) => screen.queryByText(w, { includeHiddenElements: false }))
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      expect(await screen.findByText(new RegExp(`^${i} done · `))).toBeTruthy()
      expect(shown()).toHaveLength(1)
      seen.push(shown()[0]!)
      await fireEvent.press(screen.getByRole('button', { name: 'Show answer' }))
      if (i === 0) {
        expect(screen.getByRole('button', { name: 'Again, in 3 cards' })).toBeTruthy()
        expect(screen.getByRole('button', { name: 'Hard, in 6 cards' })).toBeTruthy()
        expect(screen.getByRole('button', { name: 'Easy, done' })).toBeTruthy()
      }
      await fireEvent.press(screen.getByRole('button', { name: i === 0 ? /^Again, / : /^Good, / }))
    }
    // Rated Again first, it was promised "in 3 cards": the third card after it.
    expect(seen[3]).toBe(seen[0])
    expect(new Set(seen.slice(0, 3)).size).toBe(3)
  })
})
