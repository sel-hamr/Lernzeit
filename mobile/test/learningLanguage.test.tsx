/*
 * The screens that follow the User's current Learning language (docs/languages.md): their tabs switch
 * it, they show only its material and name it, and new items get it. A switch on another device while
 * something is open is in learningLanguage.sync.test.tsx.
 */
import type { LanguageCode } from '@lernzeit/core/languages'
import type { Card, Deck, GrammarTopic, PracticeRun, Question, Sentence, Story } from '@lernzeit/core/types'
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library'
import { createAccountService } from '../src/account'
import { createDeck, quickAddCard } from '../src/cards/data'
import { getLearningLanguage, setLearningLanguage } from '../src/data/learningLanguage'
import type { Services } from '../src/services'
import { createLocalLibrary, type LocalLibrary } from '../src/store/library'
import { setSyncStatus } from '../src/sync/status'
import { routes } from './routes'
import { nodeSqliteAdapter } from './store/nodeSqlite'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

/** A signed-in phone of an Admin, in `code`. */
function phone(code?: LanguageCode): LocalLibrary {
  const library = createLocalLibrary(nodeSqliteAdapter())
  library.setMeta('account', { email: 'a@b.c', role: 'admin' })
  library.put('kv', { key: 'timeZone', value: 'Europe/Berlin' })
  if (code) setLearningLanguage(library, code)
  const tokens = { get: async () => 'tok', set: async () => {}, clear: async () => {} }
  const api = { login: jest.fn(), logout: jest.fn(async () => {}), authStatus: jest.fn(async () => ({ signedIn: true, role: 'admin' as const })) }
  mockServices = { library, account: createAccountService({ library, api, tokens }), engine: undefined }
  return library
}

/** A deck with a card in German (stored without a language, as before there were several) and one in French. English has nothing. */
function withDecks(library: LocalLibrary) {
  const tiere = createDeck(library, { name: 'Tiere', language: 'de' })
  library.put('decks', { ...tiere, language: undefined })
  const animaux = createDeck(library, { name: 'Animaux', language: 'fr' })
  const hund = quickAddCard(library, { german: 'der Hund', english: 'dog', deckId: tiere.id })
  const chien = quickAddCard(library, { german: 'chien', english: 'hound', deckId: animaux.id })
  return { tiere, animaux, hund, chien }
}

const open = (url: string) => renderRouter(routes, { initialUrl: url })
const press = async (name: string | RegExp) => fireEvent.press(await screen.findByRole('button', { name }))
const button = (name: string | RegExp) => screen.queryByRole('button', { name })
const switchTo = async (name: string) => fireEvent.press(await screen.findByRole('tab', { name }))
/** The Learning language tabs, the shown one marked. */
const tabs = () => screen.queryAllByRole('tab', { name: /^(German|French|English)$/ }).map((t) => (t.props.accessibilityState?.selected ? `[${t.props.accessibilityLabel}]` : t.props.accessibilityLabel))

beforeEach(() => setSyncStatus({ state: 'idle' }))

