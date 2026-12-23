/*
 * The Sentences screen on Android, as the web's (src/features/sentences/SentencesPage.test.ts,
 * docs/sentences.md): a User studies their Sentences one at a time, taps a word for its note, opens
 * the matched card in a sheet, searches, deletes, and adds new ones with Claude.
 */
import { uniformGoals } from '@lernzeit/core/goals'
import { DAY } from '@lernzeit/core/time'
import type { Card, GrammarTopic, Sentence, SentenceStudy, SentenceWord, Session } from '@lernzeit/core/types'
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import * as Speech from 'expo-speech'
import { Alert, Linking, type AlertButton } from 'react-native'
import { createAccountService } from '../src/account'
import type { Api } from '../src/api'
import { createDeck, quickAddCard } from '../src/cards/data'
import { createTopic } from '../src/data/topics'
import { phoneVoices } from '../src/speech'
import type { Services } from '../src/services'
import { createLocalLibrary, type LocalLibrary } from '../src/store/library'
import { setSyncStatus } from '../src/sync/status'
import { routes } from './routes'
import { nodeSqliteAdapter } from './store/nodeSqlite'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

const note = (word: string, extra: Partial<SentenceWord> = {}): SentenceWord => ({
  word,
  baseForm: word.toLowerCase(),
  partOfSpeech: 'word',
  translation: `${word} in English`,
  meaning: `What ${word} means.`,
  whyHere: { form: `Why ${word} looks like this.`, position: `Why ${word} sits here.` },
  ...extra,
})

const dativ: GrammarTopic = { id: 'g-dativ', title: 'Der Dativ', group: 'Cases', rule: '', examples: [], exercises: [], createdAt: 1, updatedAt: 1 }

function sentences(now: number) {
  /** Seen before; it comes after the ones never seen. */
  const salt: Sentence = {
    id: 'salt',
    german: 'Gib mir das Salz.',
    translation: 'Pass me the salt.',
    source: "Dinner at Anna's",
    grammar: [{ rule: 'The person who receives takes the Dativ.', why: 'You get the salt: mir.', grammarTopicId: 'g-dativ' }],
    words: [
      note('Gib'),
      note('mir', { meaning: 'me, to me', whyHere: { form: 'Dativ of ich: the person who receives', position: 'before das Salz', grammarTopicId: 'g-dativ' } }),
      note('das'),
      note('Salz', { baseForm: 'Salz', gender: 'das', partOfSpeech: 'noun', translation: 'salt' }),
    ],
    createdAt: now - 10 * DAY,
    updatedAt: now - 10 * DAY,
  }
  /** Never seen and the newest, so it shows first. */
  const train: Sentence = {
    id: 'train',
    german: 'Steigst du hier ein?',
    translation: 'Are you getting on here?',
    grammar: [{ rule: 'A separable verb sends its prefix to the end.', why: 'ein goes last.', grammarTopicId: 'deleted-topic' }],
    words: [note('Steigst', { alsoTap: ['ein'], baseForm: 'einsteigen' }), note('du'), note('hier')],
    createdAt: now - DAY,
    updatedAt: now - DAY,
  }
  return { salt, train }
}

/** The cloud's answer to "which apps are connected": `apps` Claude connections. */
function connector(apps: number): Pick<Api, 'connectedApps' | 'mcpInfo'> {
  return {
    connectedApps: jest.fn(async () => Array.from({ length: apps }, (_, i) => ({ id: `app-${i}`, clientName: 'Claude', createdAt: 1 }))),
    mcpInfo: jest.fn(async () => ({ url: 'https://cloud.test/mcp' })),
  }
}

function servicesWith({ apps = 1, hidden }: { apps?: number; hidden?: string[] } = {}): LocalLibrary {
  const library = createLocalLibrary(nodeSqliteAdapter())
  library.setMeta('account', { email: 'a@b.c' })
  library.put('kv', { key: 'timeZone', value: 'Europe/Berlin' })
  if (hidden) library.put('kv', { key: 'settings', value: { hiddenFeatures: hidden } })
  const tokens = { get: async () => 'tok', set: async () => {}, clear: async () => {} }
  const auth = { login: jest.fn(), logout: jest.fn(async () => {}), authStatus: jest.fn(async () => ({ signedIn: false })) }
  mockServices = { library, account: createAccountService({ library, api: auth, tokens }), api: connector(apps) as Api, engine: undefined }
  return library
}

