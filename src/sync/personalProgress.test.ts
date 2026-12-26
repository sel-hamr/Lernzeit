/*
 * Two Users study from the same Library through the cloud: an Admin on browser `admin`, a Normal
 * user on browser `sam`. What each makes of a Library record, a Question's answer, a doc's and a
 * story's reading state and a Topic's Goal, is their own Progress, and neither sees the other's.
 */
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LernzeitDB } from '@/db/db'
import type { Doc, DocWithReading, Question, Story, StoryWithReading } from '@lernzeit/core/types'
import { DOC_ROOT } from '@lernzeit/core/docs'
import { signedIn } from '@/test/cloud'
import { createTestServer, type TestServer } from '@/test/syncServer'
import { readQuestions, saveMyAnswer } from '@/data/questions'
import { markDocOpened, readDocs, setDocPinned, setDocPosition, setDocStatus } from '@/data/docs'
import { markStoryOpened, markStoryRead, readStories } from '@/data/stories'
import { createTopic, readTopics, updateTopic } from '@/data/topics'
import { goalFor, uniformGoals } from '@lernzeit/core/goals'
import { setFetch } from './api'
import { syncNow } from './engine'
import { mergeIntoCloud } from './firstSignIn'

let server: TestServer
let admin: LernzeitDB
let sam: LernzeitDB
let counter = 0

/** Syncs `database` as the User who uses it. */
async function sync(database: LernzeitDB) {
  if (database === admin) server.signInAs('owner', 'admin')
  else server.signInAs('sam', 'normal')
  await syncNow(database)
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1_000)
  server = createTestServer()
  setFetch(server.fetch)
  admin = new LernzeitDB(`personal-admin-${counter}`)
  sam = new LernzeitDB(`personal-sam-${counter++}`)
  await Promise.all([signedIn(admin), signedIn(sam)])
})

afterEach(async () => {
  vi.useRealTimers()
  setFetch()
  await Promise.all([admin.delete(), sam.delete()])
})

describe('Question answers', () => {
  const question: Question = { id: 'q1', set: 'Sich vorstellen', question: 'Was ist dein Beruf?', tags: [], createdAt: 1, updatedAt: 1 }

  it('two Users answer the same Question, and each sees only their own answer', async () => {
    await admin.questions.put(question)
    await sync(admin)
    await sync(sam)

    vi.setSystemTime(2_000)
    await saveMyAnswer('q1', 'Ich bin Lehrerin.', admin)
    await saveMyAnswer('q1', 'Ich bin Koch.', sam)
    await sync(admin)
    await sync(sam)
    await sync(admin)

    expect((await readQuestions(admin)).map((q) => q.myAnswer)).toEqual(['Ich bin Lehrerin.'])
    expect((await readQuestions(sam)).map((q) => q.myAnswer)).toEqual(['Ich bin Koch.'])
    // Writing the answer is not a Library change, so the Normal user's push was taken.
    expect(await sam.outbox.count()).toBe(0)
  })
})

describe('doc reading state', () => {
  const doc: Doc = { id: 'doc1', folderId: DOC_ROOT, title: 'Lesetipps', body: 'Lies jeden Tag.', tags: [], createdAt: 1, updatedAt: 1 }
  const reading = (d: DocWithReading) => ({ status: d.status, pinned: d.pinned, position: d.position, openedAt: d.openedAt })

  it('two Users read the same doc, and each keeps their own status, pin, position and last opened time', async () => {
    await admin.docs.put(doc)
    await sync(admin)
    await sync(sam)

    vi.setSystemTime(2_000)
    await markDocOpened('doc1', admin)
    await setDocPinned('doc1', true, admin)
    await setDocPosition('doc1', 0.5, admin)
    vi.setSystemTime(3_000)
    await markDocOpened('doc1', sam)
    await setDocStatus('doc1', 'read', sam)
    await sync(admin)
    await sync(sam)
    await sync(admin)

    expect((await readDocs(admin)).map(reading)).toEqual([{ status: 'toRead', pinned: true, position: 0.5, openedAt: 2_000 }])
    expect((await readDocs(sam)).map(reading)).toEqual([{ status: 'read', pinned: false, position: undefined, openedAt: 3_000 }])
    expect(await sam.outbox.count()).toBe(0)
  })
})

