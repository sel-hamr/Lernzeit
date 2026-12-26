/*
 * The day plan on Today: Review, a story, grammar and Questions in the current Learning language, one
 * main button on the first step that waits. When a step waits or is done is core's (dayPlan.test.ts).
 */
import type { LanguageCode } from '@lernzeit/core/languages'
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library'
import { createAccountService } from '../src/account'
import { createDeck, quickAddCard } from '../src/cards/data'
import { setLearningLanguage } from '../src/data/learningLanguage'
import { saveExerciseAnswer } from '../src/grammar/data'
import { saveResponse } from '../src/questions/data'
import type { Services } from '../src/services'
import { createLocalLibrary, type LocalLibrary } from '../src/store/library'
import { markStoryOpened, markStoryRead } from '../src/stories/data'
import { setSyncStatus } from '../src/sync/status'
import { dayStartIn } from '../src/today/planSteps'
import { routes } from './routes'
import { nodeSqliteAdapter } from './store/nodeSqlite'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

const ACTIONS = ['Start review', 'Read the story', 'Practise grammar', 'Read the rule', 'Answer questions']

function phone(code: LanguageCode = 'de'): LocalLibrary {
  const library = createLocalLibrary(nodeSqliteAdapter())
  library.setMeta('account', { email: 'a@b.c', role: 'normal' })
  library.put('kv', { key: 'timeZone', value: 'Europe/Berlin' })
  setLearningLanguage(library, code)
  const tokens = { get: async () => 'tok', set: async () => {}, clear: async () => {} }
  const api = { login: jest.fn(), logout: jest.fn(async () => {}), authStatus: jest.fn(async () => ({ signedIn: true, role: 'normal' as const })) }
  mockServices = { library, account: createAccountService({ library, api, tokens }), engine: undefined }
  return library
}

const addWord = (library: LocalLibrary) => quickAddCard(library, { english: 'dog', german: 'der Hund', deckId: createDeck(library, { name: 'Tiere', language: 'de' }).id })
const addStory = (library: LocalLibrary, id: string, title: string, text: string) => library.put('stories', { id, title, text, level: 'A1', tags: [], createdAt: 1, updatedAt: 1 })
const addTopic = (library: LocalLibrary) =>
  library.put('grammarTopics', { id: 'dativ', title: 'Der Dativ', group: 'Cases', rule: 'A rule.', examples: [], exercises: [{ id: 'e1', text: 'Ich helfe {{dem|den}} Mann.' }], createdAt: 1, updatedAt: 1 })
const addQuestions = (library: LocalLibrary) => ['q1', 'q2'].forEach((id) => library.put('questions', { id, set: 'Ich', question: `Frage ${id}?`, tags: [], createdAt: 1, updatedAt: 1 }))

function readAStory(library: LocalLibrary, id: string) {
  markStoryOpened(library, id)
  markStoryRead(library, id)
}

async function openToday() {
  await renderRouter(routes, { initialUrl: '/' })
  return screen.findByTestId('day-plan')
}
const plan = () => within(screen.getByTestId('day-plan'))
/** The main buttons shown: a step's row is a button too, but its label also has the detail. */
const mainButtons = () => ACTIONS.filter((name) => plan().queryByRole('button', { name }))

beforeEach(() => setSyncStatus({ state: 'idle' }))

