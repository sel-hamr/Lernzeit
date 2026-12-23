import { beforeEach, describe, expect, it } from 'vitest'
import type { Library } from '../fold'
import type { ExerciseStat, GrammarTopic, QuestionResponse, Session, Story, StoryReading, Task } from '../types'
import { expectCode, makeStore, NOW, seedLibrary } from './fixture.test-utils'
import { runAction } from './index'

const DAY = 24 * 60 * 60 * 1000

const story = (id: string, title: string, text: string, extra: Partial<Story> = {}): Story => ({
  id, title, text, tags: [], createdAt: 1, updatedAt: 1, ...extra,
})

const note = { word: 'Kaffee', sentence: 'Lena trinkt Kaffee.', baseForm: 'Kaffee', gender: 'der' as const, partOfSpeech: 'noun', translation: 'coffee' }

const topic: GrammarTopic = {
  id: 'g-dativ',
  title: 'Der Dativ',
  english: 'The dative case',
  group: 'Cases',
  level: 'A2',
  summary: 'To whom?',
  rule: 'helfen takes the dative.',
  examples: [{ de: 'Ich helfe dem Mann.', en: 'I help the man.' }],
  exercises: [
    { id: 'e-1', text: 'Ich helfe {{dem|den|der}} Mann.', why: 'helfen takes the dative.' },
    { id: 'e-2', text: 'Du {{gibst}} mir das Buch.' },
  ],
  createdAt: 1,
  updatedAt: 1,
}

const session = (id: string, topicId: string, date: string, minutes: number, source: Session['source'] = 'timer'): Session => ({
  id, topicId, date, minutes, source, start: Date.parse(`${date}T08:00:00+02:00`), end: Date.parse(`${date}T08:00:00+02:00`) + minutes * 60_000,
})

const task = (id: string, title: string, status: Task['status'], order: number, extra: Partial<Task> = {}): Task => ({
  id, title, status, order, priority: 'medium', createdAt: NOW - DAY, ...extra,
})

function seed(): Library {
  const base = seedLibrary() as unknown as Record<string, unknown[]>
  return {
    ...base,
    stories: [
      story('s-old', 'Im Café', 'Lena trinkt Kaffee.\n\nSie ist müde.', { createdAt: NOW - 2 * DAY, level: 'A1', topicId: 'german', translation: 'Lena drinks coffee.\n\nShe is tired.', words: [note] }),
      story('s-new', 'Am Bahnhof', 'Der Zug kommt spät.', { createdAt: NOW - DAY, level: 'A2', tags: ['ai'] }),
      story('s-twin-1', 'Twin', 'Eins.', { createdAt: 5 }),
      story('s-twin-2', 'Twin', 'Zwei.', { createdAt: 6 }),
    ],
    // The User's own reading of a story is their Progress.
    storyReading: [{ id: 's-old', readCount: 2, openedAt: NOW - DAY, updatedAt: NOW - DAY }] satisfies StoryReading[],
    responses: [
      { id: 'r-1', questionId: 'q-1', text: 'Ich heisse Sam.', at: NOW - 2 * DAY },
      { id: 'r-2', questionId: 'q-1', text: 'Ich heiße Sam.', at: NOW - DAY },
    ] satisfies QuestionResponse[],
    grammarTopics: [topic],
    exerciseStats: [{ id: 'e-1', topicId: 'g-dativ', right: 1, wrong: 4, score: 3, streak: 0, lastAt: NOW, due: NOW }] satisfies ExerciseStat[],
    tasks: [
      task('t-done', 'Old exam', 'done', 0, { doneAt: NOW - DAY }),
      task('t-todo-2', 'Second', 'todo', 1, { topicId: 'german' }),
      task('t-todo-1', 'First', 'todo', -1, { dueDate: '2026-10-20', priority: 'high' }),
      task('t-back', 'Some day', 'backlog', 0, { description: 'Maybe' }),
    ],
    sessions: [
      session('x-1', 'german', '2026-10-15', 30),
      session('x-2', 'german', '2026-10-14', 5.25, 'flashcards'),
      session('x-3', 'ai', '2026-10-14', 45),
      session('x-4', 'german', '2026-10-01', 60),
    ],
  } as unknown as Library
}

let store: ReturnType<typeof makeStore>

beforeEach(() => {
  store = makeStore(seed())
})