/** A library with both Sentences, the salt one seen 4 times, and a study record left by a Sentence deleted elsewhere. */
function withSentences(options?: Parameters<typeof servicesWith>[0]) {
  const library = servicesWith(options)
  const now = Date.now()
  const { salt, train } = sentences(now)
  library.put('sentences', salt)
  library.put('sentences', train)
  library.put('sentenceStudy', { id: 'salt', seenCount: 4, seenAt: now - 3 * DAY, updatedAt: now - 3 * DAY } satisfies SentenceStudy)
  library.put('sentenceStudy', { id: 'gone', seenCount: 9, seenAt: now - 30 * DAY, updatedAt: now - 30 * DAY } satisfies SentenceStudy)
  library.put('grammarTopics', dativ)
  return library
}

const open = async () => {
  await renderRouter(routes, { initialUrl: '/more/sentences' })
  await act(async () => {})
}

beforeEach(() => {
  setSyncStatus({ state: 'idle' })
  // Linking is a mock of the preset's: its calls would carry over from the test before.
  jest.clearAllMocks()
})
afterEach(() => jest.restoreAllMocks())

describe('with no Sentences', () => {
  it('explains them and opens Claude with the message when it is connected', async () => {
    servicesWith()
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
    await open()
    expect(await screen.findByText('No German sentences yet')).toBeTruthy()
    expect(screen.getByText('Give Claude a German sentence and it saves it here, corrected, with a note on every word.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add with Claude' })).toBeTruthy()
    expect(screen.getByText(/save_sentence/)).toBeTruthy()
    await fireEvent.press(await screen.findByRole('button', { name: 'Open Claude' }))
    expect(openURL).toHaveBeenCalledWith(`https://claude.ai/new?q=${encodeURIComponent('Save this German sentence to Lernzeit: ')}`)
  })

  it('opens Claude with a sentence of the current Learning language', async () => {
    servicesWith().put('kv', { key: 'learningLanguage', value: 'fr' })
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
    await open()
    expect(await screen.findByText('No French sentences yet')).toBeTruthy()
    expect(screen.getByText('Give Claude a French sentence and it saves it here, corrected, with a note on every word.')).toBeTruthy()
    expect(screen.getByText('Claude opens with “Save this French sentence to Lernzeit:”. Finish it with your sentence.')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Add with Claude' }))
    expect(openURL).toHaveBeenCalledWith(`https://claude.ai/new?q=${encodeURIComponent('Save this French sentence to Lernzeit: ')}`)
  })

  it('asks to connect Claude first when it is not connected', async () => {
    servicesWith({ apps: 0 })
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
    await open()
    expect(await screen.findByRole('button', { name: 'Connect Claude' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Open Claude' })).toBeNull()
    // The header button leads to connecting too, rather than to a Claude that cannot save.
    await fireEvent.press(screen.getByRole('button', { name: 'Add with Claude' }))
    expect(await screen.findByText('https://cloud.test/mcp')).toBeTruthy()
    expect(openURL).not.toHaveBeenCalled()
  })
})

describe('studying', () => {
  it('shows never-seen Sentences first, and Next and Previous move between them', async () => {
    withSentences()
    await open()
    expect(await screen.findByText('Are you getting on here?')).toBeTruthy()
    expect(screen.getByText('New')).toBeTruthy()
    expect(screen.getByText('1 of 2')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Pass me the salt.')).toBeTruthy()
    expect(screen.getByText("Dinner at Anna's")).toBeTruthy()
    expect(screen.getByText('The person who receives takes the Dativ.')).toBeTruthy()
    expect(screen.getByText('Seen 4 times · last 3 days ago')).toBeTruthy()
    expect(screen.getByText('2 of 2')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Previous' }))
    expect(await screen.findByText('Are you getting on here?')).toBeTruthy()
  })

  it('counts a Sentence on screen as seen, once a day', async () => {
    const library = withSentences()
    const before = Date.now()
    await open()
    await screen.findByText('Are you getting on here?')
    await waitFor(() => expect(library.get<SentenceStudy>('sentenceStudy', 'train')?.seenCount).toBe(1))
    expect(library.get<SentenceStudy>('sentenceStudy', 'train')!.seenAt).toBeGreaterThanOrEqual(before)
    // It still says how it was before this showing.
    expect(screen.getByText('New')).toBeTruthy()
    // Back to it the same day: still once.
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }))
    await fireEvent.press(await screen.findByRole('button', { name: 'Previous' }))
    await screen.findByText('Are you getting on here?')
    expect(library.get<SentenceStudy>('sentenceStudy', 'train')?.seenCount).toBe(1)
    // The salt one was last seen days ago, so this showing counts.
    expect(library.get<SentenceStudy>('sentenceStudy', 'salt')?.seenCount).toBe(5)
  })

  it('reads the German aloud', async () => {
    withSentences()
    await open()
    await screen.findByText('Are you getting on here?')
    await fireEvent.press(screen.getByRole('button', { name: 'Play the German sentence' }))
    await waitFor(() => expect(Speech.speak).toHaveBeenLastCalledWith('Steigst du hier ein?', expect.objectContaining({ language: 'de', voice: 'de-de-x-local' })))
  })

  it('says when the phone has no German voice, with a way to Settings, and reads nothing', async () => {
    withSentences()
    await open()
    await screen.findByText('Are you getting on here?')
    const voices = Speech.getAvailableVoicesAsync as jest.Mock
    const before = voices.getMockImplementation()!
    voices.mockResolvedValue([{ identifier: 'fr-fr-x-local', name: 'fr-fr-x-local', language: 'fr-FR', quality: 'Default' }])
    await phoneVoices(true)
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    ;(Speech.speak as jest.Mock).mockClear()
    await fireEvent.press(screen.getByRole('button', { name: 'Play the German sentence' }))
    await waitFor(() => expect(alert).toHaveBeenCalledWith('No German voice on this device', expect.any(String), expect.arrayContaining([expect.objectContaining({ text: 'Settings' })])))
    expect(Speech.speak).not.toHaveBeenCalled()
    voices.mockImplementation(before)
    await phoneVoices(true)
    alert.mockRestore()
  })
})

describe('word notes and cards', () => {
  it("opens a word's note inside the card, with its grammar topic while the topic exists", async () => {
    withSentences()
    await open()
    await screen.findByText('Are you getting on here?')
    // The link to a deleted topic is not shown.
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    await fireEvent.press(screen.getByText('ein'))
    expect(await screen.findByText('Steigst … ein')).toBeTruthy()
    expect(screen.getByText('Why Steigst looks like this.')).toBeTruthy()

    await fireEvent.press(screen.getByRole('button', { name: 'Next' }))
    await screen.findByText('Pass me the salt.')
    await fireEvent.press(screen.getByText('mir'))
    expect(await screen.findByText('Dativ of ich: the person who receives')).toBeTruthy()
    expect(screen.getByText('before das Salz')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: 'Der Dativ' })).toHaveLength(2)
    await fireEvent.press(screen.getByRole('button', { name: 'Close the note' }))
    expect(screen.queryByText('before das Salz')).toBeNull()
  })

  it('hides grammar topic links while Grammar is turned off', async () => {
    withSentences({ hidden: ['grammar'] })
    await open()
    await fireEvent.press(await screen.findByRole('button', { name: 'Next' }))
    await screen.findByText('Pass me the salt.')
    expect(screen.queryAllByRole('link', { name: 'Der Dativ' })).toHaveLength(0)
  })

  it('underlines words with a card and shows the card in a sheet', async () => {
    const library = withSentences()
    const deck = createDeck(library, { name: 'Küche', language: 'de' })
    quickAddCard(library, { english: 'salt', german: 'das Salz', deckId: deck.id })
    await open()
    await fireEvent.press(await screen.findByRole('button', { name: 'Next' }))
    await screen.findByText('Pass me the salt.')
    expect(screen.getByText('Salz').props.accessibilityHint).toBe('In your decks. Tap for its note.')
    expect(screen.getByText('mir').props.accessibilityHint).toBe('Tap for its note.')
    await fireEvent.press(screen.getByText('Salz'))
    await fireEvent.press(await screen.findByRole('button', { name: 'Show card' }))
    expect(await screen.findByText(/^salt · /)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open card' })).toBeTruthy()
  })

  it('adds a word without a card to a deck, filled in from its note', async () => {
    const library = withSentences()
    createDeck(library, { name: 'Küche', language: 'de' })
    await open()
    await fireEvent.press(await screen.findByRole('button', { name: 'Next' }))
    await screen.findByText('Pass me the salt.')
    await fireEvent.press(screen.getByText('Salz'))
    await fireEvent.press(await screen.findByRole('button', { name: 'Add to a deck' }))
    expect(await screen.findByText('Not in your decks yet.')).toBeTruthy()
    expect(screen.getAllByLabelText('English').at(-1)!.props.value).toBe('salt')
    await fireEvent.press(screen.getByRole('button', { name: 'Add card' }))
    await waitFor(() => expect(library.list<Card>('cards')).toEqual([expect.objectContaining({ german: 'Salz', gender: 'das', english: 'salt', exampleDe: 'Gib mir das Salz.', tags: ['incomplete'] })]))
  })
})

describe('search and delete', () => {
  it('narrows Previous and Next to the Sentences that match the search', async () => {
    withSentences()
    await open()
    await screen.findByText('Are you getting on here?')
    await fireEvent.changeText(screen.getByLabelText('Search sentences'), 'salt')
    expect(await screen.findByText('Pass me the salt.')).toBeTruthy()
    expect(screen.getByText('1 of 1 matching')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Next' }).props.accessibilityState.disabled).toBe(true)
    await fireEvent.changeText(screen.getByLabelText('Search sentences'), 'Fahrrad')
    expect(await screen.findByText('No sentences match')).toBeTruthy()
  })

  it('deletes a Sentence with its study record after asking, then shows the next', async () => {
    const library = withSentences()
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => void (buttons as AlertButton[]).find((b) => b.text === 'Delete')?.onPress?.())
    await open()
    await fireEvent.press(await screen.findByRole('button', { name: 'Next' }))
    await screen.findByText('Pass me the salt.')
    await fireEvent.press(screen.getByRole('button', { name: 'More' }))
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete' }))
    expect(alert).toHaveBeenCalledWith('Delete this sentence?', expect.any(String), expect.any(Array))
    // After the last comes the first, as Next would show it.
    expect(await screen.findByText('Are you getting on here?')).toBeTruthy()
    expect(library.get('sentences', 'salt')).toBeUndefined()
    expect(library.get('sentenceStudy', 'salt')).toBeUndefined()
    expect(screen.getByText('1 of 1')).toBeTruthy()
  })

  it('keeps the Sentence when the question is cancelled', async () => {
    const library = withSentences()
    jest.spyOn(Alert, 'alert').mockImplementation(() => {})
    await open()
    await screen.findByText('Are you getting on here?')
    await fireEvent.press(screen.getByRole('button', { name: 'More' }))
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete' }))
    expect(library.get('sentences', 'train')).toBeTruthy()
  })
})

describe('study time', () => {
  function withTopic(options?: Parameters<typeof servicesWith>[0]) {
    const library = withSentences(options)
    const topic = createTopic(library, { name: 'Deutsch', color: 'blue', goals: uniformGoals(30) }, '2026-12-01')
    createDeck(library, { name: 'Wörter', language: 'de', topicId: topic.id })
    return { library, topic }
  }

  it('saves active time as a Study session for Sentences', async () => {
    const { library, topic } = withTopic()
    await open()
    await screen.findByText('Are you getting on here?')
    const later = Date.now() + 90_000
    jest.spyOn(Date, 'now').mockReturnValue(later)
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(library.list<Session>('sessions')).toEqual([expect.objectContaining({ topicId: topic.id, source: 'sentences', note: 'Sentences' })]))
  })

  it('saves none while countSentenceTime is off', async () => {
    const { library } = withTopic()
    library.put('kv', { key: 'settings', value: { countSentenceTime: false } })
    await open()
    await screen.findByText('Are you getting on here?')
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 90_000)
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }))
    await act(async () => {})
    expect(library.list<Session>('sessions')).toEqual([])
  })
})

describe('the Features switch', () => {
  it('is on by default, says what Sentences are, and turning it off deletes nothing', async () => {
    const library = withSentences()
    await renderRouter(routes, { initialUrl: '/settings' })
    expect(await screen.findByText('Your own sentences, with a note on every word.')).toBeTruthy()
    const toggle = screen.getByLabelText('Sentences')
    expect(toggle.props.on).toBe(true)
    await fireEvent(toggle, 'valueChange', false)
    await waitFor(() => expect(library.get<{ value: { hiddenFeatures: string[] } }>('kv', 'settings')?.value.hiddenFeatures).toEqual(['sentences']))
    expect(library.list('sentences')).toHaveLength(2)
  })

  it('hides the page while it is off', async () => {
    withSentences({ hidden: ['sentences'] })
    await open()
    expect(await screen.findByText('Sentences is turned off')).toBeTruthy()
    expect(screen.queryByText('Are you getting on here?')).toBeNull()
  })
})
