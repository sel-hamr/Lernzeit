import { countMaterial, LEARNING_LANGUAGES, languageOf, readLanguageCode, type LanguageCode, type LibraryMaterial } from './languages'
import { count, listed } from './text'
import type { Card, CardReview, Deck, Doc, DocFolder, DrillStat, ExerciseStat, GrammarTopic, PracticeRun, Question, QuestionResponse, ReviewLog, Sentence, SentenceStudy, Session, Settings, StoredImage, Story, Task, Topic } from './types'

/** The backup file: every table as JSON, images as data URLs. The web and the phone write and read the same one. */
export interface BackupImage {
  id: string
  width: number
  height: number
  fit: StoredImage['fit']
  dataUrl: string
}

/**
 * Version 2 holds every Learning language: each record names its own (none means German), and
 * `learningLanguage` is the User's current one. In version 1 everything is German. The version went
 * up so that an app from before it refuses the file.
 */
export interface Backup {
  app: 'lernzeit'
  version: 2
  exportedAt: number
  learningLanguage: LanguageCode
  topics: Topic[]
  /**
   * The signed-in User's Private topics, each with their Goal on it as `topics` has. Missing in
   * backups made before Private topics; older versions ignore it.
   */
  privateTopics?: Topic[]
  sessions: Session[]
  decks: Deck[]
  cards: Card[]
  reviews: CardReview[]
  reviewLogs: ReviewLog[]
  tasks: Task[]
  /** Missing in backups made before stories were added. */
  stories?: Story[]
  /** Missing in backups made before questions were added. */
  questions?: Question[]
  responses?: QuestionResponse[]
  /** Missing in backups made before drills were added. */
  drillStats?: DrillStat[]
  /** Missing in backups made before grammar topics were added. */
  grammarTopics?: GrammarTopic[]
  exerciseStats?: ExerciseStat[]
  /** Missing in backups made before practice history was added. */
  practiceRuns?: PracticeRun[]
  /** Missing in backups made before docs were added. */
  docFolders?: DocFolder[]
  docs?: Doc[]
  /** The User's Sentences and how often they saw each. Missing in backups made before Sentences. */
  sentences?: Sentence[]
  sentenceStudy?: SentenceStudy[]
  images: BackupImage[]
  settings: Settings
}

/** A parsed backup file of any version, as version 2 has it. Throws a readable error when it is none, or is broken. */
export function readBackup(value: unknown): Backup {
  assertBackup(value)
  assertUniqueIds(value)
  if (value.version < 2) return fromVersion1(value)
  return { ...value, learningLanguage: readLanguageCode(value.learningLanguage) }
}

/** Everything in a version 1 backup is German. Its `learning` setting, from the time of the language packs, is ignored. */
function fromVersion1(backup: Backup): Backup {
  const german = <T extends { language?: LanguageCode }>(rows: T[]): T[] =>
    rows.map((row) => {
      const copy = { ...row }
      delete copy.language
      return copy
    })
  const settings: Settings & { learning?: unknown } = { ...backup.settings }
  delete settings.learning
  return {
    ...backup,
    version: 2,
    learningLanguage: 'de',
    decks: german(backup.decks),
    stories: backup.stories && german(backup.stories),
    questions: backup.questions && german(backup.questions),
    grammarTopics: backup.grammarTopics && german(backup.grammarTopics),
    practiceRuns: backup.practiceRuns && german(backup.practiceRuns),
    sentences: backup.sentences && german(backup.sentences),
    settings,
  }
}

function assertBackup(value: unknown): asserts value is Backup {
  const b = value as Partial<Backup>
  const arrays: (keyof Backup)[] = ['topics', 'sessions', 'decks', 'cards', 'reviews', 'reviewLogs', 'tasks', 'images']
  if (!b || b.app !== 'lernzeit' || typeof b.version !== 'number') throw new Error('This is not a Lernzeit backup file')
  if (b.version > 2) throw new Error('This backup comes from a newer version of Lernzeit')
  for (const key of arrays) if (!Array.isArray(b[key])) throw new Error(`The backup is missing "${key}"`)
  for (const key of ['privateTopics', 'stories', 'questions', 'responses', 'drillStats', 'grammarTopics', 'exerciseStats', 'practiceRuns', 'docFolders', 'docs', 'sentences', 'sentenceStudy'] as const) {
    if (b[key] !== undefined && !Array.isArray(b[key])) throw new Error(`The backup has broken "${key}"`)
  }
}

/** Throws a readable error when a table of the backup holds one id twice. */
function assertUniqueIds(backup: Backup): void {
  const tables = {
    topics: backup.topics, privateTopics: backup.privateTopics, sessions: backup.sessions, decks: backup.decks, cards: backup.cards, reviews: backup.reviews,
    reviewLogs: backup.reviewLogs, tasks: backup.tasks, stories: backup.stories, questions: backup.questions, responses: backup.responses,
    drillStats: backup.drillStats, grammarTopics: backup.grammarTopics, exerciseStats: backup.exerciseStats, practiceRuns: backup.practiceRuns,
    docFolders: backup.docFolders, docs: backup.docs, sentences: backup.sentences, sentenceStudy: backup.sentenceStudy, images: backup.images,
  }
  for (const [name, rows] of Object.entries(tables)) {
    const seen = new Set<unknown>()
    for (const row of rows ?? []) {
      const id = (row as { id?: unknown } | null)?.id
      if (typeof id !== 'string') continue
      if (seen.has(id)) throw new Error(`The backup has "${name}" with the same id twice (${id}).`)
      seen.add(id)
    }
  }
}

/**
 * Which Learning languages a restore would delete, with counts, or undefined when the backup has
 * every one that is here: "This backup has no French. 145 French cards will be deleted for everyone."
 * The Library's material goes for every User; Sentences are the User's own.
 */
export function restoreWarning(here: LibraryMaterial & { sentences?: Sentence[] }, backup: Backup): string | undefined {
  const missing: string[] = []
  const shared: string[] = []
  const own: string[] = []
  for (const { code, name } of LEARNING_LANGUAGES) {
    const sentences = (from: { sentences?: Sentence[] }) => (from.sentences ?? []).filter((s) => languageOf(s) === code).length
    const material = countMaterial(here, code)
    if (countMaterial(backup, code).any) continue
    const sentencesGo = sentences(here) > 0 && sentences(backup) === 0
    if (material.any || sentencesGo) missing.push(name)
    if (material.cards) shared.push(count(material.cards, `${name} card`))
    else if (material.decks) shared.push(count(material.decks, `${name} deck`))
    if (material.stories) shared.push(count(material.stories, `${name} story`, `${name} stories`))
    if (material.questions) shared.push(count(material.questions, `${name} question`))
    if (material.grammarTopics) shared.push(count(material.grammarTopics, `${name} grammar topic`))
    if (sentencesGo) own.push(count(sentences(here), `${name} sentence`))
  }
  if (!missing.length) return undefined
  return [
    `This backup has no ${listed(missing, 'or')}.`,
    ...(shared.length ? [`${listed(shared)} will be deleted for everyone.`] : []),
    ...(own.length ? [`${listed(own)} of yours will be deleted.`] : []),
  ].join(' ')
}
