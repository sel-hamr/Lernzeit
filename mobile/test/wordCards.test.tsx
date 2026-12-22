/*
 * What a card holds in each Learning language (docs/languages.md, "Cards"), on the phone: the editor's
 * Noun / Verb / Adjective / Other picker shows that Kind's fields, typing an article sets the Kind,
 * a card that does not fit is not saved, and the card shows its gender and forms in its language.
 */
import type { LanguageCode } from '@lernzeit/core/languages'
import type { Card, Deck } from '@lernzeit/core/types'
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import { createAccountService } from '../src/account'
import { createDeck, saveCard } from '../src/cards/data'
import { setLearningLanguage } from '../src/data/learningLanguage'
import type { Services } from '../src/services'
import { createLocalLibrary, type LocalLibrary } from '../src/store/library'
import { setSyncStatus } from '../src/sync/status'
import { routes } from './routes'
import { nodeSqliteAdapter } from './store/nodeSqlite'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

/** A signed-in phone of an Admin, in `code`, with one deck of that language. */
function phone(code: LanguageCode): { library: LocalLibrary; deck: Deck } {
  const library = createLocalLibrary(nodeSqliteAdapter())
  library.setMeta('account', { email: 'a@b.c', role: 'admin' })
  library.put('kv', { key: 'timeZone', value: 'Europe/Berlin' })
  setLearningLanguage(library, code)
  const tokens = { get: async () => 'tok', set: async () => {}, clear: async () => {} }
  const api = { login: jest.fn(), logout: jest.fn(async () => {}), authStatus: jest.fn(async () => ({ signedIn: true, role: 'admin' as const })) }
  mockServices = { library, account: createAccountService({ library, api, tokens }), engine: undefined }
  return { library, deck: createDeck(library, { name: 'Words', language: code }) }
}

const open = (url: string) => renderRouter(routes, { initialUrl: url })
const press = async (name: string | RegExp) => fireEvent.press(await screen.findByRole('button', { name }))
const selected = (name: string) => screen.getByRole('button', { name }).props.accessibilityState?.selected
const type = async (label: string, text: string) => fireEvent.changeText(await screen.findByLabelText(label), text)
const leave = async (label: string) => fireEvent(await screen.findByLabelText(label), 'blur')
const cards = (library: LocalLibrary) => library.list<Card>('cards')

beforeEach(() => setSyncStatus({ state: 'idle' }))

describe('the card editor', () => {
  it('in French keeps the article, fills the gender from la and makes the card a Noun', async () => {
    const { library, deck } = phone('fr')
    await open(`/card/edit?deckId=${deck.id}`)
    expect(selected('Noun')).toBe(false)
    expect(screen.queryByLabelText('Plural, only an irregular one')).toBeNull()
    await type('English', 'apple')
    await type('French', 'la pomme')
    await leave('French')
    await waitFor(() => expect(selected('Noun')).toBe(true))
    expect(selected('feminine')).toBe(true)
    expect(screen.getByLabelText('Plural, only an irregular one')).toBeTruthy()
    await press('Save card')
    await waitFor(() => expect(cards(library)).toMatchObject([{ german: 'la pomme', nounGender: 'f', partOfSpeech: 'noun' }]))
  })

  it('in French conjugates a Verb in four tenses', async () => {
    const { library, deck } = phone('fr')
    await open(`/card/edit?deckId=${deck.id}`)
    await press('Verb')
    for (const tense of ['Présent', 'Passé composé', 'Imparfait', 'Futur simple']) expect(await screen.findByLabelText(tense)).toBeTruthy()
    expect(screen.getByText(/je, tu, il\/elle\/on, nous, vous, ils\/elles/)).toBeTruthy()
    await type('English', 'to go')
    await type('French', 'aller')
    await type('Futur simple', 'irai, iras, ira, irons, irez, iront')
    await press('Save card')
    await waitFor(() => expect(cards(library)).toMatchObject([{ partOfSpeech: 'verb', conjugation: { future: 'irai, iras, ira, irons, irez, iront' } }]))
  })

  it('in French refuses a gender the article contradicts', async () => {
    const { library, deck } = phone('fr')
    await open(`/card/edit?deckId=${deck.id}`)
    await press('Noun')
    await press('feminine')
    await type('English', 'dog')
    await type('French', 'le chien')
    await press('Save card')
    expect(await screen.findByText('“le chien” is masculine: its nounGender is m.')).toBeTruthy()
    expect(cards(library)).toEqual([])
  })

  it('in English gives a Verb its forms only, and drops to', async () => {
    const { library, deck } = phone('en')
    await open(`/card/edit?deckId=${deck.id}`)
    await press('Verb')
    expect(await screen.findByLabelText('Verb forms')).toBeTruthy()
    expect(screen.queryByLabelText('Present')).toBeNull()
    await type('English', 'to go')
    await type('Arabic', 'ذهب')
    await press('Save card')
    await waitFor(() => expect(cards(library)).toMatchObject([{ german: 'go', english: 'ذهب', partOfSpeech: 'verb' }]))
  })

  it('in German shows an existing card’s Kind from what it holds, and keeps a field with text', async () => {
    const { library, deck } = phone('de')
    const hund = saveCard(library, { deckId: deck.id, type: 'word', german: 'Hund', english: 'dog', gender: 'der', plural: 'die Hunde', tags: [] }, { kind: 'keep' })
    library.put('cards', { ...hund, partOfSpeech: undefined })
    await open(`/card/edit?id=${hund.id}`)
    await waitFor(() => expect(selected('Noun')).toBe(true))
    await press('Verb')
    expect(screen.getByLabelText('Plural')).toBeTruthy()
    expect(await screen.findByLabelText('Perfect')).toBeTruthy()
  })
})

