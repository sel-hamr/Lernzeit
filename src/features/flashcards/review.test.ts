// @vitest-environment jsdom
/* A round of Review in the browser: what a card shows, how the keys act on it, and when it comes back. */
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/db'
import { newReview, State } from '@lernzeit/core/srs'
import { DAY } from '@lernzeit/core/time'
import type { Card, CardReview, Deck, StoredFsrs } from '@lernzeit/core/types'
import { renderPage, type Screen } from '@/test/screen'
import ReviewPage from './ReviewPage'

let screen: Screen | undefined

const deck: Deck = { id: 'd', name: 'Words', language: 'de', newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 }
const dog: Card = { id: 'dog', deckId: 'd', type: 'word', german: 'Hund', gender: 'der', english: 'dog', exampleDe: 'Der Hund schläft.', exampleEn: 'The dog is asleep.', tags: [], createdAt: 1, updatedAt: 1 }

/** A card reviewed 10 days ago and due now. */
function known(card: Card, fsrs: Partial<StoredFsrs> = {}, direction: CardReview['direction'] = 'enToDe'): CardReview {
  const now = Date.now()
  const review = newReview(card, direction, now - 20 * DAY)
  const state = { ...review.fsrs, state: State.Review, stability: 10, difficulty: 5, reps: 4, last_review: now - 10 * DAY, due: now - 1000, ...fsrs }
  return { ...review, fsrs: state, due: state.due, state: state.state }
}

const PageAndPath = () => createElement('div', null, createElement(ReviewPage), createElement('i', null, useLocation().pathname))

async function open(reviews: CardReview[], path = '/') {
  await db.reviews.bulkPut(reviews)
  screen = await renderPage(createElement(PageAndPath), { viewer: 'admin', path })
  await screen.findText('Show answer')
  return screen
}
const text = () => screen!.container.textContent ?? ''
const rating = (name: string) => screen!.controls().find((c) => c.startsWith(name))
/** Shows the answer; a click right as a card comes up is lost, so it tries again. */
async function showAnswer(good = 'Good2') {
  await vi.waitFor(async () => {
    if (!rating(good)) await screen!.click('Show answerSpace')
    expect(rating(good)).toBeTruthy()
  })
}
const press = (key: string) => act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })))

