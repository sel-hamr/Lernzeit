/*
 * Two Users study from the same Library through the cloud, as on the web
 * (src/sync/personalProgress.test.ts): the Admin on one phone, a Normal user on another. What each
 * makes of a Library record, a Question's answer, a doc's and a story's reading state and a Topic's
 * Goal, is their own Progress, and neither sees the other's.
 */
import { DOC_ROOT } from '@lernzeit/core/docs'
import { goalFor, uniformGoals } from '@lernzeit/core/goals'
import { createTopic, readTopics, updateTopic } from '../../src/data/topics'
import type { Doc, DocWithReading, Question, Story, StoryWithReading } from '@lernzeit/core/types'
import { markStoryOpened, markStoryRead, readStories, readStory } from '../../src/stories/data'
import { markDocOpened, readDoc, readDocs, setDocPinned, setDocPosition, setDocStatus } from '../../src/docs/data'
import { readQuestions, saveMyAnswer } from '../../src/questions/data'
import { nodeSqliteAdapter } from '../store/nodeSqlite'
import { createCloud, createPhone, type Cloud, type Phone } from './phone'

/** The Admin's phone and a Normal user's, both synced once. */
async function twoUsers(cloud: Cloud): Promise<{ admin: Phone; sam: Phone }> {
  const admin = createPhone(cloud, { user: { id: 'owner', role: 'admin' } })
  const sam = createPhone(cloud, { user: { id: 'sam', role: 'normal' } })
  await admin.engine.syncNow()
  await sam.engine.syncNow()
  return { admin, sam }
}

/** Each phone syncs, the Admin once more, so both hold everything the other pushed. */
async function syncBoth(admin: Phone, sam: Phone) {
  await admin.engine.syncNow()
  await sam.engine.syncNow()
  await admin.engine.syncNow()
}

describe('Question answers', () => {
  const question: Question = { id: 'q1', set: 'Sich vorstellen', question: 'Was ist dein Beruf?', tags: [], createdAt: 1, updatedAt: 1 }

  it('two Users answer the same Question, and each sees only their own answer', async () => {
    const cloud = createCloud()
    const { admin, sam } = await twoUsers(cloud)
    admin.library.put('questions', question)
    await syncBoth(admin, sam)

    saveMyAnswer(admin.library, 'q1', 'Ich bin Lehrerin.')
    saveMyAnswer(sam.library, 'q1', 'Ich bin Koch.')
    await syncBoth(admin, sam)

    expect(readQuestions(admin.library).map((q) => q.myAnswer)).toEqual(['Ich bin Lehrerin.'])
    expect(readQuestions(sam.library).map((q) => q.myAnswer)).toEqual(['Ich bin Koch.'])
    // Writing the answer is not a Library change, so the Normal user's push was taken.
    expect(sam.library.outbox()).toEqual([])
  })
})

describe('doc reading state', () => {
  const doc: Doc = { id: 'doc1', folderId: DOC_ROOT, title: 'Lesetipps', body: 'Lies jeden Tag.', tags: [], createdAt: 1, updatedAt: 1 }
  const reading = (d: DocWithReading) => ({ status: d.status, pinned: d.pinned, position: d.position, openedAt: d.openedAt })

  it('two Users read the same doc, and each keeps their own status, pin, position and last opened time', async () => {
    const cloud = createCloud()
    const { admin, sam } = await twoUsers(cloud)
    admin.library.put('docs', doc)
    await syncBoth(admin, sam)

    markDocOpened(admin.library, 'doc1', 2_000)
    setDocPinned(admin.library, 'doc1', true)
    setDocPosition(admin.library, 'doc1', 0.5)
    markDocOpened(sam.library, 'doc1', 3_000)
    setDocStatus(sam.library, 'doc1', 'read')
    await syncBoth(admin, sam)

    expect(readDocs(admin.library).map(reading)).toEqual([{ status: 'toRead', pinned: true, position: 0.5, openedAt: 2_000 }])
    expect(readDocs(sam.library).map(reading)).toEqual([{ status: 'read', pinned: false, position: undefined, openedAt: 3_000 }])
    expect(sam.library.outbox()).toEqual([])
    // The doc itself was not edited.
    expect(readDoc(admin.library, 'doc1')?.updatedAt).toBe(1)
  })
})