describe('Cards', () => {
  it('has the tabs and shows only the decks and cards of the current language', async () => {
    const library = phone()
    withDecks(library)
    await open('/flashcards')
    expect(await screen.findByRole('button', { name: 'der Hund, dog' })).toBeTruthy()
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    expect(button('chien, hound')).toBeNull()

    await switchTo('French')
    expect(await screen.findByRole('button', { name: 'chien, hound' })).toBeTruthy()
    expect(tabs()).toEqual(['German', '[French]', 'English'])
    expect(button('der Hund, dog')).toBeNull()
    expect(getLearningLanguage(library)).toBe('fr')
    await press('Deck: All decks, 1 card')
    expect(await screen.findByText('Animaux')).toBeTruthy()
    expect(screen.queryByText('Tiere')).toBeNull()

    await press('Close')
    await switchTo('English')
    expect(await screen.findByText('No English decks yet')).toBeTruthy()
  })

  it('closes the open deck and clears the search and the filter on a switch', async () => {
    const { tiere } = withDecks(phone())
    await open(`/flashcards?deck=${tiere.id}`)
    expect(await screen.findByRole('button', { name: 'Extra practice: Tiere' })).toBeTruthy()
    await fireEvent.changeText(screen.getByLabelText('Search cards'), 'Hund')
    await press('Filter and sort')
    await press('Incomplete')
    await press('German A-Z')
    await press('Done')
    await switchTo('French')
    expect(await screen.findByRole('button', { name: 'chien, hound' })).toBeTruthy()
    expect(button('Extra practice: all decks')).toBeTruthy()
    expect(button('Filter and sort')).toBeTruthy()
    // Back in German, the deck does not open again by itself.
    await switchTo('German')
    expect(await screen.findByRole('button', { name: 'der Hund, dog' })).toBeTruthy()
    expect(button('Extra practice: all decks')).toBeTruthy()
    expect(screen.getByLabelText('Search cards').props.value).toBe('')
  })

  it('makes a deck in the current language and adds cards to it, with labels that name the languages', async () => {
    const library = phone('en')
    withDecks(library)
    await open('/flashcards')
    await press('New deck')
    expect(await screen.findByText(/from Arabic/)).toBeTruthy()
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Animals')
    await press('Create deck')
    await waitFor(() => expect(library.list<Deck>('decks').find((d) => d.name === 'Animals')).toMatchObject({ language: 'en', order: 2 }))

    await press('Add a card')
    await fireEvent.changeText(await screen.findByLabelText('Arabic'), 'كلب')
    // The tab behind the sheet is called English too.
    await fireEvent.changeText(screen.getAllByLabelText('English').at(-1)!, 'dog')
    await press('Add')
    await press('Done')
    expect(await screen.findByRole('button', { name: 'dog, \u2068كلب\u2069' })).toBeTruthy()

    await press('Filter and sort')
    expect(await screen.findByRole('button', { name: 'English A-Z' })).toBeTruthy()
    expect(button('Arabic A-Z')).toBeTruthy()
    await press('Done')
    await press('Extra practice: Animals')
    expect(await screen.findByRole('button', { name: 'Arabic to English' })).toBeTruthy()
  })
})

describe('a card', () => {
  it('stays in its own language, with labels that name it, whatever the current one', async () => {
    const library = phone('en')
    const { chien, tiere } = withDecks(library)
    library.put('cards', { ...chien, exampleDe: 'Mon chien joue.', exampleEn: 'My dog plays.' })
    await open(`/card/${chien.id}`)
    expect(await screen.findByText('Animaux')).toBeTruthy()
    expect(screen.getByText('Example, English')).toBeTruthy()
    expect(tabs()).toEqual([])

    await press('Edit')
    expect(await screen.findByLabelText('French')).toBeTruthy()
    expect(screen.getByLabelText('Example (French)')).toBeTruthy()
    // Only decks of its language: a card never leaves it.
    await press('Deck: Animaux')
    expect(await screen.findAllByRole('button', { name: /^Animaux/ })).not.toHaveLength(0)
    expect(button(tiere.name)).toBeNull()
  })

  it('new, is asked for in the current language', async () => {
    const library = phone('en')
    createDeck(library, { name: 'Animals', language: 'en' })
    await open('/card/edit')
    await press('Save card')
    expect(await screen.findByText('Arabic and English are both needed.')).toBeTruthy()
    expect(screen.getByLabelText('Example (Arabic)')).toBeTruthy()
  })
})

