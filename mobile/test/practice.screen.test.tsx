import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import type { Card, CardReview, ReviewLog } from '@lernzeit/core/types'
import { createAccountService } from '../src/account'
import { createDeck, quickAddCard } from '../src/cards/data'
import type { Services } from '../src/services'
import { createLocalLibrary } from '../src/store/library'
import { setSyncStatus } from '../src/sync/status'
import { routes } from './routes'
import { nodeSqliteAdapter } from './store/nodeSqlite'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

function setupPhone() {
  const library = createLocalLibrary(nodeSqliteAdapter())
  library.setMeta('account', { email: 'a@b.c' })
  library.put('kv', { key: 'timeZone', value: 'Europe/Berlin' })
  const tokens = { get: async () => 'tok', set: async () => {}, clear: async () => {} }
  const api = { login: jest.fn(), logout: jest.fn(async () => {}), authStatus: jest.fn(async () => ({ signedIn: false })) }
  mockServices = { library, account: createAccountService({ library, api, tokens }), engine: undefined }
  return library
}

beforeEach(() => setSyncStatus({ state: 'idle' }))

describe('the Cards filter', () => {
  it('filters from the sheet and shows one chip that removes it', async () => {
    const library = setupPhone()
    const deck = createDeck(library, { name: 'A1', language: 'de' })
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

describe('review', () => {
  it('starts from Today and from Cards, says when each card is next due, and leaves nothing due', async () => {
    const library = setupPhone()
    const deck = createDeck(library, { name: 'A1', language: 'de' })
    quickAddCard(library, { english: 'dog', german: 'der Hund', deckId: deck.id })
    await renderRouter(routes, { initialUrl: '/' })
    expect(await screen.findByText('1 question · 1 new word · about 1 min')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Start review' }))
    await fireEvent.press(await screen.findByRole('button', { name: 'Show answer' }))
    // A word never seen before has its own three answers.
    expect(screen.getByRole('button', { name: 'New to me, 1 min' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Too easy, \d+ days?$/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^(Again|Hard|Good|Easy)/ })).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'New to me, 1 min' }))
    // It comes back in the round, no longer new, with the usual three.
    expect(await screen.findByText('1 done · 1 left', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.queryByText('New word')).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Show answer' }))
    await fireEvent.press(await screen.findByRole('button', { name: /^Easy, \d+ days?$/ }))
    expect(await screen.findByText('Perfect round', {}, { timeout: 3000 })).toBeTruthy()
    // The word missed is listed, whatever it was rated later, and the way on is back to Today.
    expect(screen.getByText('Look at these again')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Play German audio: der Hund' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy()
    expect(library.list<{ kind: string }>('practiceRuns')[0]!.kind).toBe('due')
  })

  it('is beside Extra practice on Cards while cards are due', async () => {
    const library = setupPhone()
    const deck = createDeck(library, { name: 'A1', language: 'de' })
    quickAddCard(library, { english: 'dog', german: 'der Hund', deckId: deck.id })
    await renderRouter(routes, { initialUrl: '/flashcards' })
    expect(await screen.findByRole('button', { name: 'Review today’s words: all decks, 1 question' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Extra practice: all decks' })).toBeTruthy()
  })
})

describe('Extra practice', () => {
  async function openSheet(words: number) {
    const library = setupPhone()
    const deck = createDeck(library, { name: 'A1', language: 'de' })
    for (let i = 0; i < words; i++) quickAddCard(library, { english: `w${i}`, german: `der w${i}`, deckId: deck.id })
    await renderRouter(routes, { initialUrl: `/flashcards?deck=${deck.id}` })
    await fireEvent.press(await screen.findByRole('button', { name: 'Extra practice: A1' }))
  }

  it('asks 20 questions unless you pick 50 or all', async () => {
    await openSheet(60)
    expect(await screen.findByRole('button', { name: 'Start 20 questions' })).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'All 60' }))
    expect(screen.getByRole('button', { name: 'Start 60 questions' })).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: '50' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Start 50 questions' }))
    expect(await screen.findByText('0 done · 50 left')).toBeTruthy()
  })

  it('starts the round of 20 it says', async () => {
    await openSheet(21)
    expect(screen.queryByRole('button', { name: '50' })).toBeNull()
    await fireEvent.press(await screen.findByRole('button', { name: 'Start 20 questions' }))
    expect(await screen.findByText('0 done · 20 left')).toBeTruthy()
  })

  it('offers no lengths when there are 20 questions or fewer', async () => {
    await openSheet(3)
    expect(await screen.findByRole('button', { name: 'Start 3 questions' })).toBeTruthy()
    expect(screen.queryByText('How many questions?')).toBeNull()
  })
})

describe('a card that keeps slipping', () => {
  it('shows its example with the answer and says so, whatever kind of card it is', async () => {
    const library = setupPhone()
    const deck = createDeck(library, { name: 'A1', language: 'de' })
    const { id } = quickAddCard(library, { english: 'I am tired.', german: 'Ich bin müde.', deckId: deck.id })
    library.put('cards', { ...library.get<Card>('cards', id)!, type: 'sentence', exampleDe: 'Heute bin ich sehr müde.' })
    const review = library.list<CardReview>('reviews', { cardId: id }).find((r) => r.direction === 'enToDe')!
    library.put('reviews', { ...review, fsrs: { ...review.fsrs, lapses: 8 } })
    await renderRouter(routes, { initialUrl: `/practice?card=${id}` })
    await fireEvent.press(await screen.findByRole('button', { name: 'Show answer' }))
    expect(await screen.findByText('Keeps slipping')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Play the example' })).toBeTruthy()
  })
})

describe('practice', () => {
  it('shows the answer, rates it and ends on the summary', async () => {
    const library = setupPhone()
    const deck = createDeck(library, { name: 'A1', language: 'de' })
    quickAddCard(library, { english: 'dog', german: 'der Hund', deckId: deck.id })
    const card = library.list<{ id: string }>('cards')[0]!
    await renderRouter(routes, { initialUrl: `/practice?card=${card.id}` })
    expect(await screen.findByText('0 done · 1 left')).toBeTruthy()
    expect(screen.getByLabelText('Again: 0')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Easy/ })).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Show answer' }))
    await fireEvent.press(await screen.findByRole('button', { name: /^I knew it, / }))
    expect(await screen.findByText('1 done · 1 left', {}, { timeout: 3000 })).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Show answer' }))
    await fireEvent.press(await screen.findByRole('button', { name: /^Easy, / }))
    expect(await screen.findByText('Perfect round', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText(/^2 reviews in .+ · 100% correct$/)).toBeTruthy()
    expect(library.list<ReviewLog>('reviewLogs')).toHaveLength(2)
  })

  it('says under each rating when the card comes back, and it comes back then', async () => {
    const library = setupPhone()
    const deck = createDeck(library, { name: 'A1', language: 'de' })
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
        expect(screen.getByRole('button', { name: 'New to me, in 3 cards' })).toBeTruthy()
        expect(screen.getByRole('button', { name: 'I knew it, in 6 cards' })).toBeTruthy()
      }
      await fireEvent.press(screen.getByRole('button', { name: i === 0 ? /^New to me, / : i < 3 ? /^I knew it, / : /^Good, / }))
    }
    // Rated Again first, it was promised "in 3 cards": the third card after it.
    expect(seen[3]).toBe(seen[0])
    expect(new Set(seen.slice(0, 3)).size).toBe(3)
  })
})
