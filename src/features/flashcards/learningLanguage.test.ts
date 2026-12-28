// @vitest-environment jsdom
/*
 * Flashcards follows the User's current Learning language (docs/languages.md): its tabs switch it, and
 * its decks, cards, rounds and Practice days are only ever the ones of that language.
 */
import 'fake-indexeddb/auto'
import { act, createElement, type ComponentType } from 'react'
import { Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/db'
import { getLearningLanguage, setLearningLanguage } from '@/data/learningLanguage'
import type { LanguageCode } from '@lernzeit/core/languages'
import { newReview } from '@lernzeit/core/srs'
import { formatPracticeDay } from '@lernzeit/core/practiceDays'
import { dateKey, formatLongDate } from '@lernzeit/core/time'
import type { Card, Deck, PracticeRun, ReviewLog } from '@lernzeit/core/types'
import { renderPage, type Screen, type Viewer } from '@/test/screen'
import { SearchBox } from '@/app/layout/Search'
import { useUI } from '@/app/ui'
import HistoryPage from '@/features/history/HistoryPage'
import { LibraryPage } from './LibraryPage'
import PracticeDayPage from './PracticeDayPage'
import PracticeDaysPage from './PracticeDaysPage'
import ReviewPage from './ReviewPage'

const deck = (id: string, name: string, language?: LanguageCode): Deck => ({
  id, name, language, newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: id.length, createdAt: 1,
})
const card = (deckId: string, german: string, english: string): Card => ({ id: german, deckId, type: 'word', german, english, tags: [], createdAt: 1, updatedAt: 1 })

const CARDS = [card('tiere', 'Hund', 'dog'), card('tiere', 'Katze', 'cat'), card('animaux', 'le chien', 'dog'), card('animaux', 'le loup', 'wolf')]

let screen: Screen | undefined

beforeEach(async () => {
  await db.open()
  // A deck from before there were several languages: it stores none, and is German.
  await db.decks.bulkPut([deck('tiere', 'Tiere'), deck('animaux', 'Animaux', 'fr')])
  await db.cards.bulkPut(CARDS)
  await db.reviews.bulkPut(CARDS.map((c) => newReview(c, 'enToDe', 1)))
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

const show = async (page: ComponentType, path = '/', viewer: Viewer = 'admin') => {
  screen = await renderPage(createElement(page), { viewer, path })
  return screen
}
/** What a switch on the User's phone does to this page once it syncs. */
const switchElsewhere = (code: LanguageCode) => act(async () => setLearningLanguage(code))
const text = () => screen!.container.textContent ?? ''
/** The Learning language tabs, the open one marked. */
const tabs = () => [...screen!.container.querySelectorAll('[aria-label="Learning language"] [role="tab"]')].map((t) => (t.getAttribute('aria-selected') === 'true' ? `[${t.textContent}]` : t.textContent))

describe('the Learning language tabs', () => {
  it('switch Flashcards to the decks and cards of the other language, and save the switch', async () => {
    const page = await show(LibraryPage)
    await page.findText('Hund')
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    expect(text()).toContain('2 cards in 1 deck')
    expect(text()).toContain('Tiere')
    expect(text()).not.toContain('chien')

    await page.click('French')
    await page.findText('le chien')
    expect(tabs()).toEqual(['German', '[French]', 'English'])
    expect(text()).toContain('Animaux')
    expect(text()).not.toMatch(/Hund|Katze|Tiere/)
    expect(await getLearningLanguage()).toBe('fr')
  })

  it('close the open deck, its filter and the picked cards', async () => {
    const page = await show(LibraryPage, '/?deck=tiere&card=Hund')
    await page.findText('Practise deck')
    await page.fill('[aria-label="Filter cards"]', 'Hund')
    await page.click('Select')
    await page.click('French')
    await page.findText('le chien')
    expect(page.controls()).toContain('Practise')
    expect(page.controls()).not.toContain('Practise deck')
    expect(page.container.querySelector('[aria-label="Picked cards"]')).toBeNull()
    // Going back does not open it again.
    await page.click('German')
    await page.findText('Katze')
    expect(page.controls()).not.toContain('Practise deck')
  })

  it('leave an open card and the round being chosen alone when another device switches', async () => {
    const Pages = () => createElement(useLocation().pathname === '/flashcards/review' ? ReviewPage : LibraryPage)
    const page = await show(Pages, '/?deck=tiere&card=Hund')
    await page.findText('Practise card')
    await switchElsewhere('fr')
    await page.findText('le chien')
    expect(tabs()).toEqual(['German', '[French]', 'English'])
    expect(page.controls()).toContain('Practise card')
    expect(page.controls()).toContain('Play German audio')
    expect(text()).toContain('English → German')

    await switchElsewhere('de')
    await page.findText('Practise deck')
    await page.click('Practise deck')
    await switchElsewhere('fr')
    await page.findText('Practise Tiere')
    expect(text()).toContain('English → German')
    await page.findText('Practise 2 questions')
    await page.click('Practise 2 questions')
    // The round is in the language it was chosen in.
    await page.findText('0 done · 2 left')
    expect(text()).toContain('English → German')
  })

  it('open a language with no material, which says so and shows no other material', async () => {
    const page = await show(LibraryPage)
    await page.findText('Hund')
    await page.click('English')
    await page.findText('No English decks yet')
    expect(tabs()).toEqual(['German', 'French', '[English]'])
    expect(text()).toContain('0 cards in 0 decks')
    expect(text()).not.toMatch(/Hund|chien/)
    expect(page.controls()).toContain('Add card')
  })

  it('offer a Normal user every language too, but not to add to an empty one', async () => {
    const page = await show(LibraryPage, '/', 'normal')
    await page.findText('Hund')
    await page.click('English')
    await page.findText('No English decks yet')
    expect(page.controls()).not.toContain('Add card')
  })
})

describe('adding to a Learning language', () => {
  it('makes the first deck and its card in the current one', async () => {
    await setLearningLanguage('en')
    const page = await show(LibraryPage)
    await page.findText('No English decks yet')
    await page.click('Add card')
    // An English card has its meaning in Arabic.
    await page.findText('Example sentence (Arabic)')
    await page.fill('#card-english', 'كلب')
    await page.fill('#card-german', 'dog')
    await act(async () => page.container.querySelector<HTMLFormElement>('form:has(#card-english)')!.requestSubmit())
    await vi.waitFor(async () => expect(await db.cards.count()).toBe(CARDS.length + 1))
    const added = (await db.cards.toArray()).find((c) => c.german === 'dog')!
    expect(await db.decks.get(added.deckId)).toMatchObject({ name: 'English words', language: 'en' })
  })

  it('offers a card only the decks of its own language, in an editor that stays when another device switches', async () => {
    await db.decks.put(deck('mots', 'Mots', 'fr'))
    const EditDog = () => {
      const { openCardEditor } = useUI()
      return createElement('button', { onClick: () => openCardEditor({ cardId: 'le chien' }) }, 'Edit the dog')
    }
    const page = await show(EditDog)
    await page.click('Edit the dog')
    await page.findText('Example sentence (French)')
    const offered = () => [...page.container.querySelectorAll('select[aria-label="Deck"] option')].map((o) => o.textContent)
    // The decks come a moment after the card.
    await vi.waitFor(() => expect(offered()).toEqual(['Mots', 'Animaux', 'New deck…']))

    await page.fill('#card-ex-de', 'Le chien dort.')
    await switchElsewhere('en')
    expect(offered()).toEqual(['Mots', 'Animaux', 'New deck…'])
    expect(page.container.querySelector<HTMLInputElement>('#card-ex-de')?.value).toBe('Le chien dort.')
  })
})

describe('a round', () => {
  const answer = async (page: Screen) => {
    // A click right as the card comes up is lost: the page still hides the answer of each new card.
    await vi.waitFor(async () => {
      if (!page.controls().includes('Good3')) await page.click('Show answerSpace')
      expect(page.controls()).toContain('Good3')
    })
    await page.click('Good3')
  }

  it('asks only cards of the current language, saves it on the practice run, and is not interrupted when another device switches', async () => {
    await setLearningLanguage('fr')
    const page = await show(ReviewPage)
    await page.findText('English → French')
    await answer(page)
    await vi.waitFor(async () => expect(await db.practiceRuns.count()).toBe(1))
    await switchElsewhere('de')
    expect(text()).toContain('English → French')
    await answer(page)
    await vi.waitFor(async () => expect((await db.practiceRuns.toArray())[0].reviewed).toBe(2))
    expect(await db.practiceRuns.toArray()).toMatchObject([{ language: 'fr', decks: { animaux: { reviewed: 2 } } }])
    expect((await db.reviewLogs.toArray()).map((l) => l.deckId)).toEqual(['animaux', 'animaux'])
  })

  it('has nothing to ask in a language without cards, and says which', async () => {
    await setLearningLanguage('en')
    const page = await show(ReviewPage)
    await page.findText('No English cards yet')
  })
})

describe('what follows the switch', () => {
  const log = (deckId: string, cardId: string): ReviewLog => ({ id: cardId, reviewId: `${cardId}:enToDe`, cardId, deckId, direction: 'enToDe', rating: 3, prevState: 0, reviewedAt: 1, durationMs: 1, day: '2026-10-14' })
  const run = (id: string, deckId: string, language?: LanguageCode): PracticeRun => ({
    id, language, kind: 'all', start: 1, end: 2, activeMs: 60_000, reviewed: 1, correct: 1, directions: ['enToDe'], decks: { [deckId]: { ms: 60_000, reviewed: 1, correct: 1 } }, day: '2026-10-14',
  })

  it('is Practice days, with the words of one language', async () => {
    await db.reviewLogs.bulkPut([log('tiere', 'Hund'), log('animaux', 'le chien'), log('animaux', 'le loup')])
    await setLearningLanguage('fr')
    const page = await show(PracticeDaysPage)
    await page.findText('2 words over 1 day')
    expect(text()).toContain('le chien')
    expect(text()).not.toContain('Hund')
    page.unmount()
    await setLearningLanguage('en')
    await (await show(PracticeDaysPage)).findText('No English practice days yet')
  })

  it('but not while Practice days are open: they have no tabs, and neither the day nor its round switches', async () => {
    await db.reviewLogs.bulkPut([log('tiere', 'Hund'), log('animaux', 'le chien')])
    const Pages = () =>
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/flashcards/days', element: createElement(PracticeDaysPage) }),
        createElement(Route, { path: '/flashcards/days/:day', element: createElement(PracticeDayPage) }),
        createElement(Route, { path: '/flashcards/review', element: createElement(ReviewPage) }),
      )
    const page = await show(Pages, '/flashcards/days')
    await page.findText('1 word over 1 day')
    await switchElsewhere('fr')
    expect(text()).toContain('Hund')
    expect(text()).not.toContain('le chien')

    // The day opened from there, and its round, are still in German.
    await page.click(`${formatPracticeDay('2026-10-14', dateKey())}${formatLongDate('2026-10-14')}`)
    await page.findText('Practise all 1')
    expect(text()).toContain('Hund')
    expect(text()).not.toContain('le chien')
    await page.click('Practise all 1')
    await page.findText('English → German')
  })

  it('is Practice history', async () => {
    // A run from before there were several languages stores none, and is German.
    await db.practiceRuns.bulkPut([run('old', 'tiere'), run('neu', 'tiere', 'de'), run('fr', 'animaux', 'fr')])
    const page = await show(LibraryPage)
    await page.click('Practice history')
    await page.findText('2Sessions')
    expect(text()).toContain('English → German')
    // It is open, so another device's switch leaves it alone.
    await switchElsewhere('fr')
    await page.findText('le chien')
    expect(text()).toContain('2Sessions')
    page.unmount()

    const french = await show(LibraryPage)
    await french.click('Practice history')
    await french.findText('1Session')
    expect(text()).toContain('English → French')
    french.unmount()

    await setLearningLanguage('en')
    const english = await show(LibraryPage)
    await english.click('Practice history')
    await english.findText('No English practice yet')
  })

  it('is the ratings in History, by the card and not by the deck it was in then', async () => {
    await db.reviewLogs.put({ ...log('deleted since', 'le chien'), day: dateKey() })
    await setLearningLanguage('fr')
    const page = await show(HistoryPage)
    await page.findText('1 review today · 1 in the last 30 days')
    await switchElsewhere('de')
    await page.findText('0 reviews today · 0 in the last 30 days')
  })

  it('is the search for cards', async () => {
    const page = await show(SearchBox)
    await act(async () => page.container.querySelector<HTMLInputElement>('input')!.focus())
    await page.fill('input', 'dog')
    await page.findText('Hund')
    expect(text()).not.toContain('chien')
    await switchElsewhere('fr')
    await page.findText('le chien')
    expect(text()).not.toContain('Hund')
  })
})

describe('labels', () => {
  it('name the two languages of the card', async () => {
    await db.decks.put(deck('animals', 'Animals', 'en'))
    await db.cards.put(card('animals', 'dog', 'كلب'))
    await db.reviews.put(newReview(card('animals', 'dog', 'كلب'), 'enToDe', 1))
    await setLearningLanguage('en')
    const page = await show(LibraryPage)
    await page.findText('dog')
    await page.click('Practise')
    await page.findText('Arabic → English')
    expect(text()).not.toContain('→ German')
  })
})
