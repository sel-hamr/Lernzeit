/*
 * Two devices of one User (docs/languages.md, "What a switch does"): another device switches the
 * Learning language and this phone syncs while a round, an item or an editor is open. Nothing that is
 * open changes, and the new language shows once the User goes back to a screen with tabs.
 */
import type { LanguageCode } from '@lernzeit/core/languages'
import type { Card, Deck, PracticeRun, Question, Sentence, Story } from '@lernzeit/core/types'
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import { createDeck, quickAddCard } from '../src/cards/data'
import { setLearningLanguage } from '../src/data/learningLanguage'
import type { Services } from '../src/services'
import { setSyncStatus } from '../src/sync/status'
import { routes } from './routes'
import { createCloud, createPhone, type Cloud, type Phone } from './sync/phone'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

let cloud: Cloud
let phone: Phone
let other: Phone
let hund: Card
let chien: Card

const saved = { tags: [], createdAt: 1, updatedAt: 1 }

// The phone opens in French, with a deck, a card, a story, a question and a Sentence in German and in French.
beforeEach(async () => {
  setSyncStatus({ state: 'idle' })
  cloud = createCloud()
  phone = createPhone(cloud)
  other = createPhone(cloud)
  const { library } = phone
  library.setMeta('account', { email: 'a@b.c', role: 'admin' })
  const [tiere, animaux] = [createDeck(library, { name: 'Tiere', language: 'de' }), createDeck(library, { name: 'Animaux', language: 'fr' })]
  hund = quickAddCard(library, { german: 'der Hund', english: 'dog', deckId: tiere.id })
  chien = quickAddCard(library, { german: 'chien', english: 'hound', deckId: animaux.id })
  library.put('stories', { id: 'park', title: 'Im Park', text: 'Der Hund spielt.', ...saved } satisfies Story)
  library.put('stories', { id: 'parc', language: 'fr', title: 'Au parc', text: 'Mon chien joue.', ...saved } satisfies Story)
  library.put('questions', { id: 'beruf', set: 'Arbeit', question: 'Was ist dein Beruf?', ...saved } satisfies Question)
  library.put('questions', { id: 'metier', language: 'fr', set: 'Travail', question: 'Quel est ton métier ?', ...saved } satisfies Question)
  library.put('sentences', { id: 'salz', german: 'Gib mir das Salz.', translation: 'Pass me the salt.', grammar: [], words: [], createdAt: 1, updatedAt: 1 } satisfies Sentence)
  library.put('sentences', { id: 'sel', language: 'fr', german: 'Passe-moi le sel.', translation: 'Pass me the salt.', grammar: [], words: [], createdAt: 1, updatedAt: 1 } satisfies Sentence)
  setLearningLanguage(library, 'fr')
  await phone.engine.syncNow()
  // The engine of this test syncs when the test says so, not by the app's own triggers.
  mockServices = { library, account: phone.account, engine: undefined }
})

const open = (url: string) => renderRouter(routes, { initialUrl: url })
const button = (name: string | RegExp) => screen.queryByRole('button', { name })
const press = async (name: string | RegExp) => fireEvent.press(await screen.findByRole('button', { name }))
/** A field of the sheet that is open: a tab behind it can have the same name. */
const field = async (label: string) => (await screen.findAllByLabelText(label)).at(-1)!
const tabs = () => screen.queryAllByRole('tab', { name: /^(German|French|English)$/ }).map((t) => (t.props.accessibilityState?.selected ? `[${t.props.accessibilityLabel}]` : t.props.accessibilityLabel))

/** The User switches on their other device, and this phone syncs. */
const switchElsewhere = (code: LanguageCode) =>
  act(async () => {
    // renderRouter stops the clock, and the later switch has to win.
    jest.advanceTimersByTime(1000)
    await phone.engine.syncNow()
    await other.engine.syncNow()
    setLearningLanguage(other.library, code)
    await other.engine.syncNow()
    await phone.engine.syncNow()
    expect(phone.library.get('kv', 'learningLanguage')).toEqual({ key: 'learningLanguage', value: code })
  })

