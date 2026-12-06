/*
 * A User's own state on Library records: a Question's answer, a doc's and a story's reading state,
 * and a Topic's Goal. The Library record is one copy every User shares; this state is the User's
 * Progress (GLOSSARY.md, docs/adr/0001), kept in a record of its own per User and Library record,
 * under the Library record's id, in `answers`, `docReading`, `storyReading` and `goals`.
 *
 * The screens show a Library record with the User's state joined on (`withAnswers` and the like). A
 * record without any shows the defaults, never a value an older version left on the Library record.
 *
 * Before these tables the fields sat on the Library records themselves (PERSONAL_FIELDS). Moving a
 * library's own values out (`movePersonalFields`) is what a device that never synced does once, and
 * what restoring an older backup does. The cloud strips the fields from every Library record it
 * stores (`withoutPersonalFields`), so no User reads another's.
 */
import { uniformGoals, withGoalChange } from './goals'
import type { SyncTable } from './sync'
import type {
  Doc,
  DocReading,
  DocWithReading,
  Question,
  QuestionAnswer,
  QuestionWithAnswer,
  Story,
  StoryReading,
  StoryWithReading,
  Topic,
  TopicGoal,
  TopicWithGoal,
  WeekGoals,
} from './types'

/** The Library tables that held a User's own fields before, with those fields. */
export const PERSONAL_FIELDS = {
  questions: ['myAnswer'],
  docs: ['status', 'pinned', 'position', 'openedAt'],
  stories: ['readCount', 'openedAt'],
  topics: ['goalMinutes', 'goalHistory'],
} as const satisfies Partial<Record<SyncTable, readonly string[]>>

/** The Progress table where each of those Library tables keeps the User's own state now. */
export const PROGRESS_TABLE_OF = {
  questions: 'answers',
  docs: 'docReading',
  stories: 'storyReading',
  topics: 'goals',
} as const satisfies Record<keyof typeof PERSONAL_FIELDS, SyncTable>

/** A Library table whose records held a User's own fields before. */
type LibraryTableWithPersonalFields = keyof typeof PERSONAL_FIELDS

const hasPersonalFields = (tbl: string): tbl is LibraryTableWithPersonalFields => Object.hasOwn(PERSONAL_FIELDS, tbl)

/** `row` without the fields that are a User's own; the same row when it has none of them. */
export function withoutPersonalFields<T>(tbl: string, row: T): T {
  if (!hasPersonalFields(tbl) || typeof row !== 'object' || row === null) return row
  const fields: readonly string[] = PERSONAL_FIELDS[tbl]
  if (!fields.some((field) => Object.hasOwn(row, field))) return row
  const kept = { ...row } as Record<string, unknown>
  for (const field of fields) delete kept[field]
  return kept as T
}

// ---- Joining the User's state onto Library records ----

/** No Goal: 0 minutes every day. */
export const NO_GOALS: WeekGoals = uniformGoals(0)

const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((row) => [row.id, row]))

export function withAnswer(question: Question, answer: QuestionAnswer | undefined): QuestionWithAnswer {
  return { ...withoutPersonalFields('questions', question), myAnswer: answer?.text || undefined }
}

export function withAnswers(questions: Question[], answers: QuestionAnswer[]): QuestionWithAnswer[] {
  const mine = byId(answers)
  return questions.map((q) => withAnswer(q, mine.get(q.id)))
}

export function withDocReading(doc: Doc, reading: DocReading | undefined): DocWithReading {
  return {
    ...withoutPersonalFields('docs', doc),
    status: reading?.status ?? 'toRead',
    pinned: reading?.pinned ?? false,
    position: reading?.position,
    openedAt: reading?.openedAt,
  }
}

export function withDocReadings(docs: Doc[], readings: DocReading[]): DocWithReading[] {
  const mine = byId(readings)
  return docs.map((d) => withDocReading(d, mine.get(d.id)))
}

export function withStoryReading(story: Story, reading: StoryReading | undefined): StoryWithReading {
  return { ...withoutPersonalFields('stories', story), readCount: reading?.readCount ?? 0, openedAt: reading?.openedAt }
}

export function withStoryReadings(stories: Story[], readings: StoryReading[]): StoryWithReading[] {
  const mine = byId(readings)
  return stories.map((s) => withStoryReading(s, mine.get(s.id)))
}

export function withGoal(topic: Topic, goal: TopicGoal | undefined): TopicWithGoal {
  return { ...withoutPersonalFields('topics', topic), goalMinutes: goal?.goalMinutes ?? NO_GOALS, goalHistory: goal?.goalHistory ?? [] }
}

export function withGoals(topics: Topic[], goals: TopicGoal[]): TopicWithGoal[] {
  const mine = byId(goals)
  return topics.map((t) => withGoal(t, mine.get(t.id)))
}

// ---- Writing the User's state ----

/** The answer record to keep for `text`, or null when it is blank and the record should go. */
export function answerRecord(questionId: string, text: string | undefined, now: number): QuestionAnswer | null {
  const trimmed = text?.trim() ?? ''
  return trimmed ? { id: questionId, text: trimmed, updatedAt: now } : null
}

/** The doc's reading state with `patch` applied, from the current record or the defaults. */
export function docReadingWith(docId: string, current: DocReading | undefined, patch: Partial<Omit<DocReading, 'id' | 'updatedAt'>>, now: number): DocReading {
  return { status: 'toRead', pinned: false, ...current, ...patch, id: docId, updatedAt: now }
}

