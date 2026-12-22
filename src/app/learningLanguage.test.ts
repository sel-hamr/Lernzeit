// @vitest-environment jsdom
/*
 * The pages next to Flashcards that follow the User's current Learning language (docs/languages.md):
 * their tabs switch it, they show only its material, and a switch on another device interrupts
 * nothing that is open. Flashcards has its own test, src/features/flashcards/learningLanguage.test.ts.
 */
import 'fake-indexeddb/auto'
import { act, createElement, type ComponentType } from 'react'
import { Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/db'
import { getLearningLanguage, setLearningLanguage } from '@/data/learningLanguage'
import { LibraryPage } from '@/features/flashcards/LibraryPage'
import GrammarPage from '@/features/grammar/GrammarPage'
import TopicPracticePage from '@/features/grammar/PracticePage'
import GrammarReviewPage from '@/features/grammar/ReviewPage'
import TopicPage from '@/features/grammar/TopicPage'
import HistoryPage from '@/features/history/HistoryPage'
import QuestionPracticePage from '@/features/questions/PracticePage'
import QuestionsPage from '@/features/questions/QuestionsPage'
import SentencesPage from '@/features/sentences/SentencesPage'
import ReaderPage from '@/features/stories/ReaderPage'
import StoriesPage from '@/features/stories/StoriesPage'
import { TodayPage } from '@/features/today/TodayPage'
import { renderPage, type Screen, type Viewer } from '@/test/screen'
import type { LanguageCode } from '@lernzeit/core/languages'
import { newReview } from '@lernzeit/core/srs'
import { DAY, dateKey } from '@lernzeit/core/time'
import type { Card, Deck, ExerciseStat, GrammarTopic, PracticeRun, Question, ReviewLog, Sentence, Session, Story, Task, Topic } from '@lernzeit/core/types'

const deck = (id: string, name: string, language?: LanguageCode): Deck => ({
  id, name, language, newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: id.length, createdAt: 1,
})
const card = (deckId: string, german: string, english: string): Card => ({ id: german, deckId, type: 'word', german, english, tags: [], createdAt: 1, updatedAt: 1 })
const saved = { createdAt: 1, updatedAt: 1 }
const story = (id: string, title: string, text: string, language?: LanguageCode): Story => ({ id, language, title, text, tags: [], ...saved })
const question = (id: string, set: string, text: string, language?: LanguageCode): Question => ({ id, language, set, question: text, tags: [], ...saved })
const sentence = (id: string, german: string, language?: LanguageCode): Sentence => ({ id, language, german, translation: `${id} meaning`, grammar: [], words: [], ...saved })
/** A grammar topic with one exercise per sentence, each with its gap. */
const grammar = (id: string, title: string, sentences: string[], language?: LanguageCode): GrammarTopic => ({
  id, language, title, group: title, rule: `About ${title}.`, examples: [], exercises: sentences.map((text, i) => ({ id: `${id}-${i}`, text })), ...saved,
})
/** An exercise answered before, to review from `due`. */
const answered = (topicId: string, due: number): ExerciseStat => ({ id: `${topicId}-0`, topicId, right: 1, wrong: 0, score: 0, streak: 1, lastAt: 1, due })

const CARDS = [card('tiere', 'Hund', 'dog'), card('animaux', 'chien', 'dog')]

let screen: Screen | undefined

// Records from before there were several languages store none, and are German. English has nothing.
beforeEach(async () => {
  await db.open()
  await db.decks.bulkPut([deck('tiere', 'Tiere'), deck('animaux', 'Animaux', 'fr')])
  await db.cards.bulkPut(CARDS)
  await db.reviews.bulkPut(CARDS.map((c) => newReview(c, 'enToDe', 1)))
  await db.stories.bulkPut([story('park', 'Im Park', 'Der Hund spielt.'), story('parc', 'Au parc', 'Mon chien joue.', 'fr')])
  await db.questions.bulkPut([question('beruf', 'Arbeit', 'Was ist dein Beruf?'), question('metier', 'Travail', 'Quel est ton métier ?', 'fr'), question('ville', 'Travail', 'Où travailles-tu ?', 'fr')])
  await db.grammarTopics.bulkPut([grammar('dativ', 'Der Dativ', ['Ich helfe {{dem}} Mann.']), grammar('articles', 'Les articles', ['{{Le}} chat dort.', '{{La}} maison est grande.'], 'fr')])
  await db.sentences.bulkPut([sentence('salz', 'Gib mir das Salz.'), sentence('sel', 'Passe-moi le sel.', 'fr')])
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

const show = async (page: ComponentType, { path = '/', route, viewer = 'admin' }: { path?: string; route?: string; viewer?: Viewer } = {}) => {
  screen = await renderPage(createElement(page), { viewer, path, route })
  return screen
}
/** What a switch on the User's phone does to this page once it syncs, with the time a page needs to follow it. */
const switchElsewhere = (code: LanguageCode) =>
  act(async () => {
    await setLearningLanguage(code)
    await new Promise<void>((done) => setTimeout(done, 100))
  })
const text = () => screen!.container.textContent ?? ''
const field = (selector: string) => screen!.container.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)
const submit = (selector: string) => act(async () => field(selector)!.form!.requestSubmit())
/** The Learning language tabs, the open one marked. */
const tabs = () => [...screen!.container.querySelectorAll('[aria-label="Learning language"] [role="tab"]')].map((t) => (t.getAttribute('aria-selected') === 'true' ? `[${t.textContent}]` : t.textContent))

describe('Stories', () => {
  it('has the tabs and shows only the stories of the current language', async () => {
    const page = await show(StoriesPage)
    await page.findText('Im Park')
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    expect(text()).toContain('1 story')
    expect(text()).not.toContain('Au parc')

    await page.click('French')
    await page.findText('Au parc')
    expect(tabs()).toEqual(['German', '[French]', 'English'])
    expect(text()).not.toContain('Im Park')
    expect(await getLearningLanguage()).toBe('fr')

    await page.click('English')
    await page.findText('No English stories yet')
    expect(text()).not.toMatch(/Im Park|Au parc/)
    expect(page.controls()).toContain('Write a story')
  })

  it('saves a new story in the language its editor opened in, though another device switches meanwhile', async () => {
    await setLearningLanguage('en')
    const page = await show(StoriesPage)
    await page.findText('No English stories yet')
    await page.click('Write a story')
    await page.findText('English text')
    await page.fill('#story-title', 'In the park')
    await switchElsewhere('fr')
    await page.fill('#story-text', 'My dog plays.')
    expect(field('#story-title')?.value).toBe('In the park')
    expect(text()).toContain('Arabic translation')
    await submit('#story-title')
    await vi.waitFor(async () => expect(await db.stories.count()).toBe(3))
    expect((await db.stories.toArray()).find((s) => s.title === 'In the park')).toMatchObject({ language: 'en' })
  })

  it('keeps an open story and its words in its own language, without tabs', async () => {
    await setLearningLanguage('fr')
    const page = await show(ReaderPage, { path: '/stories/parc', route: '/stories/:storyId' })
    await page.findText('Au parc')
    expect(tabs()).toEqual([])
    await switchElsewhere('de')
    await page.click('chien')
    await page.findText('Open card')
    expect(page.controls()).toContain('Play French audio')
  })

  it('opens the card of a word in the language of the story', async () => {
    const App = () =>
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/stories/:storyId', element: createElement(ReaderPage) }),
        createElement(Route, { path: '/flashcards', element: createElement(LibraryPage) }),
      )
    const page = await show(App, { path: '/stories/parc' })
    await page.findText('Au parc')
    await page.click('chien')
    await page.findText('Open card')
    await page.click('Open card')
    // The User goes to French with the card: German Flashcards could not show it.
    await page.findText('Practice directions')
    expect(tabs()).toEqual(['German', '[French]', 'English'])
    expect(page.controls()).toContain('Practise card')
  })
})

describe('Questions', () => {
  it('has the tabs and shows only the questions and sets of the current language', async () => {
    const page = await show(QuestionsPage)
    await page.findText('Arbeit')
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    expect(text()).toContain('1 question')
    expect(text()).not.toContain('Travail')

    await page.click('French')
    await page.findText('Travail')
    expect(text()).toContain('2 questions')
    expect(text()).not.toContain('Arbeit')

    await page.click('English')
    await page.findText('No English questions yet')
    expect(page.controls()).toContain('Write a question')
  })

  it('opens a set in one language only, also when both have one of that name', async () => {
    await db.questions.bulkPut([question('de-own', 'Mine', 'Wie geht es dir?'), question('fr-own', 'Mine', 'Comment vas-tu ?', 'fr')])
    await db.questions.bulkDelete(['beruf', 'metier', 'ville'])
    const page = await show(QuestionsPage)
    await page.findText('Mine')
    await page.click('Show questions')
    await page.findText('Wie geht es dir?')
    await switchElsewhere('fr')
    expect(page.controls()).toContain('Show questions')
    expect(text()).not.toContain('Comment vas-tu ?')
  })

  it('saves a new question in the language its editor opened in, though another device switches meanwhile', async () => {
    await setLearningLanguage('fr')
    const page = await show(QuestionsPage)
    await page.findText('Travail')
    await page.click('New question')
    await page.fill('#question-text', 'Où habites-tu ?')
    await switchElsewhere('en')
    expect(field('#question-text')?.value).toBe('Où habites-tu ?')
    // The sets it offers are French too.
    expect([...page.container.querySelectorAll('datalist option')].map((o) => o.getAttribute('value'))).toEqual(['Travail'])
    await submit('#question-text')
    await vi.waitFor(async () => expect(await db.questions.count()).toBe(4))
    expect((await db.questions.toArray()).find((q) => q.question === 'Où habites-tu ?')).toMatchObject({ language: 'fr' })
  })

  it('practises only the current language, to the end of the round when another device switches', async () => {
    await setLearningLanguage('fr')
    const page = await show(QuestionPracticePage)
    await page.findText('1 of 2')
    await page.fill('textarea', 'Je suis')
    await switchElsewhere('de')
    expect(field('textarea')?.value).toBe('Je suis')
    await page.click('Skip')
    await page.findText('2 of 2')
    await page.click('Skip')
    await page.findText('Practice complete')
    expect(tabs()).toEqual([])
  })

  it('names the Meaning language on the button that shows a meaning', async () => {
    await db.questions.put({ ...question('job', 'Work', 'What do you do?', 'en'), english: 'ماذا تعمل؟' })
    await setLearningLanguage('en')
    const page = await show(QuestionPracticePage)
    await page.findText('What do you do?')
    await page.click('Arabic')
    await page.findText('ماذا تعمل؟')
    expect(page.controls()).not.toContain('English')
  })
})

describe('Grammar', () => {
  it('has the tabs and shows only the topics of the current language', async () => {
    const page = await show(GrammarPage)
    await page.findText('Der Dativ')
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    expect(text()).toContain('0 of 1 topic mastered')
    expect(text()).not.toContain('Les articles')

    await page.click('French')
    await page.findText('Les articles')
    expect(text()).not.toContain('Der Dativ')

    await page.click('English')
    await page.findText('No English grammar topics yet')
    expect(page.controls()).toContain('Write a topic')
  })

  it('says when the next exercise of the current language is due, not of another', async () => {
    await db.exerciseStats.bulkPut([answered('dativ', Date.now() + 10 * DAY), answered('articles', Date.now() + 2 * DAY)])
    const page = await show(GrammarPage)
    await page.findText('The next one is due in 10 days.')
  })

  it('saves a new topic in the language its editor opened in, though another device switches meanwhile', async () => {
    await setLearningLanguage('en')
    const page = await show(GrammarPage)
    await page.findText('No English grammar topics yet')
    await page.click('Write a topic')
    await page.fill('#topic-title', 'The articles')
    await switchElsewhere('fr')
    expect(field('#topic-title')?.value).toBe('The articles')
    expect(text()).toContain('One per line: English = Arabic.')
    await submit('#topic-title')
    await vi.waitFor(async () => expect(await db.grammarTopics.count()).toBe(3))
    expect((await db.grammarTopics.toArray()).find((t) => t.title === 'The articles')).toMatchObject({ language: 'en' })
  })

  it('keeps an open topic in its own language, with the words of its cards', async () => {
    await db.grammarTopics.put({ ...grammar('present', 'Le présent', [], 'fr'), drill: { kind: 'verbs', tense: 'present' } })
    await db.cards.bulkPut([
      { ...card('animaux', 'aller', 'to go'), conjugation: { present: 'vais, vas, va, allons, allez, vont' } },
      { ...card('tiere', 'gehen', 'to go'), conjugation: { present: 'gehe, gehst, geht, gehen, geht, gehen' } },
    ])
    const page = await show(TopicPage, { path: '/grammar/present', route: '/grammar/:topicId' })
    await page.findText('vais, vas, va, allons, allez, vont')
    expect(text()).not.toContain('gehst')
    expect(tabs()).toEqual([])
    expect(page.container.querySelector('h1')?.lang).toBe('fr-FR')
  })

  it('practises a topic to the end of the round when another device switches', async () => {
    await setLearningLanguage('fr')
    const page = await show(TopicPracticePage, { path: '/grammar/articles/practice', route: '/grammar/:topicId/practice' })
    await page.findText('1 / 2')
    await page.fill('input', 'L')
    await switchElsewhere('de')
    expect(field('input')?.value).toBe('L')
    expect(field('input')?.lang).toBe('fr-FR')
  })

  it('reviews only what is due in the current language, though another device switches meanwhile', async () => {
    await db.exerciseStats.bulkPut([answered('dativ', 1), answered('articles', 1)])
    await setLearningLanguage('fr')
    const page = await show(GrammarReviewPage)
    await page.findText('1 / 1')
    await page.findText('chat dort')
    await switchElsewhere('de')
    expect(text()).toContain('chat dort')
  })
})

describe('Sentences', () => {
  it('does not say that Claude saves French or English Sentences yet', async () => {
    await setLearningLanguage('en')
    const page = await show(SentencesPage)
    await page.findText('No English sentences yet')
    await page.findText('Claude saves only German sentences so far.')
    expect(text()).not.toContain('Give Claude a')
  })

  it('has the tabs and shows only the Sentences of the current language', async () => {
    const page = await show(SentencesPage, { viewer: 'normal' })
    await page.findText('Gib mir das Salz.')
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    expect(text()).toContain('1 of 1')

    await page.click('French')
    await page.findText('Passe-moi le sel.')
    expect(tabs()).toEqual(['German', '[French]', 'English'])
    expect(text()).not.toContain('Salz')
    expect(page.controls()).toContain('Play the French sentence')
    expect(await getLearningLanguage()).toBe('fr')

    await page.click('English')
    await page.findText('No English sentences yet')
    expect(page.controls()).toContain('Add with Claude')
  })

  it('names the language it searches', async () => {
    await setLearningLanguage('en')
    await db.sentences.put(sentence('salt', 'Pass me the salt.', 'en'))
    const page = await show(SentencesPage)
    await page.findText('Pass me the salt.')
    await page.fill('[aria-label="Search sentences"]', 'sugar')
    await page.findText('Search looks in the English and the translation.')
  })

  it('keeps the open Sentence, and the word being added from it, when another device switches', async () => {
    const page = await show(SentencesPage)
    await page.findText('Gib mir das Salz.')
    await page.click('Salz')
    await page.findText('Add it to a deck')
    await page.fill('input[placeholder="Meaning"]', 'salt')
    await switchElsewhere('fr')
    expect(field('input[placeholder="Meaning"]')?.value).toBe('salt')
    expect(text()).toContain('Gib mir das Salz.')
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    // The tab shown still switches: the User stays in German everywhere.
    await page.click('German')
    await vi.waitFor(async () => expect(await getLearningLanguage()).toBe('de'))
    expect(field('input[placeholder="Meaning"]')?.value).toBe('salt')
    await switchElsewhere('fr')
    // The page the User goes to next is in the new language, and so is this one when they come back.
    page.unmount()
    const again = await show(SentencesPage)
    await again.findText('Passe-moi le sel.')
  })
})

describe('Today and History', () => {
  const today = dateKey()
  const run = (id: string, deckId: string, reviewed: number, language?: LanguageCode): PracticeRun => ({
    id, language, kind: 'all', start: 1, end: 2, activeMs: reviewed * 60_000, reviewed, correct: reviewed, directions: ['enToDe'], decks: { [deckId]: { ms: reviewed * 60_000, reviewed, correct: reviewed } }, day: today,
  })
  const log = (deckId: string, cardId: string): ReviewLog => ({ id: cardId, reviewId: `${cardId}:enToDe`, cardId, deckId, direction: 'enToDe', rating: 3, prevState: 0, reviewedAt: 1, durationMs: 1, day: today })
  const mathe: Topic = { id: 'mathe', name: 'Mathe', color: 'sage', archived: false, order: 0, createdAt: 1 }
  const session: Session = { id: 's', topicId: 'mathe', start: Date.now() - 60_000, end: Date.now(), minutes: 25, date: today, source: 'timer', note: 'Chapter 3' }
  const task: Task = { id: 't', title: 'Buy a notebook', status: 'todo', priority: 'medium', order: 0, dueDate: today, createdAt: 1 }
  /** The boxes that show `heading`, as text. */
  const box = (heading: string) => [...screen!.container.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent === heading)?.textContent
  const before = (first: string, second: string) => expect(text().indexOf(first)).toBeLessThan(text().indexOf(second))

  beforeEach(async () => {
    await db.practiceRuns.bulkPut([run('alt', 'tiere', 3), run('fr', 'animaux', 1, 'fr')])
    await db.reviewLogs.bulkPut([log('tiere', 'Hund'), log('animaux', 'chien')])
    await db.topics.put(mathe)
    await db.goals.put({ id: 'mathe', goalMinutes: { mon: 60, tue: 60, wed: 60, thu: 60, fri: 60, sat: 60, sun: 60 }, goalHistory: [], updatedAt: 1 })
    await db.sessions.put(session)
    await db.tasks.put(task)
  })

  it('Today has the tabs above the word of the day and the practice, which name and follow the language', async () => {
    const page = await show(TodayPage)
    await page.findText('Hund')
    await page.findText('German flashcards practised · 3 cards')
    // Not at the top of the page: the goals come first, and stay as they are.
    before('Daily goals', 'GermanFrenchEnglish')
    before('GermanFrenchEnglish', 'Word of the day')
    before('GermanFrenchEnglish', 'flashcards practised')

    await page.click('French')
    await page.findText('chien')
    await page.findText('French flashcards practised · 1 card')
    expect(text()).not.toContain('Hund')

    await page.click('English')
    await page.findText('English flashcards practised · 0 cards')
    await page.findText('Add flashcards and a learned word will show up here every day.')
    expect(text()).not.toMatch(/Hund|chien/)
  })

  it('Today shows the same goals, sessions, streak and tasks in every language', async () => {
    const page = await show(TodayPage)
    await Promise.all(['Chapter 3', 'Buy a notebook', 'Mathe streak'].map(page.findText))
    const same = () => [box('Daily goals'), box("Today's sessions"), box('To do today'), text().match(/0:25 h.*?h today/)?.[0], text().match(/\d+ days?Mathe streak/)?.[0]]
    const german = same()
    expect(german.every(Boolean)).toBe(true)
    await page.click('English')
    await page.findText('English flashcards practised')
    expect(same()).toEqual(german)
  })

  it('History has the tabs on the Flashcards box only, which names and follows the language', async () => {
    const page = await show(HistoryPage)
    await page.findText('German flashcards')
    await page.findText('1 review today · 1 in the last 30 days')
    expect(tabs()).toEqual(['[German]', 'French', 'English'])
    expect(box('German flashcards')).toContain('GermanFrenchEnglish')
    expect(box('German flashcards')).toContain('3 minpractised, 30 days')
    await page.findText('Hit 0 of')
    const same = () => ['Your week', 'Daily goals', 'Last 16 weeks'].map(box)
    const german = same()
    expect(german.every(Boolean)).toBe(true)

    await page.click('French')
    await page.findText('French flashcards')
    expect(box('French flashcards')).toContain('1 minpractised, 30 days')
    expect(same()).toEqual(german)
    await page.click('English')
    await page.findText('0 reviews today · 0 in the last 30 days')
  })
})

describe('study time', () => {
  afterEach(() => vi.useRealTimers())

  it.each([['Questions', QuestionPracticePage, '/questions/practice', '1 of 2'], ['grammar', GrammarReviewPage, '/grammar/review', 'chat dort'], ['Sentences', SentencesPage, '/sentences', 'Passe-moi']] as const)(
    'on %s goes to the Topic of the first Deck that has one, whatever its language',
    async (_name, Page, path, ready) => {
      const topic = { archived: false, color: 'sage' as const, createdAt: 1 }
      await db.topics.bulkPut([{ ...topic, id: 't-fr', name: 'French', order: 0 }, { ...topic, id: 't-de', name: 'German', order: 1 }])
      await db.decks.bulkPut([{ ...deck('tiere', 'Tiere'), order: 0, topicId: 't-de' }, { ...deck('animaux', 'Animaux', 'fr'), order: 1, topicId: 't-fr' }])
      await db.exerciseStats.put(answered('articles', 1))
      await setLearningLanguage('fr')
      const start = new Date(2026, 9, 14, 12).getTime()
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(start)
      const page = await show(Page, { path })
      await page.findText(ready)
      // The Decks and Topics are read a moment after the page shows.
      await act(() => new Promise<void>((done) => setTimeout(done, 50)))
      vi.setSystemTime(start + 90_000)
      page.unmount()
      screen = undefined
      await vi.waitFor(async () => expect(await db.sessions.toArray()).toMatchObject([{ topicId: 't-de', minutes: 1.5 }]))
    },
  )
})