describe('list_stories and read_story', () => {
  it('lists stories newest first without their text, and filters them', async () => {
    const all = await runAction(store, 'list_stories', {})
    expect(all.total).toBe(4)
    expect(all.stories.map((s) => s.id)).toEqual(['s-new', 's-old', 's-twin-2', 's-twin-1'])
    expect(all.stories[1]).toEqual({
      id: 's-old',
      language: 'de',
      title: 'Im Café',
      level: 'A1',
      words: 6,
      paragraphs: 2,
      topic: 'German',
      tags: [],
      notes: 1,
      hasTranslation: true,
      readCount: 2,
      lastOpened: '2026-10-14T10:00',
      createdAt: '2026-10-13T10:00',
    })
    expect(JSON.stringify(all)).not.toContain('Lena trinkt')

    expect((await runAction(store, 'list_stories', { search: 'MUDE' })).stories.map((s) => s.id)).toEqual(['s-old'])
    expect((await runAction(store, 'list_stories', { search: 'tired' })).stories.map((s) => s.id)).toEqual(['s-old'])
    expect((await runAction(store, 'list_stories', { tag: 'AI' })).stories.map((s) => s.id)).toEqual(['s-new'])
    expect((await runAction(store, 'list_stories', { level: 'A1' })).total).toBe(1)
    const paged = await runAction(store, 'list_stories', { limit: 1, offset: 1 })
    expect(paged).toMatchObject({ total: 4, offset: 1, stories: [{ id: 's-old' }] })
  })

  it('reads a story by id or title, with its notes only when asked', async () => {
    const plain = await runAction(store, 'read_story', { story: 'im café' })
    expect(plain).toMatchObject({ id: 's-old', text: 'Lena trinkt Kaffee.\n\nSie ist müde.', translation: 'Lena drinks coffee.\n\nShe is tired.' })
    expect(plain.wordNotes).toBeUndefined()
    const withNotes = await runAction(store, 'read_story', { story: 's-old', withNotes: true })
    expect(withNotes.wordNotes).toEqual([note])
    expect((await runAction(store, 'read_story', { story: 's-new', withNotes: true })).wordNotes).toEqual([])
  })

  it('names a missing story, two stories with one title, and bad input', async () => {
    await expectCode(runAction(store, 'read_story', { story: 'Nope' }), 'story_not_found')
    const twins = await expectCode(runAction(store, 'read_story', { story: 'Twin' }), 'invalid_input')
    expect(twins.message).toMatch(/s-twin-2, s-twin-1/)
    await expectCode(runAction(store, 'list_stories', { limit: 0 }), 'invalid_input')
    await expectCode(runAction(store, 'list_stories', { offset: -1 }), 'invalid_input')
    await expectCode(runAction(store, 'list_stories', { level: 'D1' as 'A1' }), 'invalid_input')
    expect(store.committed).toEqual([])
  })
})

describe('list_questions', () => {
  it('reads every question with the sets, the user answer and the last practice answer', async () => {
    await runAction(store, 'create_questions', { language: 'de', set: 'Arbeit', questions: [{ question: 'Was bist du von Beruf?', suggested: 'Ich bin Lehrer.', words: ['der Arzt'] }] })
    store.put('answers', { id: 'q-1', text: 'Ich heiße Sam.', updatedAt: NOW })

    const result = await runAction(store, 'list_questions', {})
    expect(result.sets).toEqual([
      { name: 'Sich vorstellen', questions: 3 },
      { name: 'Arbeit', questions: 1 },
    ])
    expect(result.total).toBe(4)
    expect(result.questions[0]).toEqual({
      id: 'q-1',
      language: 'de',
      set: 'Sich vorstellen',
      question: 'Wie heißt du?',
      myAnswer: 'Ich heiße Sam.',
      tags: [],
      practised: 2,
      lastPractice: { text: 'Ich heiße Sam.', at: '2026-10-14T10:00' },
    })
    expect(result.questions[3]).toMatchObject({ set: 'Arbeit', suggested: 'Ich bin Lehrer.', words: ['der Arzt'], practised: 0, tags: ['ai'] })
  })

  it('filters by set, text and tag, and names the sets when one is missing', async () => {
    expect((await runAction(store, 'list_questions', { set: 'sich VORSTELLEN' })).total).toBe(3)
    expect((await runAction(store, 'list_questions', { search: 'woher' })).questions.map((q) => q.id)).toEqual(['q-2'])
    expect((await runAction(store, 'list_questions', { tag: 'ai' })).total).toBe(0)
    const missing = await expectCode(runAction(store, 'list_questions', { set: 'Reisen' }), 'invalid_input')
    expect(missing.message).toMatch(/Sets: Sich vorstellen/)
  })
})

