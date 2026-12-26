// @vitest-environment jsdom
/*
 * The web screens follow the signed-in User's role: a Normal user reaches no control that adds,
 * edits, deletes, moves or imports Library items, and still practises, answers, reads, times and
 * plans; an Admin, and local-only use, see everything.
 */
import 'fake-indexeddb/auto'
import { createElement, type ComponentType } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/db'
import type { Card, Deck, Doc, DocFolder, GrammarTopic, Question, Story, Topic, TopicGoal } from '@lernzeit/core/types'
import { uniformGoals } from '@lernzeit/core/goals'
import { dateKey } from '@lernzeit/core/time'
import { reviewChanges } from '@lernzeit/core/cardPack'
import { renderPage, type Screen, type Viewer } from '@/test/screen'
import { LibraryPage } from '@/features/flashcards/LibraryPage'
import { AppShell } from '@/app/layout/AppShell'
import ReviewPage from '@/features/flashcards/ReviewPage'
import StoriesPage from '@/features/stories/StoriesPage'
import ReaderPage from '@/features/stories/ReaderPage'
import QuestionsPage from '@/features/questions/QuestionsPage'
import QuestionPracticePage from '@/features/questions/PracticePage'
import GrammarPage from '@/features/grammar/GrammarPage'
import GrammarTopicPage from '@/features/grammar/TopicPage'
import DocsRoutes from '@/features/docs/DocsRoutes'
import SettingsPage from '@/features/settings/SettingsPage'
import { TodayPage } from '@/features/today/TodayPage'
import { LoginPage } from '@/features/login/LoginPage'
import { MergeScreen } from '@/features/login/MergeScreen'
import { finishMerge, getMergeProgress } from '@/sync/account'
import { setFetch } from '@/sync/api'
import { setSyncStatus } from '@/sync/status'
import { createTestServer } from '@/test/syncServer'

const topic: Topic = { id: 't1', name: 'Deutsch', color: 'blue', archived: false, order: 0, createdAt: 1 }
const goal: TopicGoal = { id: 't1', goalMinutes: uniformGoals(30), goalHistory: [], updatedAt: 1 }
const deck: Deck = { id: 'd1', name: 'Tiere', topicId: 't1', newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: true }, order: 0, createdAt: 1 }
const story: Story = { id: 's1', title: 'Der Hund', text: 'Der Hund sieht eine Katze.', tags: [], createdAt: 1, updatedAt: 1 }
const question: Question = { id: 'q1', set: 'Sich vorstellen', question: 'Wie heißt du?', tags: [], createdAt: 1, updatedAt: 1 }
const grammar: GrammarTopic = { id: 'g1', title: 'Der Dativ', group: 'Cases', rule: 'Nach mit kommt der Dativ.', examples: [], exercises: [], createdAt: 1, updatedAt: 1 }
const folder: DocFolder = { id: 'f1', name: 'Notizen', parentId: 'root', createdAt: 1, updatedAt: 1 }
const doc: Doc = { id: 'doc1', folderId: 'f1', title: 'Lesetipps', body: 'Lies jeden Tag.', tags: [], createdAt: 1, updatedAt: 1 }
const card: Card = { id: 'c1', deckId: 'd1', type: 'word', english: 'dog', german: 'Hund', tags: [], createdAt: 1, updatedAt: 1 }

let screen: Screen | undefined