describe('Practice', () => {
  it('asks in the language of the cards and saves the round in it', async () => {
    const library = phone('fr')
    withDecks(library)
    await open('/flashcards')
    await press('Extra practice: all decks')
    await press('Start 1 question')
    expect(await screen.findByText('0 done · 1 left')).toBeTruthy()
    expect(screen.getAllByText(/ · in French$/)).not.toHaveLength(0)
    expect(tabs()).toEqual([])
    await press('Show answer')
    expect((await screen.findAllByRole('button', { name: 'Play French audio' })).length).toBeGreaterThan(0)
    // A new word comes back once before it is done.
    await press(/^I knew it, /)
    await waitFor(() => expect(library.list<PracticeRun>('practiceRuns')).toMatchObject([{ language: 'fr', reviewed: 1 }]))
    expect(await screen.findByText('1 done · 1 left', {}, { timeout: 3000 })).toBeTruthy()
    await press('Show answer')
    await press(/^Easy, /)
    await waitFor(() => expect(library.list<PracticeRun>('practiceRuns')).toMatchObject([{ language: 'fr', reviewed: 2 }]))
  })

  it('types in the language of the card, with the letters of German only there', async () => {
    const library = phone('fr')
    const { hund, chien } = withDecks(library)
    library.put('kv', { key: 'settings', value: { typingMode: true } })
    await open(`/practice?card=${chien.id}`)
    expect((await screen.findByLabelText('Your answer')).props.placeholder).toBe('Type in French')
    expect(button('ß')).toBeNull()
    await press('More')
    expect(await screen.findByText('Hear the French, type what you hear')).toBeTruthy()
    await screen.unmount()
    // A card of another language is practised in its own.
    await open(`/practice?card=${hund.id}`)
    expect((await screen.findByLabelText('Your answer')).props.placeholder).toBe('Type in German, e.g. der Hund')
    expect(button('ß')).toBeTruthy()
  })

  it('has nothing to ask in a language without cards', async () => {
    withDecks(phone('en'))
    await open('/practice')
    expect(await screen.findByText('No English cards yet')).toBeTruthy()
  })

  it('days and history show only the current language', async () => {
    const library = phone()
    const { tiere, animaux, hund, chien } = withDecks(library)
    for (const card of [hund, chien]) library.put('reviewLogs', { id: card.id, reviewId: `${card.id}:enToDe`, cardId: card.id, deckId: card.deckId, direction: 'enToDe', rating: 3, prevState: 0, reviewedAt: 1, durationMs: 1, day: '2026-01-05' })
    const run = (id: string, deck: Deck, reviewed: number, language?: LanguageCode): PracticeRun => ({ id, language, kind: 'all', start: 1, end: 2, activeMs: 60_000, reviewed, correct: reviewed, directions: [], decks: { [deck.id]: { ms: 1, reviewed, correct: reviewed } }, day: '2026-01-05' })
    library.put('practiceRuns', run('old', tiere, 3))
    library.put('practiceRuns', run('fr', animaux, 7, 'fr'))
    const pages = async () => {
      await open('/practice-days')
      const days = (await screen.findAllByRole('button', { name: /: \d+ word/ })).length
      await screen.unmount()
      await open('/practice-day?day=2026-01-05')
      const words = (await screen.findAllByRole('button', { name: /, (dog|hound)$/ })).map((w) => w.props.accessibilityLabel)
      await screen.unmount()
      await open('/practice-history')
      const rounds = (await screen.findAllByText(/^(Tiere|Animaux|Deleted deck)$/)).map((t) => t.props.children)
      await screen.unmount()
      return { days, words, rounds }
    }
    expect(await pages()).toEqual({ days: 1, words: ['Hund, dog'], rounds: ['Tiere'] })
    setLearningLanguage(library, 'fr')
    expect(await pages()).toEqual({ days: 1, words: ['chien, hound'], rounds: ['Animaux'] })
    setLearningLanguage(library, 'en')
    await open('/practice-days')
    expect(await screen.findByText('No English practice days yet')).toBeTruthy()
    await screen.unmount()
    await open('/practice-history')
    expect(await screen.findByText('No English practice yet')).toBeTruthy()
  })
})