/** The story's reading state with `patch` applied, from the current record or the defaults. */
export function storyReadingWith(
  storyId: string,
  current: StoryReading | undefined,
  patch: (reading: StoryReading) => Partial<Omit<StoryReading, 'id' | 'updatedAt'>>,
  now: number,
): StoryReading {
  const reading: StoryReading = { readCount: 0, ...current, id: storyId, updatedAt: now }
  return { ...reading, ...patch(reading), id: storyId, updatedAt: now }
}

/** The Topic's Goal changed to `goals` from `today` on; past days keep the goal that applied then. */
export function goalWith(topicId: string, current: TopicGoal | undefined, goals: WeekGoals, today: string, now: number): TopicGoal {
  const changed = withGoalChange({ goalMinutes: current?.goalMinutes ?? NO_GOALS, goalHistory: current?.goalHistory ?? [] }, goals, today)
  return { id: topicId, goalMinutes: changed.goalMinutes, goalHistory: changed.goalHistory, updatedAt: now }
}

// ---- Moving the old fields out ----

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/**
 * The User's own state an older Library record held, as the record that keeps it now, stamped with
 * the Library record's time. Undefined when it held only defaults (no answer, unread, unpinned...).
 */
export function personalRecordOf(tbl: string, row: Record<string, unknown>): { tbl: SyncTable; row: object } | undefined {
  if (!hasPersonalFields(tbl) || typeof row.id !== 'string') return undefined
  const id = row.id
  const updatedAt = num(row.updatedAt) ?? num(row.createdAt) ?? 0
  switch (tbl) {
    case 'questions': {
      const answer = answerRecord(id, typeof row.myAnswer === 'string' ? row.myAnswer : undefined, updatedAt)
      return answer ? { tbl: 'answers', row: answer } : undefined
    }
    case 'docs': {
      const reading: DocReading = { id, status: row.status === 'read' ? 'read' : 'toRead', pinned: row.pinned === true, updatedAt }
      if (num(row.position) !== undefined) reading.position = num(row.position)
      if (num(row.openedAt) !== undefined) reading.openedAt = num(row.openedAt)
      const changed = reading.status === 'read' || reading.pinned || reading.position !== undefined || reading.openedAt !== undefined
      return changed ? { tbl: 'docReading', row: reading } : undefined
    }
    case 'stories': {
      const reading: StoryReading = { id, readCount: num(row.readCount) ?? 0, updatedAt }
      if (num(row.openedAt) !== undefined) reading.openedAt = num(row.openedAt)
      return reading.readCount > 0 || reading.openedAt !== undefined ? { tbl: 'storyReading', row: reading } : undefined
    }
    case 'topics': {
      if (typeof row.goalMinutes !== 'object' || row.goalMinutes === null) return undefined
      const goal: TopicGoal = {
        id,
        goalMinutes: row.goalMinutes as WeekGoals,
        goalHistory: Array.isArray(row.goalHistory) ? (row.goalHistory as TopicGoal['goalHistory']) : [],
        updatedAt,
      }
      return { tbl: 'goals', row: goal }
    }
  }
}

/**
 * Splits rows of an older library: each Library row without the User's own fields, and the
 * Progress records those fields make. Rows of other tables pass as they are.
 */
export function movePersonalFields(tbl: string, rows: Record<string, unknown>[]): { rows: Record<string, unknown>[]; progress: { tbl: SyncTable; row: object }[] } {
  if (!hasPersonalFields(tbl)) return { rows, progress: [] }
  const progress = rows.flatMap((row) => personalRecordOf(tbl, row) ?? [])
  return { rows: rows.map((row) => withoutPersonalFields(tbl, row)), progress }
}

// ---- Backups ----

/** The Library records a backup keeps the User's own state on. */
export interface PersonalRows {
  topics: Topic[]
  /** The User's Private topics: their own Progress, with their Goal kept on them as on `topics`. */
  privateTopics: Topic[]
  stories: Story[]
  questions: Question[]
  docs: Doc[]
}

/** The User's own state on them. */
export interface PersonalProgress {
  goals: TopicGoal[]
  storyReading: StoryReading[]
  answers: QuestionAnswer[]
  docReading: DocReading[]
}

/**
 * The records as a backup holds them: each with the User's own state on it, as backups have always
 * kept it, so a backup file reads the same in every version.
 */
export function withPersonalState(rows: PersonalRows, progress: PersonalProgress) {
  return {
    topics: withGoals(rows.topics, progress.goals),
    privateTopics: withGoals(rows.privateTopics, progress.goals),
    stories: withStoryReadings(rows.stories, progress.storyReading),
    questions: withAnswers(rows.questions, progress.answers),
    docs: withDocReadings(rows.docs, progress.docReading),
  }
}

/** A backup's records as they are stored: the Library records without the User's own state, and the Progress records it makes. */
export function splitPersonalState(rows: Partial<PersonalRows>): PersonalRows & { progress: { tbl: SyncTable; row: object }[] } {
  const progress: { tbl: SyncTable; row: object }[] = []
  const split = <T>(tbl: LibraryTableWithPersonalFields, list: T[] | undefined): T[] => {
    const moved = movePersonalFields(tbl, (list ?? []) as Record<string, unknown>[])
    progress.push(...moved.progress)
    return moved.rows as T[]
  }
  return {
    topics: split('topics', rows.topics),
    // A Private topic keeps its Goal in `goals` under its id, as a Library Topic does.
    privateTopics: split('topics', rows.privateTopics),
    stories: split('stories', rows.stories),
    questions: split('questions', rows.questions),
    docs: split('docs', rows.docs),
    progress,
  }
}