it('switches the screens with tabs, whichever device it was made on', async () => {
  await open('/flashcards')
  expect(await screen.findByRole('button', { name: 'chien, hound' })).toBeTruthy()
  await switchElsewhere('de')
  expect(await screen.findByRole('button', { name: 'der Hund, dog' })).toBeTruthy()
  expect(button('chien, hound')).toBeNull()
  expect(tabs()).toEqual(['[German]', 'French', 'English'])
})

it('runs an open round to its end in its language, then shows the new one', async () => {
  await open('/flashcards')
  await press('Extra practice: all decks')
  await press('Start 1 question')
  expect(await screen.findByText('0 done · 1 left')).toBeTruthy()
  await switchElsewhere('de')
  expect(screen.getByText('0 done · 1 left')).toBeTruthy()
  expect(screen.getAllByText(/ · in French$/)).not.toHaveLength(0)
  await press('Show answer')
  // A new word comes back once before it is done, still in French.
  await press(/^I knew it, /)
  expect(await screen.findByText('1 done · 1 left', {}, { timeout: 3000 })).toBeTruthy()
  expect(screen.getAllByText(/ · in French$/)).not.toHaveLength(0)
  await press('Show answer')
  await press(/^Easy, /)
  expect(await screen.findByText('Perfect round', {}, { timeout: 3000 })).toBeTruthy()
  expect(phone.library.list<PracticeRun>('practiceRuns')).toMatchObject([{ language: 'fr' }])
  await press('End round')
  expect(await screen.findByRole('button', { name: 'der Hund, dog' })).toBeTruthy()
  expect(button('chien, hound')).toBeNull()
})

it('keeps an open card and its editor, with the unsaved text and only its own decks', async () => {
  await open(`/card/${chien.id}`)
  await press('Edit')
  await fireEvent.changeText(await screen.findByLabelText('French'), 'chienne')
  await switchElsewhere('de')
  expect(screen.getByLabelText('French').props.value).toBe('chienne')
  expect(screen.getByRole('button', { name: 'Deck: Animaux' })).toBeTruthy()
  await press('Save card')
  await waitFor(() => expect(phone.library.get<Card>('cards', chien.id)).toMatchObject({ german: 'chienne', deckId: chien.deckId }))
  expect(await screen.findByText('Animaux')).toBeTruthy()
})

it('saves a new card, story and question in the language their editor opened in', async () => {
  await open('/flashcards')
  await press('More')
  await press('New card')
  await fireEvent.changeText(await screen.findByLabelText('French'), 'chat')
  await switchElsewhere('de')
  await fireEvent.changeText(screen.getByLabelText('English'), 'cat')
  await press('Save card')
  await waitFor(() => expect(phone.library.list<Card>('cards').find((c) => c.german === 'chat')).toMatchObject({ deckId: chien.deckId }))
  await screen.unmount()

  setLearningLanguage(phone.library, 'fr')
  await open('/story/edit')
  await fireEvent.changeText(await screen.findByLabelText('Title'), 'Le chat')
  await switchElsewhere('en')
  await fireEvent.changeText(screen.getByLabelText(/^French text/), 'Le chat dort.')
  await press('Save story')
  await waitFor(() => expect(phone.library.list<Story>('stories').find((s) => s.title === 'Le chat')).toMatchObject({ language: 'fr' }))
  await screen.unmount()

  setLearningLanguage(phone.library, 'fr')
  await open('/more/questions')
  await press('New question')
  await fireEvent.changeText(await screen.findByLabelText('Question'), 'Où habites-tu ?')
  await switchElsewhere('de')
  expect(screen.getByLabelText('Question').props.value).toBe('Où habites-tu ?')
  await press('Save')
  await waitFor(() => expect(phone.library.list<Question>('questions').find((q) => q.question === 'Où habites-tu ?')).toMatchObject({ language: 'fr' }))
  // Back on the page behind the sheet, with its tabs: now it is German.
  expect(await screen.findByText('Arbeit')).toBeTruthy()
  expect(tabs()).toEqual(['[German]', 'French', 'English'])
})