describe('Stories', () => {
  const saved = { tags: [], createdAt: 1, updatedAt: 1 }
  const park: Story = { id: 'park', title: 'Im Park', text: 'Der Hund spielt.', ...saved }
  const parc: Story = { id: 'parc', language: 'fr', title: 'Au parc', text: 'Mon chien joue.', ...saved }

  it('has the tabs and shows only the stories of the current language', async () => {
    const library = phone()
    library.put('stories', park)
    library.put('stories', parc)
    await open('/stories')
    expect(await screen.findByText('Im Park')).toBeTruthy()
    expect(screen.getByText(/^1 story · /)).toBeTruthy()
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    await switchTo('French')
    expect(await screen.findByText('Au parc')).toBeTruthy()
    expect(screen.queryByText('Im Park')).toBeNull()
    await switchTo('English')
    expect(await screen.findByText('No English stories yet')).toBeTruthy()
    expect(tabs()).toEqual(['German', 'French', '[English]'])
  })

  it('writes a new story in the current language, and an edit keeps the one it has', async () => {
    const library = phone('en')
    library.put('stories', park)
    await open('/stories')
    await press('Write a story')
    await fireEvent.changeText(await screen.findByLabelText('Title'), 'In the park')
    await fireEvent.changeText(screen.getByLabelText(/^English text/), 'My dog plays.')
    expect(screen.getByLabelText(/^Arabic translation/)).toBeTruthy()
    await press('Save story')
    await waitFor(() => expect(library.list<Story>('stories').find((s) => s.title === 'In the park')).toMatchObject({ language: 'en' }))
    await screen.unmount()

    await open('/story/edit?id=park')
    await fireEvent.changeText(await screen.findByLabelText(/^German text/), 'Der Hund schläft.')
    await press('Save story')
    await waitFor(() => expect(library.get<Story>('stories', 'park')?.text).toBe('Der Hund schläft.'))
    expect(library.get<Story>('stories', 'park')).not.toHaveProperty('language')
  })

  it('looks up and adds the words of a story in its own language, and opens their cards there', async () => {
    const library = phone()
    const { chien, animaux } = withDecks(library)
    library.put('stories', parc)
    await open('/story/parc')
    await press('joue')
    expect(await screen.findByText('Not in your decks yet.')).toBeTruthy()
    // LEO is a German dictionary.
    expect(button('Look it up on LEO')).toBeNull()
    expect(screen.getByLabelText('French').props.value).toBe('joue')
    await fireEvent.changeText(screen.getByLabelText('English'), 'plays')
    await press('Add card')
    await waitFor(() => expect(library.list<Card>('cards').find((c) => c.german === 'joue')).toMatchObject({ deckId: animaux.id }))
    await press('Close the word')

    await press('chien')
    expect((await screen.findAllByRole('button', { name: 'Play French audio' })).length).toBeGreaterThan(0)
    await press('Open card')
    await waitFor(() => expect(screen).toHavePathname(`/card/${chien.id}`))
    // The User goes to French with the card: their German cards do not have it.
    expect(getLearningLanguage(library)).toBe('fr')
  })

  it('makes a deck for the words of a language without one', async () => {
    const library = phone()
    createDeck(library, { name: 'Tiere', language: 'de' })
    library.put('stories', { ...park, id: 'en', language: 'en', title: 'In the park', text: 'My dog plays.' })
    await open('/story/en')
    await press('dog')
    await fireEvent.changeText(await screen.findByLabelText('Arabic'), 'كلب')
    await press('Add card')
    await waitFor(() => expect(library.list<Deck>('decks').find((d) => d.language === 'en')).toMatchObject({ name: 'English words' }))
  })
})