beforeEach(async () => {
  await db.open()
  await db.topics.put(topic)
  await db.goals.put(goal)
  await db.decks.put(deck)
  await db.cards.put(card)
  await db.reviews.bulkPut(reviewChanges(card, deck, [], 1).add)
  await db.stories.put(story)
  await db.questions.put(question)
  await db.grammarTopics.put(grammar)
  await db.docFolders.put(folder)
  await db.docs.put(doc)
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

const show = async (page: ComponentType, viewer: Viewer, path = '/', route = '*') => {
  screen = await renderPage(createElement(page), { viewer, path, route })
  return screen
}

describe('Flashcards', () => {
  const EDITS = ['Import cards', 'Add card', 'New deck', 'Deck settings', 'Edit card']

  it('offers a Normal user practice, but no adding, editing or importing', async () => {
    const page = await show(LibraryPage, 'normal', '/?deck=d1&card=c1')
    await page.findText('Hund')
    expect(page.controls()).toEqual(expect.arrayContaining(['Extra practice', 'Practise card', 'Pick cards', 'Practice history']))
    for (const edit of EDITS) expect(page.controls()).not.toContain(edit)
  })

  it('offers an Admin and local-only use everything', async () => {
    for (const viewer of ['admin', 'local'] as const) {
      const page = await show(LibraryPage, viewer, '/?deck=d1&card=c1')
      await page.findText('Hund')
      expect(page.controls()).toEqual(expect.arrayContaining(['Import cards', 'Add card', 'Deck settings', 'Edit card', 'Extra practice']))
      page.unmount()
      screen = undefined
    }
  })
})

describe('practising flashcards', () => {
  it('lets a Normal user practise and rate, with no Edit card', async () => {
    const page = await show(ReviewPage, 'normal', '/flashcards/review')
    await page.findText('Tiere')
    expect(page.controls()).toContain('Speaking speed')
    expect(page.controls()).not.toContain('Edit card')
    expect(page.controls()).not.toContain('Speed and edit')
  })

  it('lets an Admin edit the card being practised', async () => {
    const page = await show(ReviewPage, 'admin', '/flashcards/review')
    await page.findText('Tiere')
    expect(page.controls()).toEqual(expect.arrayContaining(['Edit card', 'Speed and edit']))
  })
})

describe('Stories', () => {
  it('lets a Normal user read, with no writing, editing or AI stories', async () => {
    const list = await show(StoriesPage, 'normal')
    await list.findText('Der Hund')
    for (const edit of ['Write with AI', 'New story', 'Starter stories']) expect(list.controls()).not.toContain(edit)
    list.unmount()

    const reader = await show(ReaderPage, 'normal', '/stories/s1', '/stories/:storyId')
    await reader.findText('Katze')
    expect(reader.controls()).toContain('Mark as read')
    expect(reader.controls()).not.toContain('Edit')
    // A word not in the decks yet can be looked up, not added as a card.
    await reader.click('Katze')
    await reader.findText('Not in your decks yet')
    expect(reader.controls()).toContain('Look it up on LEO')
    expect(reader.controls()).not.toContain('Add card')
  })

  it('lets an Admin write, edit and add words as cards', async () => {
    const list = await show(StoriesPage, 'admin')
    await list.findText('Der Hund')
    expect(list.controls()).toEqual(expect.arrayContaining(['Write with AI', 'New story']))
    list.unmount()

    const reader = await show(ReaderPage, 'admin', '/stories/s1', '/stories/:storyId')
    await reader.findText('Katze')
    expect(reader.controls()).toContain('Edit')
    await reader.click('Katze')
    await reader.findText('Not in your decks yet')
    expect(reader.controls()).toContain('Add card')
  })
})

describe('Questions', () => {
  it('lets a Normal user practise and write their own answer, with no writing or editing questions', async () => {
    const list = await show(QuestionsPage, 'normal')
    await list.findText('Sich vorstellen')
    expect(list.controls()).toContain('Answer 1 question')
    for (const edit of ['New question', 'Starter questions', 'Add a question to Sich vorstellen']) expect(list.controls()).not.toContain(edit)
    await list.click('Show questions')
    await list.findText('Wie heißt du?')
    // A question opens to write the User's own answer only, not to edit the question.
    await list.click(list.controls().find((name) => name.includes('Wie heißt du?'))!)
    expect(list.container.querySelector('#answer-mine')).not.toBeNull()
    expect(list.container.querySelector('#question-text')).toBeNull()
    list.unmount()

    const practice = await show(QuestionPracticePage, 'normal')
    await practice.findText('Wie heißt du?')
    expect(practice.controls()).toContain('Play the question')
    expect(practice.controls()).not.toContain('Edit question')
    await practice.click('Show answer')
    await practice.click('Write your answer')
    await practice.fill('#answer-mine', 'Ich heiße Sam.')
    await practice.click('Save answer')
    // The answer is the User's own Progress; the shared question is left as it was.
    await vi.waitFor(async () => expect(await db.answers.get('q1')).toMatchObject({ text: 'Ich heiße Sam.' }))
    expect(await db.questions.get('q1')).toEqual(question)
    await practice.findText('Ich heiße Sam.')
  })

  it('lets an Admin write and edit questions', async () => {
    const list = await show(QuestionsPage, 'admin')
    await list.findText('Sich vorstellen')
    expect(list.controls()).toEqual(expect.arrayContaining(['New question', 'Add a question to Sich vorstellen']))
    list.unmount()

    const practice = await show(QuestionPracticePage, 'admin')
    await practice.findText('Wie heißt du?')
    expect(practice.controls()).toContain('Edit question')
  })
})

describe('Grammar', () => {
  it('lets a Normal user read and practise topics, with no writing or editing them', async () => {
    const list = await show(GrammarPage, 'normal')
    await list.findText('Der Dativ')
    for (const edit of ['New topic', 'Starter topics']) expect(list.controls()).not.toContain(edit)
    list.unmount()

    const topic = await show(GrammarTopicPage, 'normal', '/grammar/g1', '/grammar/:topicId')
    await topic.findText('Nach mit kommt der Dativ.')
    expect(topic.controls()).toContain('Practise')
    expect(topic.controls()).not.toContain('Edit')
  })

  it('lets an Admin write and edit topics', async () => {
    const list = await show(GrammarPage, 'admin')
    await list.findText('Der Dativ')
    expect(list.controls()).toContain('New topic')
    list.unmount()

    const topic = await show(GrammarTopicPage, 'admin', '/grammar/g1', '/grammar/:topicId')
    await topic.findText('Nach mit kommt der Dativ.')
    expect(topic.controls()).toContain('Edit')
  })
})

describe('Docs', () => {
  const FOLDER_EDITS = ['New folder', 'New doc', 'Rename folder', 'Move folder', 'Delete folder']
  const DOC_EDITS = ['Move doc', 'Delete doc', 'Edit']

  it('lets a Normal user read docs and keep their place, with no writing, moving or deleting', async () => {
    const folderPage = await show(DocsRoutes, 'normal', '/docs/folder/f1', '/docs/*')
    await folderPage.findText('Lesetipps')
    for (const edit of FOLDER_EDITS) expect(folderPage.controls()).not.toContain(edit)
    folderPage.unmount()

    const reader = await show(DocsRoutes, 'normal', '/docs/doc1', '/docs/*')
    await reader.findText('Lies jeden Tag.')
    expect(reader.controls()).toEqual(expect.arrayContaining(['Mark as read', 'Pin', 'Copy text']))
    for (const edit of DOC_EDITS) expect(reader.controls()).not.toContain(edit)
    reader.unmount()

    // The new-doc address leads back to the docs.
    const newDoc = await show(DocsRoutes, 'normal', '/docs/new', '/docs/*')
    await newDoc.findText('Notizen')
    expect(newDoc.controls()).not.toContain('Save')
  })

  it('lets an Admin write, move and delete docs and folders', async () => {
    const folderPage = await show(DocsRoutes, 'admin', '/docs/folder/f1', '/docs/*')
    await folderPage.findText('Lesetipps')
    expect(folderPage.controls()).toEqual(expect.arrayContaining(FOLDER_EDITS))
    folderPage.unmount()

    const reader = await show(DocsRoutes, 'admin', '/docs/doc1', '/docs/*')
    await reader.findText('Lies jeden Tag.')
    expect(reader.controls()).toEqual(expect.arrayContaining(DOC_EDITS))
  })
})

describe('Settings', () => {
  it('lets a Normal user set their daily goals, with no adding, editing or importing topics, decks or starter content', async () => {
    const page = await show(SettingsPage, 'normal')
    await page.findText('Deutsch')
    await page.findText('Tiere')
    for (const edit of ['Add topic', 'New deck', 'Import', 'Add a level']) expect(page.controls()).not.toContain(edit)
    // The deck is listed, not a button that opens its settings.
    expect(page.controls().some((name) => name.startsWith('Tiere'))).toBe(false)
    // The topic opens to change its goal only.
    await page.click(page.controls().find((name) => name.startsWith('Deutsch'))!)
    await page.findText('Every day')
    expect(page.container.querySelector('#topic-name')).toBeNull()
    for (const edit of ['Archive', 'Delete topic']) expect(page.controls()).not.toContain(edit)
    // Saving keeps the goal as the User's own Goal, and leaves the shared topic as it was.
    await page.click('Save')
    await vi.waitFor(async () => expect((await db.goals.get('t1'))?.goalHistory).toEqual([{ since: dateKey(), goals: uniformGoals(30) }]))
    expect(await db.topics.get('t1')).toEqual(topic)
  })

  it('lets an Admin add and edit topics and decks', async () => {
    const page = await show(SettingsPage, 'admin')
    await page.findText('Tiere')
    await page.findText('Deutsch')
    expect(page.controls()).toEqual(expect.arrayContaining(['Add topic', 'New deck', 'Import']))
    await page.click(page.controls().find((name) => name.startsWith('Deutsch'))!)
    await page.findText('Every day')
    expect(page.container.querySelector('#topic-name')).not.toBeNull()
    expect(page.controls()).toEqual(expect.arrayContaining(['Archive', 'Delete topic']))
  })
})

describe('the sync state in Settings', () => {
  afterEach(() => setSyncStatus({ state: 'idle' }))

  it('says to update an app that is too old, and that nothing is lost', async () => {
    setSyncStatus({ state: 'updateNeeded' })
    const page = await show(SettingsPage, 'normal')
    await page.findText('Update needed')
    await page.findText('Update Lernzeit to keep syncing. Your changes are safe on this device.')
  })
})

describe('the sign-in page', () => {
  /** Signed in on this browser, with its library not in the cloud yet: only then does a merge run. */
  const signedInNotMerged = () => db.meta.put({ key: 'account', value: { email: 'someone@lernzeit.test', merged: false, role: 'admin' } })

  it('invites you to carry on learning, whatever the language', async () => {
    const page = await show(LoginPage, 'local')
    await page.findText('Sign in to carry on learning.')
  })

  it('gives way to the app’s frame while the library loads, and says when the session ended', async () => {
    const server = createTestServer()
    let answer = () => {}
    const held = new Promise<void>((done) => (answer = done))
    setFetch(async (...args) => {
      await held
      return server.fetch(...args)
    })
    await signedInNotMerged()
    try {
      const page = await show(MergeScreen, 'admin')
      await page.findText('Getting your library ready…')
      await page.findText('Reading your cloud library')
      expect(page.container.querySelector('#login-email')).toBeNull()
      page.unmount()
      setSyncStatus({ state: 'signedOut' })
      await (await show(LoginPage, 'local')).findText('Your session has ended.')
    } finally {
      answer()
      await vi.waitFor(() => expect(getMergeProgress().state).not.toBe('running'))
      finishMerge()
      setSyncStatus({ state: 'idle' })
      setFetch()
    }
  })

  it('lets an app that is too old to join the cloud open on its own data', async () => {
    const server = createTestServer()
    server.updateNeeded = true
    setFetch(server.fetch)
    await signedInNotMerged()
    try {
      const page = await show(MergeScreen, 'admin')
      await page.findText('Update Lernzeit to keep syncing. Your changes are safe on this device.')
      await page.findText('Update needed')
      await page.click('Use offline for now')
      expect(getMergeProgress().state).toBe('offline')
    } finally {
      finishMerge()
      setSyncStatus({ state: 'idle' })
      setFetch()
    }
  })
})

describe('the starter', () => {
  // The cloud Library has the starter from the start (`npm run cloud:owner`), so the apps never offer it.
  const OFFERS = ['Starter stories', 'Starter questions', 'Starter topics', 'Add a level']
  const EMPTY_OFFERS = ['Add starter stories', 'Add starter questions', 'Add starter topics']

  const offersOn = async (viewer: Viewer) => {
    const offered: string[] = []
    for (const [page, text] of [[StoriesPage, 'Der Hund'], [QuestionsPage, 'Sich vorstellen'], [GrammarPage, 'Der Dativ'], [SettingsPage, 'Tiere']] as const) {
      const shown = await show(page, viewer)
      await shown.findText(text)
      offered.push(...shown.controls().filter((name) => OFFERS.includes(name)))
      shown.unmount()
      screen = undefined
    }
    return offered
  }

  const emptyOffersOn = async (viewer: Viewer) => {
    const offered: string[] = []
    for (const [page, text] of [[StoriesPage, 'No German stories yet'], [QuestionsPage, 'No German questions yet'], [GrammarPage, 'No German grammar topics yet']] as const) {
      const shown = await show(page, viewer)
      await shown.findText(text)
      offered.push(...shown.controls().filter((name) => EMPTY_OFFERS.includes(name)))
      shown.unmount()
      screen = undefined
    }
    return offered
  }

  const emptyLibrary = () => Promise.all([db.stories.clear(), db.questions.clear(), db.grammarTopics.clear()])

  it('is offered to nobody, signed in or not', async () => {
    const viewers = ['admin', 'normal', 'local'] as const
    for (const viewer of viewers) expect(await offersOn(viewer), viewer).toEqual([])
    await emptyLibrary()
    for (const viewer of viewers) expect(await emptyOffersOn(viewer), viewer).toEqual([])
  })
})

describe('Today', () => {
  it('lets a Normal user time, log and plan, with no Add card', async () => {
    const page = await show(TodayPage, 'normal')
    await page.findText('Deutsch')
    expect(page.controls()).toEqual(expect.arrayContaining(['Start timer']))
    expect(page.controls()).not.toContain('Add card')
  })

  it('offers an Admin Add card', async () => {
    const page = await show(TodayPage, 'admin')
    await page.findText('Deutsch')
    expect(page.controls()).toContain('Add card')
  })
})

describe('the app shell', () => {
  const Shell = () => createElement(AppShell, null, 'Today')

  it('offers a Normal user no quick add card', async () => {
    const page = await show(Shell, 'normal')
    await page.findText('Flashcards')
    expect(page.controls()).toContain('Settings')
    expect(page.controls()).not.toContain('Quick add card')
  })

  it('offers an Admin the quick add', async () => {
    const page = await show(Shell, 'admin')
    await page.findText('Flashcards')
    expect(page.controls()).toContain('Quick add card')
  })
})