describe('a card', () => {
  it('shows a French noun’s hidden gender, its feminine and its tenses by their names', async () => {
    const { library, deck } = phone('fr')
    const ecole = saveCard(library, { deckId: deck.id, type: 'word', german: "l'école", english: 'school', nounGender: 'f', tags: [] }, { kind: 'keep' })
    await open(`/card/${ecole.id}`)
    expect(await screen.findByText(/\(f\)/)).toBeTruthy()
    expect(screen.getByText('noun, feminine')).toBeTruthy()

    const aller = saveCard(library, { deckId: deck.id, type: 'word', german: 'aller', english: 'to go', partOfSpeech: 'verb', conjugation: { perfect: 'suis allé/suis allée, es allé, est allé, sommes allés, êtes allés, sont allés' }, tags: [] }, { kind: 'keep' })
    await open(`/card/${aller.id}`)
    expect(await screen.findByText('Passé composé')).toBeTruthy()
  })

  it('in English shows the plural, which is not its word', async () => {
    const { library, deck } = phone('en')
    const child = saveCard(library, { deckId: deck.id, type: 'word', german: 'child', english: 'طفل', partOfSpeech: 'noun', plural: 'children', tags: [] }, { kind: 'keep' })
    await open(`/card/${child.id}`)
    expect(await screen.findByText('child')).toBeTruthy()
    expect(screen.getByText('children')).toBeTruthy()
  })
})

describe('a note in a French story', () => {
  it('writes the gender out, shows the base form with its article, and adds the word with its gender and Kind', async () => {
    const { library } = phone('fr')
    library.put('stories', {
      id: 'pomme',
      language: 'fr',
      title: 'La pomme',
      text: 'Je mange la pomme.',
      tags: [],
      words: [{ word: 'pomme', sentence: 'Je mange la pomme.', baseForm: 'la pomme', nounGender: 'f', partOfSpeech: 'noun', translation: 'apple' }],
      createdAt: 1,
      updatedAt: 1,
    })
    await open('/story/pomme')
    await press('pomme')
    expect(await screen.findByText('noun, feminine · la pomme')).toBeTruthy()
    await press('Add card')
    await waitFor(() => expect(cards(library)).toMatchObject([{ german: 'la pomme', english: 'apple', nounGender: 'f', partOfSpeech: 'noun' }]))
  })
})

describe('the French gender drill', () => {
  it('asks le or la of a noun with its gender, without its article', async () => {
    const { library, deck } = phone('fr')
    saveCard(library, { deckId: deck.id, type: 'word', german: "l'école", english: 'school', nounGender: 'f', partOfSpeech: 'noun', tags: [] }, { kind: 'keep' })
    saveCard(library, { deckId: deck.id, type: 'word', german: "l'élève", english: 'pupil', partOfSpeech: 'noun', tags: [] }, { kind: 'keep' })
    library.put('grammarTopics', { id: 'genre', language: 'fr', title: 'Le genre', group: 'Nouns', rule: 'Le or la.', examples: [], exercises: [], drill: { kind: 'gender' }, createdAt: 1, updatedAt: 1 })
    await open('/grammar/practice?topic=genre')
    expect(await screen.findByText('___ école')).toBeTruthy()
    expect(screen.queryByText('___ élève')).toBeNull()
    await press('la · feminine')
    expect(await screen.findByText(/^Right/)).toBeTruthy()
  })
})