describe('Questions', () => {
  const question = (id: string, set: string, text: string, language?: LanguageCode): Question => ({ id, language, set, question: text, tags: [], createdAt: 1, updatedAt: 1 })

  it('has the tabs and shows only the sets of the current language, each open in its own', async () => {
    const library = phone()
    library.put('questions', question('de', 'Mine', 'Wie geht es dir?'))
    library.put('questions', question('fr', 'Mine', 'Comment vas-tu ?', 'fr'))
    await open('/more/questions')
    await press('Show questions')
    expect(await screen.findByText('Wie geht es dir?')).toBeTruthy()
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    await switchTo('French')
    // The French set of the same name was not opened.
    await press('Show questions')
    expect(await screen.findByText('Comment vas-tu ?')).toBeTruthy()
    expect(screen.queryByText('Wie geht es dir?')).toBeNull()
    await switchTo('English')
    expect(await screen.findByText('No English questions yet')).toBeTruthy()
  })

  it('writes a new question in the current language, and an edit keeps the one it has', async () => {
    const library = phone('en')
    library.put('questions', question('old', 'Mine', 'Wie geht es dir?'))
    await open('/more/questions')
    await press('Write a question')
    await fireEvent.changeText(await screen.findByLabelText('Question'), 'What do you do?')
    await fireEvent.changeText(screen.getByLabelText('Arabic (optional)'), 'ماذا تعمل؟')
    await press('Save')
    await waitFor(() => expect(library.list<Question>('questions').find((q) => q.question === 'What do you do?')).toMatchObject({ language: 'en' }))

    await switchTo('German')
    await press('Show questions')
    await press(/^Wie geht es dir/)
    await fireEvent.changeText(await screen.findByLabelText('Question'), 'Wie geht’s?')
    await press('Save')
    await waitFor(() => expect(library.get<Question>('questions', 'old')?.question).toBe('Wie geht’s?'))
    expect(library.get<Question>('questions', 'old')).not.toHaveProperty('language', 'en')
  })

  it('practises only the current language, and names its Meaning language', async () => {
    const library = phone('en')
    library.put('questions', { ...question('job', 'Work', 'What do you do?', 'en'), english: 'ماذا تعمل؟' })
    library.put('questions', question('de', 'Arbeit', 'Was ist dein Beruf?'))
    await open('/questions/practice')
    expect(await screen.findByText('What do you do?')).toBeTruthy()
    expect(tabs()).toEqual([])
    expect(button('ß')).toBeNull()
    await press('Arabic')
    expect(await screen.findByText('ماذا تعمل؟')).toBeTruthy()
    await press('Skip')
    expect(await screen.findByText('Round done')).toBeTruthy()
  })
})