describe('story reading state', () => {
  const story: Story = { id: 's1', title: 'Der Hund', text: 'Der Hund sieht eine Katze.', tags: [], createdAt: 1, updatedAt: 1 }
  const reading = (s: StoryWithReading) => ({ readCount: s.readCount, openedAt: s.openedAt })

  it('two Users read the same story, and each keeps their own read count and last opened time', async () => {
    await admin.stories.put(story)
    await sync(admin)
    await sync(sam)

    vi.setSystemTime(2_000)
    await markStoryOpened('s1', admin)
    await markStoryRead('s1', admin)
    await markStoryRead('s1', admin)
    vi.setSystemTime(3_000)
    await markStoryOpened('s1', sam)
    await sync(admin)
    await sync(sam)
    await sync(admin)

    expect((await readStories(admin)).map(reading)).toEqual([{ readCount: 2, openedAt: 2_000 }])
    expect((await readStories(sam)).map(reading)).toEqual([{ readCount: 0, openedAt: 3_000 }])
    expect(await sam.outbox.count()).toBe(0)
  })
})

describe('Topic goals', () => {
  const at = (day: string) => new Date(`${day}T12:00:00`).getTime()

  it('two Users set different Goals on the same Topic, and History judges each past day by the goal that applied then', async () => {
    vi.setSystemTime(at('2026-12-01'))
    const topic = await createTopic({ name: 'Deutsch', color: 'blue', goals: uniformGoals(30) }, admin)
    await sync(admin)
    await sync(sam)
    // A Normal user starts with no Goal of their own.
    expect((await readTopics(sam)).map((t) => t.goalMinutes)).toEqual([uniformGoals(0)])

    vi.setSystemTime(at('2026-12-02'))
    await updateTopic(topic.id, { goals: uniformGoals(60) }, sam)
    vi.setSystemTime(at('2026-12-03'))
    await updateTopic(topic.id, { goals: uniformGoals(45) }, admin)
    await sync(admin)
    await sync(sam)
    await sync(admin)

    const [mine] = await readTopics(admin)
    const [theirs] = await readTopics(sam)
    expect(mine).toMatchObject({ name: 'Deutsch', goalMinutes: uniformGoals(45) })
    expect(theirs).toMatchObject({ name: 'Deutsch', goalMinutes: uniformGoals(60) })
    const days = ['2026-12-01', '2026-12-02', '2026-12-03']
    expect(days.map((day) => goalFor(mine, day))).toEqual([30, 30, 45])
    expect(days.map((day) => goalFor(theirs, day))).toEqual([0, 60, 60])
    // The Normal user's Goal went up as their Progress; the Topic itself is unchanged.
    expect(await sam.outbox.count()).toBe(0)
  })
})