beforeEach(async () => {
  await db.open()
  await db.decks.put(deck)
  await db.cards.put(dog)
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('Review', () => {
  it('opens with a card that was reviewed before, and says when each rating brings it back', async () => {
    await open([known(dog)])
    expect(text()).toContain('dog')
    await showAnswer()
    expect(rating('Good2')).toMatch(/^Good2\d+ days$/)
  })

  it('hides the answer again when the only card left comes straight back', async () => {
    await open([newReview(dog, 'enToDe', 1)])
    await showAnswer('I knew it2')
    await screen!.click(rating('I knew it2')!)
    await screen!.findText('1 done · 1 left')
    await screen!.findText('Show answer')
    expect(rating('Good2')).toBeUndefined()
    expect(rating('I knew it2')).toBeUndefined()
  })

  it('leaves the keys to an open dialog', async () => {
    await open([known(dog)], '/flashcards/review')
    await showAnswer()
    const dialog = document.createElement('dialog')
    dialog.open = true
    document.body.append(dialog)
    await press('Escape')
    await press('1')
    expect(text()).toContain('/flashcards/review')
    expect(await db.reviewLogs.count()).toBe(0)
    dialog.remove()
    await press('Escape')
    expect(text()).not.toContain('/flashcards/review')
  })

  it('leaves out a review whose card was deleted on another device', async () => {
    await open([known({ ...dog, id: 'gone' }), known(dog)])
    expect(text()).toContain('0 done · 1 left')
  })

  it('brings the new words of the deck it was opened for', async () => {
    const later: Deck = { ...deck, id: 'later', order: 1 }
    const words = [...Array(12).keys()].flatMap((i) => [{ ...dog, id: `d${i}`, createdAt: 2 }, { ...dog, id: `l${i}`, deckId: 'later', createdAt: 3 }])
    await db.decks.put(later)
    await db.cards.bulkPut(words)
    await open(words.map((c) => newReview(c, 'enToDe', 1)), '/flashcards/review?decks=later')
    expect(text()).toContain('0 done · 10 left')
  })
})

describe('the first meeting with a word', () => {
  it('says the word is new, and takes three answers, saved as Again, Good and Easy', async () => {
    const cat: Card = { ...dog, id: 'cat', german: 'Katze', gender: 'die', english: 'cat', createdAt: 2 }
    await db.cards.put(cat)
    await open([newReview(dog, 'enToDe', 1), newReview(cat, 'enToDe', 1)])
    expect(text()).toContain('New wordGuess, then look')
    await showAnswer('I knew it2')
    expect(rating('New to me1')).toBeTruthy()
    expect(rating('Too easy3')).toBeTruthy()
    expect(screen!.controls().some((c) => /^(Again|Hard|Good|Easy)/.test(c))).toBe(false)
    // There is no fourth answer.
    await press('4')
    expect(await db.reviewLogs.count()).toBe(0)
    await press('1')
    await screen!.findText('1 done')
    await showAnswer('I knew it2')
    await press('2')
    await screen!.findText('2 done')
    expect((await db.reviewLogs.toArray()).sort((a, b) => a.reviewedAt - b.reviewedAt).map((l) => [l.cardId, l.rating])).toEqual([['dog', 1], ['cat', 3]])
    // The first one is back in the round, no longer new, with the usual three.
    expect(text()).not.toContain('New word')
    await showAnswer()
    expect(rating('Easy3')).toBeTruthy()
  })

  it('is not said of the next Direction of a word met before', async () => {
    await db.decks.put({ ...deck, directions: { imageToDe: false, enToDe: true, deToEn: true } })
    await open([{ ...known(dog, {}, 'deToEn'), due: Date.now() + 5 * DAY }, newReview(dog, 'enToDe', 1)])
    expect(text()).toContain('0 done · 1 left')
    expect(text()).not.toContain('New word')
    await showAnswer()
  })

  it('is said again when the answer is undone', async () => {
    await open([newReview(dog, 'enToDe', 1)])
    await showAnswer('I knew it2')
    await press('1')
    await screen!.findText('1 done')
    await press('z')
    await screen!.findText('New word')
    expect(await db.reviewLogs.count()).toBe(0)
  })
})

describe('the end of a round', () => {
  it('lists the words rated Again or Hard, moves the focus there, and has one main button', async () => {
    await open([known(dog)])
    await showAnswer()
    await press('1')
    await screen!.findText('1 done')
    await showAnswer()
    await press('3')
    await screen!.findText('Review done')
    expect(text()).toContain('Look at these again')
    expect(screen!.controls()).toContain('Play German audio: der Hund')
    expect(document.activeElement?.textContent).toBe('Review done')
    await screen!.findText('Back to Today')
    expect(screen!.container.querySelectorAll('.bg-accent')).toHaveLength(1)
  })

  it('lists nothing after a round without mistakes', async () => {
    await open([known(dog)])
    await showAnswer()
    await press('2')
    await screen!.findText('Review done')
    expect(text()).not.toContain('Look at these again')
  })

  it('names the next step of the day', async () => {
    await db.stories.put({ id: 's', title: 'Im Park', language: 'de', text: 'Der Hund schläft.', createdAt: 1, updatedAt: 1 } as never)
    await open([known(dog)])
    await showAnswer()
    await press('2')
    await screen!.findText('Next: read a story')
  })
})

describe('more due than one round holds', () => {
  it('says how many wait after it, so the round and Today agree', async () => {
    const words = Array.from({ length: 34 }, (_, i) => ({ ...dog, id: `k${i}` }))
    await db.cards.bulkPut(words)
    await open(words.map((c) => known(c)))
    expect(text()).toContain('0 done · 30 left')
    expect(text()).toContain('4 more questions today after this round')
  })
})

describe('Extra practice', () => {
  it('asks only as many questions as were chosen', async () => {
    const words = Array.from({ length: 34 }, (_, i) => ({ ...dog, id: `k${i}` }))
    await db.cards.bulkPut(words)
    await open(words.map((c) => known(c)), '/flashcards/review?cards=all&size=20')
    expect(text()).toContain('0 done · 20 left')
  })
})

describe('a card that keeps slipping', () => {
  it('shows its example sentence with the answer, in every direction, and says so', async () => {
    await open([known(dog, { lapses: 8 }, 'deToEn')])
    expect(text()).not.toContain('Keeps slipping')
    await showAnswer()
    expect(text()).toContain('Keeps slipping')
    expect(text()).toContain('Der Hund schläft.')
    expect(text()).toContain('The dog is asleep.')
  })

  it('is not said of a card forgotten less often', async () => {
    await open([known(dog, { lapses: 7 }, 'deToEn')])
    await showAnswer()
    expect(text()).not.toContain('Keeps slipping')
    expect(text()).not.toContain('Der Hund schläft.')
  })
})