describe('Grammar', () => {
  /** A grammar topic with one exercise per sentence, each with its gap. */
  const grammar = (id: string, title: string, sentences: string[], language?: LanguageCode): GrammarTopic => ({ id, language, title, group: title, rule: `About ${title}.`, examples: [], exercises: sentences.map((text, i) => ({ id: `${id}-${i}`, text })), createdAt: 1, updatedAt: 1 })
  const dativ = grammar('dativ', 'Der Dativ', ['Ich helfe {{dem}} Mann.'])
  const articles = grammar('articles', 'Les articles', ['{{Le}} chat dort.'], 'fr')
  /** An exercise answered before, to review in `days`. */
  const answered = (topicId: string, days: number) => ({ id: `${topicId}-0`, topicId, right: 1, wrong: 0, score: 0, streak: 1, lastAt: 1, due: Date.now() + days * 86_400_000 })

  it('has the tabs and shows only the topics of the current language, and what is due in it', async () => {
    const library = phone()
    library.put('grammarTopics', dativ)
    library.put('grammarTopics', articles)
    library.put('exerciseStats', answered('dativ', 10))
    library.put('exerciseStats', answered('articles', 2))
    await open('/more/grammar')
    expect(await screen.findByText(/ of 1 topic mastered$/)).toBeTruthy()
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    expect(screen.queryByText('Les articles')).toBeNull()
    expect(screen.getByText('Nothing due. The next one is due in 10 days.')).toBeTruthy()
    await switchTo('French')
    expect(await screen.findAllByText('Les articles')).not.toHaveLength(0)
    expect(screen.queryByText('Der Dativ')).toBeNull()
    expect(screen.getByText('Nothing due. The next one is due in 2 days.')).toBeTruthy()
    await switchTo('English')
    expect(await screen.findByText('No English grammar topics yet')).toBeTruthy()
  })

  it('writes a new topic in the current language, and an edit keeps the one it has', async () => {
    const library = phone('en')
    library.put('grammarTopics', articles)
    await open('/more/grammar')
    await press('Write a topic')
    await fireEvent.changeText(await screen.findByLabelText('Title'), 'The articles')
    expect(screen.getByLabelText('Arabic (optional)')).toBeTruthy()
    expect(screen.getByLabelText('Examples (one per line: English = Arabic)')).toBeTruthy()
    await press('Save topic')
    await waitFor(() => expect(library.list<GrammarTopic>('grammarTopics').find((t) => t.title === 'The articles')).toMatchObject({ language: 'en' }))
    await screen.unmount()

    await open('/grammar/edit?id=articles')
    expect(await screen.findByLabelText('Examples (one per line: French = English)')).toBeTruthy()
    await fireEvent.changeText(screen.getByLabelText('Title'), 'Le, la, les')
    await press('Save topic')
    await waitFor(() => expect(library.get<GrammarTopic>('grammarTopics', 'articles')).toMatchObject({ title: 'Le, la, les', language: 'fr' }))
  })

  it('keeps a topic and its round in its own language, with the words of its cards', async () => {
    const library = phone('en')
    const { chien, hund } = withDecks(library)
    library.put('grammarTopics', { ...articles, drill: { kind: 'verbs', tense: 'present' } })
    library.put('cards', { ...chien, german: 'aller', conjugation: { present: 'vais, vas, va, allons, allez, vont' } })
    library.put('cards', { ...hund, german: 'gehen', gender: undefined, conjugation: { present: 'gehe, gehst, geht, gehen, geht, gehen' } })
    await open('/grammar/articles')
    expect(await screen.findByText(/^1 verb/)).toBeTruthy()
    expect(tabs()).toEqual([])
    await press('Practise')
    expect(await screen.findByRole('button', { name: 'Check' })).toBeTruthy()
    expect(button('ß')).toBeNull()
  })
})

describe('Sentences', () => {
  const sentence = (id: string, german: string, language?: LanguageCode): Sentence => ({ id, language, german, translation: `${id} meaning`, grammar: [], words: [], createdAt: 1, updatedAt: 1 })

  it('has the tabs and shows only the Sentences of the current language', async () => {
    const library = phone()
    library.put('sentences', sentence('salz', 'Gib mir das Salz.'))
    library.put('sentences', sentence('sel', 'Passe-moi le sel.', 'fr'))
    await open('/more/sentences')
    expect(await screen.findByText('Salz')).toBeTruthy()
    expect(screen.getByText('1 of 1')).toBeTruthy()
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    await switchTo('French')
    expect(await screen.findByRole('button', { name: 'Play the French sentence' })).toBeTruthy()
    expect(tabs()).toEqual(['German', '[French]', 'English'])
    expect(screen.queryByText('Salz')).toBeNull()
    expect(getLearningLanguage(library)).toBe('fr')
    await fireEvent.changeText(screen.getByLabelText('Search sentences'), 'sucre')
    expect(await screen.findByText('Search looks in the French and the translation.')).toBeTruthy()
    await switchTo('English')
    expect(await screen.findByText('No English sentences yet')).toBeTruthy()
    expect(screen.getByText('Give Claude an English sentence and it saves it here, corrected, with a note on every word.')).toBeTruthy()
  })
})