describe('the day plan', () => {
  it('has the four steps, and moves its one main button on as they are done', async () => {
    const library = phone()
    addStory(library, 's1', 'Im Park', 'Das ist ein Park.')
    addTopic(library)
    addQuestions(library)
    addWord(library)
    await openToday()
    expect(plan().getByText('Your German today')).toBeTruthy()
    expect(plan().getByText('0 of 4 steps')).toBeTruthy()
    expect(plan().getByRole('button', { name: 'Read a story, Im Park' })).toBeTruthy()
    expect(plan().getByRole('button', { name: 'Practise grammar, Der Dativ' })).toBeTruthy()
    expect(plan().getByRole('button', { name: 'Answer questions, 0 of 2 questions' })).toBeTruthy()
    expect(mainButtons()).toEqual(['Start review'])

    // Out of order: what comes first still has the button.
    await act(() => readAStory(library, 's1'))
    expect(await plan().findByRole('button', { name: 'Read a story, Read today, done' })).toBeTruthy()
    expect(mainButtons()).toEqual(['Start review'])

    await act(() => {
      for (const { id } of library.list<{ id: string }>('reviews')) library.remove('reviews', id)
    })
    await waitFor(() => expect(mainButtons()).toEqual(['Read the rule']))
    await act(() => saveExerciseAnswer(library, 'dativ', 'e1', true))
    await waitFor(() => expect(mainButtons()).toEqual(['Answer questions']))
    await act(() => {
      saveResponse(library, 'q1', 'Ja.')
      saveResponse(library, 'q1', 'Nein.')
    })
    expect(await plan().findByText('1 of 2 questions')).toBeTruthy()
    await act(() => saveResponse(library, 'q2', 'Ja.'))
    expect(await plan().findByText('German is done for today')).toBeTruthy()
    expect(mainButtons()).toEqual([])
  })

  it('picks the story with the most words from your cards, and opens it', async () => {
    const library = phone()
    addWord(library)
    addStory(library, 's1', 'Im Park', 'Das ist ein Park.')
    addStory(library, 's2', 'Mein Hund', 'Hund Hund Hund.')
    await openToday()
    await fireEvent.press(plan().getByRole('button', { name: 'Read a story, Mein Hund' }))
    await waitFor(() => expect(screen).toHavePathname('/story/s2'))
  })

  it('opens the due exercises, the next rule and the questions', async () => {
    const library = phone()
    addTopic(library)
    addQuestions(library)
    await openToday()
    await fireEvent.press(plan().getByRole('button', { name: 'Read the rule' }))
    await waitFor(() => expect(screen).toHavePathname('/grammar/dativ'))
    await act(() => saveExerciseAnswer(library, 'dativ', 'e1', false, Date.now() - 86_400_000 * 3))
    const row = await screen.findByTestId('plan-grammar', { includeHiddenElements: true })
    expect(row.props.accessibilityLabel).toBe('Practise grammar, 1 exercise due')
    await fireEvent.press(row)
    await waitFor(() => expect(screen).toHavePathname('/grammar/practice'))
    expect(screen).toHavePathnameWithParams('/grammar/practice?review=1')
    await fireEvent.press(screen.getByTestId('plan-questions', { includeHiddenElements: true }))
    await waitFor(() => expect(screen).toHavePathname('/questions/practice'))
  })

  it('follows the Learning language, and rests where there is nothing to study', async () => {
    const library = phone()
    addWord(library)
    addStory(library, 's1', 'Im Park', 'Das ist ein Park.')
    await openToday()
    await fireEvent.press(screen.getByRole('tab', { name: 'French' }))
    expect(await screen.findByText('Your French today')).toBeTruthy()
    expect(plan().getByRole('button', { name: 'Review your words, No cards yet' })).toBeTruthy()
    expect(plan().getByRole('button', { name: 'Read a story, No new story to read' })).toBeTruthy()
    expect(mainButtons()).toEqual([])
    expect(plan().queryByText(/steps$/)).toBeNull()
  })

  it('leaves out the steps of features that are off', async () => {
    const library = phone()
    addWord(library)
    addStory(library, 's1', 'Im Park', 'Das ist ein Park.')
    library.put('kv', { key: 'settings', value: { hiddenFeatures: ['flashcards', 'questions'] } })
    await openToday()
    expect(screen.queryByTestId('plan-review')).toBeNull()
    expect(screen.queryByTestId('plan-questions')).toBeNull()
    expect(mainButtons()).toEqual(['Read the story'])
  })

  it('waits for the first sync instead of saying there is nothing', async () => {
    const library = phone()
    addWord(library)
    // The app opens on Today only once a language is known, so the sync starts after that here.
    await openToday()
    await act(() => setSyncStatus({ state: 'syncing' }))
    expect(await screen.findByTestId('day-plan-loading')).toBeTruthy()
    await act(() => setSyncStatus({ state: 'idle' }))
    expect(await screen.findByTestId('day-plan')).toBeTruthy()
  })
})

describe('dayStartIn', () => {
  it("is midnight in the User's zone, also on a day the clocks change", () => {
    const now = Date.UTC(2026, 9, 25, 20)
    expect(dayStartIn('2026-10-25', now, 'Europe/Berlin')).toBe(Date.UTC(2026, 9, 24, 22))
    expect(dayStartIn('2026-10-25', now, 'America/New_York')).toBe(Date.UTC(2026, 9, 25, 4))
  })
})