describe('story reading state', () => {
  const story: Story = { id: 's1', title: 'Der Hund', text: 'Der Hund sieht eine Katze.', tags: [], createdAt: 1, updatedAt: 1 }
  const reading = (s: StoryWithReading) => ({ readCount: s.readCount, openedAt: s.openedAt })

  it('two Users read the same story, and each keeps their own read count and last opened time', async () => {
    const cloud = createCloud()
    const { admin, sam } = await twoUsers(cloud)
    admin.library.put('stories', story)
    await syncBoth(admin, sam)

    markStoryOpened(admin.library, 's1', 2_000)
    markStoryRead(admin.library, 's1')
    markStoryRead(admin.library, 's1')
    markStoryOpened(sam.library, 's1', 3_000)
    await syncBoth(admin, sam)

    expect(readStories(admin.library).map(reading)).toEqual([{ readCount: 2, openedAt: 2_000 }])
    expect(readStories(sam.library).map(reading)).toEqual([{ readCount: 0, openedAt: 3_000 }])
    expect(sam.library.outbox()).toEqual([])
    expect(readStory(admin.library, 's1')?.updatedAt).toBe(1)
  })
})

describe('Topic goals', () => {
  it('two Users set different Goals on the same Topic, and History judges each past day by the goal that applied then', async () => {
    const cloud = createCloud()
    const { admin, sam } = await twoUsers(cloud)
    const topic = createTopic(admin.library, { name: 'Deutsch', color: 'blue', goals: uniformGoals(30) }, '2026-12-01')
    await syncBoth(admin, sam)
    // A Normal user starts with no Goal of their own.
    expect(readTopics(sam.library).map((t) => t.goalMinutes)).toEqual([uniformGoals(0)])

    updateTopic(sam.library, topic.id, { goals: uniformGoals(60) }, '2026-12-02')
    updateTopic(admin.library, topic.id, { goals: uniformGoals(45) }, '2026-12-03')
    await syncBoth(admin, sam)

    const [mine] = readTopics(admin.library)
    const [theirs] = readTopics(sam.library)
    expect(mine).toMatchObject({ name: 'Deutsch', goalMinutes: uniformGoals(45) })
    expect(theirs).toMatchObject({ name: 'Deutsch', goalMinutes: uniformGoals(60) })
    const days = ['2026-12-01', '2026-12-02', '2026-12-03']
    expect(days.map((day) => goalFor(mine, day))).toEqual([30, 30, 45])
    expect(days.map((day) => goalFor(theirs, day))).toEqual([0, 60, 60])
    // The Normal user's Goal went up as their Progress; the Topic itself is unchanged.
    expect(sam.library.outbox()).toEqual([])
    expect(cloud.data('topics', topic.id)).toEqual(topic)
  })
})