describe('Today', () => {
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' })

  function withStudy(library: LocalLibrary) {
    library.put('topics', { id: 'mathe', name: 'Mathe', color: 'sage', archived: false, order: 0, createdAt: 1 })
    library.put('goals', { id: 'mathe', goalMinutes: { mon: 20, tue: 20, wed: 20, thu: 20, fri: 20, sat: 20, sun: 20 }, goalHistory: [], updatedAt: 1 })
    library.put('sessions', { id: 's', topicId: 'mathe', start: Date.now() - 60_000, end: Date.now(), minutes: 25, date: day, source: 'timer', note: 'Chapter 3' })
  }

  it('shows the decks and the word of the day of the current language, under the tabs', async () => {
    const library = phone()
    withDecks(library)
    withStudy(library)
    await open('/')
    expect(await screen.findByRole('button', { name: /^Practise Tiere/ })).toBeTruthy()
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    const word = () => within(screen.getByTestId('word-of-the-day'))
    expect(word().getByText('Hund')).toBeTruthy()

    await switchTo('French')
    expect(await screen.findByRole('button', { name: /^Practise Animaux/ })).toBeTruthy()
    expect(button(/^Practise Tiere/)).toBeNull()
    expect(word().getByText('chien')).toBeTruthy()

    await switchTo('English')
    expect(await screen.findByText('No English decks yet')).toBeTruthy()
    expect(word().getByText('Add flashcards and a learned word will show up here every day.')).toBeTruthy()
    // Goals and sessions are the same in every language; the streak counts only study in this one.
    expect(within(screen.getByTestId('today-sessions')).getByText('Chapter 3')).toBeTruthy()
    expect(screen.getByText('Done')).toBeTruthy()
    expect(screen.queryByLabelText(/ streak: /)).toBeNull()
  })

  it('opens an empty deck in Cards, also a second time after switching away', async () => {
    const library = phone()
    createDeck(library, { name: 'Verben', language: 'de' })
    withDecks(library)
    await open('/')
    const openVerben = async () => {
      await press(/^Verben, no cards yet/)
      expect(await screen.findByText('This deck is empty')).toBeTruthy()
    }
    await openVerben()
    await switchTo('French')
    await switchTo('German')
    expect(await screen.findByRole('button', { name: 'der Hund, dog' })).toBeTruthy()
    await fireEvent.press(screen.getAllByRole('tab', { name: 'Today' }).at(-1)!)
    await act(() => jest.advanceTimersByTime(1000))
    await openVerben()
  })
})

describe('Search and Settings', () => {
  it('search finds the cards and stories of the current language', async () => {
    const library = phone('fr')
    withDecks(library)
    library.put('stories', { id: 'parc', language: 'fr', title: 'Au parc', text: 'Un dog.', tags: [], createdAt: 1, updatedAt: 1 })
    library.put('stories', { id: 'park', title: 'Im Park', text: 'Ein dog.', tags: [], createdAt: 1, updatedAt: 1 })
    await open('/search')
    expect(await screen.findByText(/^Type a word in French or English/)).toBeTruthy()
    await fireEvent.changeText(screen.getByLabelText('Search'), 'o')
    expect(await screen.findByText('Cards · 1')).toBeTruthy()
    expect(button('Card: chien, hound')).toBeTruthy()
    expect(button('Story: Au parc')).toBeTruthy()
    expect(button('Story: Im Park')).toBeNull()
  })

  it('Settings has the decks of the current language, with directions that name it', async () => {
    const library = phone('en')
    const { animaux } = withDecks(library)
    createDeck(library, { name: 'Animals', language: 'en' })
    await open('/settings')
    await press('Edit deck Animals')
    expect(await screen.findByText('Arabic to English')).toBeTruthy()
    expect(screen.getByText('English to Arabic')).toBeTruthy()
    expect(button(`Edit deck ${animaux.name}`)).toBeNull()
  })
})