describe('read_grammar_topic', () => {
  it('returns the rule, examples and exercises with the user scores', async () => {
    const result = await runAction(store, 'read_grammar_topic', { topic: 'der dativ' })
    expect(result).toEqual({
      id: 'g-dativ',
      language: 'de',
      title: 'Der Dativ',
      english: 'The dative case',
      level: 'A2',
      group: 'Cases',
      summary: 'To whom?',
      rule: 'helfen takes the dative.',
      examples: [{ text: 'Ich helfe dem Mann.', meaning: 'I help the man.' }],
      exercises: [
        { id: 'e-1', text: 'Ich helfe {{dem|den|der}} Mann.', why: 'helfen takes the dative.', right: 1, wrong: 4 },
        { id: 'e-2', text: 'Du {{gibst}} mir das Buch.' },
      ],
    })
    expect((await runAction(store, 'read_grammar_topic', { topic: 'The dative case' })).id).toBe('g-dativ')
    expect((await runAction(store, 'read_grammar_topic', { topic: 'g-dativ' })).id).toBe('g-dativ')
  })

  it('lists the topics when it finds none', async () => {
    const error = await expectCode(runAction(store, 'read_grammar_topic', { topic: 'Genitiv' }), 'grammar_topic_not_found')
    expect(error.message).toMatch(/Topics: Der Dativ/)
  })
})

describe('list_tasks', () => {
  it('lists tasks by column in board order, with topic and dates', async () => {
    const result = await runAction(store, 'list_tasks', {})
    expect(result.tasks.map((t) => t.id)).toEqual(['t-back', 't-todo-1', 't-todo-2', 't-done'])
    expect(result.tasks[0]).toEqual({ id: 't-back', title: 'Some day', description: 'Maybe', status: 'backlog', priority: 'medium', createdAt: '2026-10-14T10:00' })
    expect(result.tasks[2].topic).toBe('German')
    expect(result.tasks[3].doneAt).toBe('2026-10-14T10:00')
  })

  it('filters by column and topic', async () => {
    expect((await runAction(store, 'list_tasks', { status: 'todo' })).tasks.map((t) => t.id)).toEqual(['t-todo-1', 't-todo-2'])
    expect((await runAction(store, 'list_tasks', { topic: 'german' })).tasks.map((t) => t.id)).toEqual(['t-todo-2'])
    await expectCode(runAction(store, 'list_tasks', { topic: 'Nope' }), 'topic_not_found')
    await expectCode(runAction(store, 'list_tasks', { status: 'later' as 'todo' }), 'invalid_input')
  })
})

describe('get_study_time', () => {
  it('reads the last seven days by default, per day and topic, against the goals', async () => {
    const result = await runAction(store, 'get_study_time', {})
    expect(result).toMatchObject({ from: '2026-10-09', to: '2026-10-15', today: '2026-10-15', totalMinutes: 80 })
    expect(result.days).toHaveLength(7)
    expect(result.days.at(-2)).toEqual({ date: '2026-10-14', minutes: 50, goalMinutes: 60, goalMet: false, topics: { German: 5.3, AI: 45 } })
    expect(result.days.at(-1)).toEqual({ date: '2026-10-15', minutes: 30, goalMinutes: 60, goalMet: false, topics: { German: 30 } })
    expect(result.topics).toEqual([
      { topic: 'German', minutes: 35, goalMinutes: 210, daysGoalMet: 1, daysWithGoal: 7 },
      { topic: 'AI', minutes: 45, goalMinutes: 210, daysGoalMet: 1, daysWithGoal: 7 },
    ])
    expect(result.bySource).toEqual({ timer: 75, flashcards: 5.3 })
  })

  it('reads a chosen stretch and topic', async () => {
    const result = await runAction(store, 'get_study_time', { from: '2026-10-01', to: '2026-10-01', topic: 'German' })
    expect(result).toMatchObject({ totalMinutes: 60, days: [{ date: '2026-10-01', minutes: 60, goalMet: true }] })
    expect(result.topics).toEqual([{ topic: 'German', minutes: 60, goalMinutes: 30, daysGoalMet: 1, daysWithGoal: 1 }])
  })

  it('refuses bad dates and too long a stretch', async () => {
    await expectCode(runAction(store, 'get_study_time', { from: '15.10.2026' }), 'invalid_input')
    await expectCode(runAction(store, 'get_study_time', { from: '2026-10-15', to: '2026-10-01' }), 'invalid_input')
    await expectCode(runAction(store, 'get_study_time', { from: '2025-01-01', to: '2026-10-15' }), 'invalid_input')
  })
})