describe('a phone used on its own before', () => {
  const goals = uniformGoals(20)
  const history = [{ since: '2026-11-01', goals: uniformGoals(10) }, { since: '2026-11-20', goals }]

  /** A phone never signed in, on the database version before Progress had tables of its own (2): its own state on the records themselves. */
  function oldDatabase() {
    const sql = nodeSqliteAdapter()
    const row = (tbl: string, data: object) => sql.run('INSERT INTO records (tbl, id, data, updated_at) VALUES (?, ?, ?, 1)', [tbl, (data as { id: string }).id, JSON.stringify(data)])
    sql.exec(`
      CREATE TABLE records (tbl TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (tbl, id));
      CREATE TABLE outbox (tbl TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, stuck TEXT, PRIMARY KEY (tbl, id)) WITHOUT ROWID;
      CREATE TABLE meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE images (id TEXT PRIMARY KEY NOT NULL, path TEXT NOT NULL, type TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, fit TEXT NOT NULL) WITHOUT ROWID;
      PRAGMA user_version = 2;
    `)
    row('topics', { id: 'tLocal', name: 'Deutsch', color: 'sage', goalMinutes: goals, goalHistory: history, archived: false, order: 0, createdAt: 1 })
    row('questions', { id: 'qLocal', set: 'Sich vorstellen', question: 'Wie heißt du?', myAnswer: 'Ich heiße Sam.', tags: [], createdAt: 1, updatedAt: 1 })
    row('docs', { id: 'dLocal', folderId: DOC_ROOT, title: 'Tipps', body: 'Lies.', tags: [], status: 'read', pinned: true, position: 0.25, openedAt: 900, createdAt: 1, updatedAt: 1 })
    row('stories', { id: 'sLocal', title: 'Der Hund', text: 'Der Hund bellt.', tags: [], readCount: 3, openedAt: 800, createdAt: 1, updatedAt: 1 })
    return sql
  }

  it('keeps its answers, reading and Goals as before, and signing in brings them onto the cloud copies as the User’s own', async () => {
    const cloud = createCloud()
    const admin = createPhone(cloud, { user: { id: 'owner', role: 'admin' } })
    await admin.engine.syncNow()
    // The Admin's Library holds the same Topic, Question, doc and story under the cloud's ids.
    admin.library.put('topics', { id: 'tCloud', name: 'Deutsch', color: 'sage', archived: false, order: 0, createdAt: 1 })
    admin.library.put('questions', { id: 'qCloud', set: 'Sich vorstellen', question: 'Wie heißt du?', tags: [], createdAt: 1, updatedAt: 1 })
    admin.library.put('docs', { id: 'dCloud', folderId: DOC_ROOT, title: 'Tipps', body: 'Lies.', tags: [], createdAt: 1, updatedAt: 1 })
    admin.library.put('stories', { id: 'sCloud', title: 'Der Hund', text: 'Der Hund bellt.', tags: [], createdAt: 1, updatedAt: 1 })
    await admin.engine.syncNow()

    // After the update, everything looks as it did.
    const mine = createPhone(cloud, { sql: oldDatabase(), token: null })
    expect(readQuestions(mine.library).map((q) => q.myAnswer)).toEqual(['Ich heiße Sam.'])
    expect(readTopics(mine.library)).toMatchObject([{ id: 'tLocal', goalMinutes: goals, goalHistory: history }])
    expect(readDocs(mine.library)).toMatchObject([{ id: 'dLocal', status: 'read', pinned: true, position: 0.25, openedAt: 900 }])
    expect(readStories(mine.library)).toMatchObject([{ id: 'sLocal', readCount: 3, openedAt: 800 }])

    // Sam signs in on it: the cloud's Library stays, and their own state follows each record onto the cloud's copy.
    const signedIn = createPhone(cloud, { sql: mine.sql, user: { id: 'sam', role: 'normal' } })
    await signedIn.engine.syncNow()
    expect(readQuestions(signedIn.library).map((q) => [q.id, q.myAnswer])).toEqual([['qCloud', 'Ich heiße Sam.']])
    expect(readTopics(signedIn.library)).toMatchObject([{ id: 'tCloud', goalMinutes: goals, goalHistory: history }])
    expect(readDocs(signedIn.library)).toMatchObject([{ id: 'dCloud', status: 'read', pinned: true, position: 0.25, openedAt: 900 }])
    expect(readStories(signedIn.library)).toMatchObject([{ id: 'sCloud', readCount: 3, openedAt: 800 }])

    // None of it is the Admin's.
    await admin.engine.syncNow()
    expect(readQuestions(admin.library).map((q) => q.myAnswer)).toEqual([undefined])
    expect(readTopics(admin.library).map((t) => t.goalMinutes)).toEqual([uniformGoals(0)])
  })
})