describe('a browser used on its own before', () => {
  /** The tables of the database version before Progress had tables of its own (version 10). */
  const VERSION_10 = {
    topics: 'id, order', sessions: 'id, topicId, date, start, runId', decks: 'id, order', cards: 'id, deckId, createdAt, type, *tags',
    reviews: 'id, cardId, deckId, due, state', reviewLogs: 'id, reviewId, cardId, deckId, reviewedAt, day', images: 'id',
    tasks: 'id, status, order, dueDate, topicId', kv: 'key', stories: 'id, createdAt', questions: 'id, set, createdAt',
    responses: 'id, questionId, at', clips: 'key, usedAt', drillStats: 'id, cardId, drill', grammarTopics: 'id, group, createdAt',
    exerciseStats: 'id, topicId', practiceRuns: 'id, start', docFolders: 'id, parentId', docs: 'id, folderId, openedAt, updatedAt, *tags',
    outbox: '[tbl+id]', meta: 'key',
  }
  const goals = uniformGoals(20)
  const history = [{ since: '2026-11-01', goals: uniformGoals(10) }, { since: '2026-11-20', goals }]

  /** A browser never signed in, as the version before kept the User's own state: on the records themselves. */
  async function oldBrowser(name: string) {
    const old = new Dexie(name)
    old.version(10).stores(VERSION_10)
    await old.open()
    await old.table('topics').put({ id: 'tLocal', name: 'Deutsch', color: 'sage', goalMinutes: goals, goalHistory: history, archived: false, order: 0, createdAt: 1 })
    await old.table('questions').put({ id: 'qLocal', set: 'Sich vorstellen', question: 'Wie heißt du?', myAnswer: 'Ich heiße Sam.', tags: [], createdAt: 1, updatedAt: 1 })
    await old.table('docs').put({ id: 'dLocal', folderId: DOC_ROOT, title: 'Tipps', body: 'Lies.', tags: [], status: 'read', pinned: true, position: 0.25, openedAt: 900, createdAt: 1, updatedAt: 1 })
    await old.table('stories').put({ id: 'sLocal', title: 'Der Hund', text: 'Der Hund bellt.', tags: [], readCount: 3, openedAt: 800, createdAt: 1, updatedAt: 1 })
    old.close()
    return new LernzeitDB(name)
  }

  it('keeps its answers, reading and Goals as before, and signing in brings them onto the cloud copies as the User’s own', async () => {
    // The Admin's Library holds the same Topic, Question, doc and story under the cloud's ids.
    await admin.topics.put({ id: 'tCloud', name: 'Deutsch', color: 'sage', archived: false, order: 0, createdAt: 1 })
    await admin.questions.put({ id: 'qCloud', set: 'Sich vorstellen', question: 'Wie heißt du?', tags: [], createdAt: 1, updatedAt: 1 })
    await admin.docs.put({ id: 'dCloud', folderId: DOC_ROOT, title: 'Tipps', body: 'Lies.', tags: [], createdAt: 1, updatedAt: 1 })
    await admin.stories.put({ id: 'sCloud', title: 'Der Hund', text: 'Der Hund bellt.', tags: [], createdAt: 1, updatedAt: 1 })
    await sync(admin)

    const name = `personal-old-${counter++}`
    const mine = await oldBrowser(name)
    try {
      // After the update, everything looks as it did.
      expect((await readQuestions(mine)).map((q) => q.myAnswer)).toEqual(['Ich heiße Sam.'])
      expect(await readTopics(mine)).toMatchObject([{ id: 'tLocal', goalMinutes: goals, goalHistory: history }])
      expect(await readDocs(mine)).toMatchObject([{ id: 'dLocal', status: 'read', pinned: true, position: 0.25, openedAt: 900 }])
      expect(await readStories(mine)).toMatchObject([{ id: 'sLocal', readCount: 3, openedAt: 800 }])

      // Sam signs in on it: the cloud's Library stays, and their own state follows each record onto the cloud's copy.
      server.signInAs('sam', 'normal')
      await mine.meta.put({ key: 'account', value: { email: 'sam@lernzeit.test', role: 'normal' } })
      await mergeIntoCloud(mine)
      expect((await readQuestions(mine)).map((q) => [q.id, q.myAnswer])).toEqual([['qCloud', 'Ich heiße Sam.']])
      expect(await readTopics(mine)).toMatchObject([{ id: 'tCloud', goalMinutes: goals, goalHistory: history }])
      expect(await readDocs(mine)).toMatchObject([{ id: 'dCloud', status: 'read', pinned: true, position: 0.25, openedAt: 900 }])
      expect(await readStories(mine)).toMatchObject([{ id: 'sCloud', readCount: 3, openedAt: 800 }])

      // None of it is the Admin's.
      await sync(admin)
      expect((await readQuestions(admin)).map((q) => q.myAnswer)).toEqual([undefined])
      expect((await readTopics(admin)).map((t) => t.goalMinutes)).toEqual([uniformGoals(0)])
    } finally {
      await mine.delete()
    }
  })
})