it('adds a quick card and a deck from the open sheet to the language it opened in', async () => {
  await open('/flashcards')
  await press('More')
  await press('Quick add a card')
  await fireEvent.changeText(await field('French (with article if a noun)'), 'chat')
  await switchElsewhere('de')
  expect(screen.getByText(/^Goes into Animaux/)).toBeTruthy()
  await fireEvent.changeText(await field('English'), 'cat')
  await press('Add')
  await waitFor(() => expect(phone.library.list<Card>('cards').find((c) => c.german === 'chat')).toMatchObject({ deckId: chien.deckId }))
  await press('Done')
  expect(await screen.findByRole('button', { name: 'der Hund, dog' })).toBeTruthy()

  await switchElsewhere('fr')
  await press('More')
  await press('New deck')
  await fireEvent.changeText(await screen.findByLabelText('Name'), 'Verbes')
  await switchElsewhere('de')
  await press('Create deck')
  await waitFor(() => expect(phone.library.list<Deck>('decks').find((d) => d.name === 'Verbes')).toMatchObject({ language: 'fr' }))
})

it('keeps an open story and an open Sentence, and the words tapped in them', async () => {
  await open('/story/parc')
  await switchElsewhere('de')
  await press('chien')
  expect((await screen.findAllByRole('button', { name: 'Play French audio' })).length).toBeGreaterThan(0)
  expect(button('Open card')).toBeTruthy()
  await screen.unmount()

  setLearningLanguage(phone.library, 'fr')
  await open('/more/sentences')
  await press('sel')
  await fireEvent.changeText(await field('English'), 'salt')
  await switchElsewhere('de')
  expect((await field('English')).props.value).toBe('salt')
  await press('Close the word')
  expect(screen.getByText('sel')).toBeTruthy()
  // Its shown tab still switches: the User stays in French everywhere.
  expect(tabs()).toEqual(['German', '[French]', 'English'])
  await fireEvent.press(screen.getByRole('tab', { name: 'French' }))
  expect(phone.library.get('kv', 'learningLanguage')).toEqual({ key: 'learningLanguage', value: 'fr' })
  expect(screen.getByText('sel')).toBeTruthy()
})

it('practises questions to the end of the round', async () => {
  await open('/questions/practice')
  await fireEvent.changeText(await screen.findByLabelText('Your answer'), 'Je suis')
  await switchElsewhere('de')
  expect(screen.getByLabelText('Your answer').props.value).toBe('Je suis')
  expect(screen.getByText('Quel est ton métier ?')).toBeTruthy()
  await press('Skip')
  expect(await screen.findByText('Round done')).toBeTruthy()
})

it('opens a card of the other language in its own, from wherever it was linked', async () => {
  await open(`/card/${hund.id}`)
  expect(await screen.findByText('Tiere')).toBeTruthy()
  await press('Practise')
  expect(await screen.findByText(/ · in German$/)).toBeTruthy()
})

it('opens a day from Practice days in the language of its list', async () => {
  const log = { reviewId: 'r', direction: 'enToDe', rating: 3, prevState: 0, durationMs: 1000, day: '2026-12-01', reviewedAt: Date.parse('2026-12-01T10:00:00Z') }
  phone.library.put('reviewLogs', { ...log, id: 'l1', cardId: hund.id, deckId: hund.deckId })
  phone.library.put('reviewLogs', { ...log, id: 'l2', cardId: chien.id, deckId: chien.deckId })
  await open('/practice-days')
  await screen.findByRole('button', { name: /1 word$/ })
  await switchElsewhere('de')
  await press(/1 word$/)
  expect(await screen.findByRole('button', { name: 'Practise all 1' })).toBeTruthy()
  expect(button('chien, hound')).toBeTruthy()
  expect(button('der Hund, dog')).toBeNull()
})
