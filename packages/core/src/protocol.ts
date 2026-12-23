/**
 * What the AI's tools take and return, and the errors written for it to read. The Worker's MCP
 * server and the actions in `./actions` both use this file.
 */
import type { LanguageCode } from './languages.ts'
import type { CardType, Conjugation, DocStatus, DrillKind, Gender, NounGender, Priority, SentenceWord, StoryLevel, StoryWord, TaskStatus, Tense } from './types.ts'

export const MAX_CARDS_PER_CALL = 100
/** Most cards delete_deck deletes with the deck. A bigger deck is emptied with delete_cards first. */
export const MAX_DECK_DELETE_CARDS = 500
/** Most cards list_cards returns at once; `offset` pages through the rest. */
export const MAX_CARDS_PER_LIST = 200
export const MAX_STUDY_MINUTES = 12 * 60
export const MAX_STORY_TITLE = 120
/** For the text and for the translation, each. About 3,000 words. */
export const MAX_STORY_CHARS = 20_000
/** Teaching notes on one story: enough for nearly every word of a story up to B1. */
export const MAX_STORY_WORDS = 150
/** For each text of a teaching note. */
export const MAX_STORY_WORD_TEXT = 300
/** For the sentence a teaching note copies from the story. */
export const MAX_STORY_SENTENCE = 1_000
export const MAX_QUESTIONS_PER_CALL = 50
export const MAX_SET_NAME = 60
/** For the question and for each answer. */
export const MAX_QUESTION_CHARS = 500
export const MAX_HINT_WORDS = 12
export const MAX_GRAMMAR_EXERCISES_PER_CALL = 50
export const MAX_GRAMMAR_EXAMPLES_PER_CALL = 20
/** For a topic's title, and for each exercise, example and explanation. */
export const MAX_GRAMMAR_TEXT = 300
export const MAX_RULE_CHARS = 8_000
export const MAX_DOC_TITLE = 200
/** About 30,000 words. */
export const MAX_DOC_CHARS = 200_000
/** Most docs list_docs returns at once; `offset` pages through the rest. */
export const MAX_DOCS_PER_LIST = 200
/** Most stories list_stories returns at once. */
export const MAX_STORIES_PER_LIST = 100
/** Most questions list_questions returns at once. */
export const MAX_QUESTIONS_PER_LIST = 200
/** Most tasks list_tasks returns at once. */
export const MAX_TASKS_PER_LIST = 200
/** Longest stretch get_study_time reads, in days. */
export const MAX_STUDY_DAYS = 366
export const MAX_SENTENCES_PER_CALL = 10
/** Most Sentences list_sentences returns at once, and how many delete_sentences takes. */
export const MAX_SENTENCES_PER_LIST = 100
/** For a Sentence's German and for its translation, each. */
export const MAX_SENTENCE_CHARS = 300
export const MAX_SENTENCE_WORDS = 40
export const MAX_SENTENCE_SOURCE = 200
/** Grammar points on one Sentence. */
export const MAX_SENTENCE_GRAMMAR = 3
/** For each text of a word note or grammar point: the same as story notes. */
export const MAX_SENTENCE_NOTE_TEXT = MAX_STORY_WORD_TEXT

/** Page origins the server always accepts: the Vite dev server and `vite preview`. */
export const LOCAL_ORIGINS: readonly string[] = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173', 'http://127.0.0.1:4173']

/** WebSocket close code sent to a tab when another browser connects with the same name. */
export const CLOSE_REPLACED = 4000

/* ------------------------------------------------------------- Actions ---- */

/**
 * Which Learning language a list tool reads: one, or `all`. Left out, it is the User's current one.
 * The tools name fields neutrally (`text`, `meaning`), whatever the language; the actions map them
 * to the stored names (`german`, `english`), which are from before there were several languages.
 */
export type LanguageChoice = LanguageCode | 'all'

export interface ListParams {
  language?: LanguageChoice
}

/** What a list tool read, and how much of the same kind each other Learning language holds. */
export interface ReadIn {
  language: LanguageChoice
  /** How many of the same kind each other language has. Left out when every language was read. */
  otherLanguages?: Partial<Record<LanguageCode, number>>
}

export interface TopicSummary {
  id: string
  name: string
}

export interface DeckSummary {
  id: string
  name: string
  language: LanguageCode
  /** Topic name. */
  topic?: string
  cards: number
}

/** A card as Claude sends it. It takes its Deck's Learning language. */
export interface NewCard {
  /** In the Meaning language. Stored as `english`. */
  meaning: string
  /** In the Learning language, stored as `german`. A German noun without its article; cloze cards mark the gap with {{word}}. */
  text: string
  type?: CardType
  /** Any text, as Claude may send it: the card rules (wordCards.ts) refuse what does not fit. */
  gender?: string
  nounGender?: string
  plural?: string
  feminine?: string
  verbForms?: string
  /** Each tense as six forms, one per person. Grammar practice asks these. */
  conjugation?: Conjugation
  /** The Kind: noun, verb, adjective… Required on a word card. */
  partOfSpeech?: string
  /** Stored as `exampleDe`. */
  example?: string
  /** Stored as `exampleEn`. */
  exampleMeaning?: string
  tags?: string[]
  emoji?: string
  imageQuery?: string
}

export interface CreateDeckParams {
  language: LanguageCode
  name: string
  /** Topic name or id. */
  topic?: string
}

export interface CreateDeckResult {
  deck: DeckSummary
  /** False when a deck with that name already existed. */
  created: boolean
}

export interface CreateCardsParams {
  /** Deck name or id. */
  deck: string
  cards: NewCard[]
}

export interface CreateCardsResult {
  deck: string
  added: number
  /** Text of the cards that were already in the deck. */
  skipped: string[]
}

export interface ListCardsParams extends ListParams {
  /** Deck name or id. Every deck of the language when left out. */
  deck?: string
  /** Text to find in the text (with its article) or the meaning, ignoring case. */
  search?: string
  tag?: string
  /** Defaults to MAX_CARDS_PER_LIST. */
  limit?: number
  offset?: number
}

/** A card as the AI reads it: its contents, not its review history. */
export interface CardDetails {
  id: string
  /** Deck name. */
  deck: string
  language: LanguageCode
  type: CardType
  text: string
  meaning: string
  gender?: Gender
  nounGender?: NounGender
  plural?: string
  feminine?: string
  verbForms?: string
  conjugation?: Conjugation
  partOfSpeech?: string
  example?: string
  exampleMeaning?: string
  tags: string[]
  emoji?: string
  imageQuery?: string
  /** True when the card has an uploaded picture. */
  hasImage: boolean
}

export interface ListCardsResult extends ReadIn {
  /** Cards that match, before limit and offset. */
  total: number
  offset: number
  cards: CardDetails[]
}

/** Each entry is a card id from list_cards, or its text as in create_cards; a leading German article is ignored for words. */
export interface DeleteCardsParams {
  /** Deck name or id. */
  deck: string
  cards: string[]
}

export interface DeleteCardsResult {
  deck: string
  /** Text of the deleted cards, as saved. */
  deleted: string[]
  /** Texts that matched no card in the deck. */
  notFound: string[]
}

export interface MoveCardsParams {
  /** Deck name or id the cards are in. */
  deck: string
  /** Deck name or id to move them to. */
  to: string
  /** Card ids or texts, as in delete_cards. */
  cards: string[]
}

export interface MoveCardsResult {
  from: string
  to: string
  /** Text of the moved cards. */
  moved: string[]
  /** Cards left where they were, because the target deck has a card with the same text. */
  skipped: string[]
  notFound: string[]
}

export interface DeleteDeckParams {
  /** Deck name or id. */
  deck: string
  /** How many cards the deck has, from list_decks. The deck is kept when it has a different number. */
  cardCount: number
}

export interface DeleteDeckResult {
  deck: string
  /** Cards deleted with the deck. */
  deletedCards: number
}

export interface CreateStoryParams {
  language: LanguageCode
  title: string
  /** In the language you learn; an empty line starts a new paragraph. */
  text: string
  /** Translation into the Meaning language, with the same paragraphs. */
  translation?: string
  level?: StoryLevel
  tags?: string[]
  /** Topic name or id that reading time counts toward. */
  topic?: string
  /** Teaching notes, up to MAX_STORY_WORDS. They replace the notes of a story with the same text. */
  words?: StoryWord[]
}

export interface StorySummary {
  id: string
  language: LanguageCode
  title: string
  level?: StoryLevel
  words: number
  paragraphs: number
  /** Topic name. */
  topic?: string
}

export interface CreateStoryResult {
  story: StorySummary
  /** False when a story with the same text already existed. */
  created: boolean
  /** How the teaching notes went, when the call sent any. */
  words?: {
    saved: number
    /** Notes left out. The story is saved without them. */
    skipped: { word: string; sentence: string; reason: string }[]
  }
}

export interface ListStoriesParams extends ListParams {
  /** Text to find in the title, text or translation, ignoring case and accents. */
  search?: string
  tag?: string
  level?: StoryLevel
  /** Defaults to MAX_STORIES_PER_LIST. */
  limit?: number
  offset?: number
}

/** A story in a list: what it is and how it has been read, without its text. */
export interface StoryListItem extends StorySummary {
  tags: string[]
  /** Teaching notes on its words. */
  notes: number
  hasTranslation: boolean
  /** Times it was marked as read. */
  readCount: number
  /** Local date and time it was last opened in the reader. */
  lastOpened?: string
  /** Local date and time. */
  createdAt: string
}

export interface ListStoriesResult extends ReadIn {
  /** Stories that match, before limit and offset. */
  total: number
  offset: number
  /** Newest first. */
  stories: StoryListItem[]
}

export interface ReadStoryParams {
  /** Story id or exact title. */
  story: string
  /** Also return the teaching notes. Defaults to false. */
  withNotes?: boolean
}

export interface StoryDetails extends StoryListItem {
  text: string
  translation?: string
  /** The teaching notes, when asked for with withNotes. */
  wordNotes?: StoryWord[]
}

export interface NewQuestion {
  /** In the Learning language, e.g. "Was ist dein Beruf?" */
  question: string
  /** Its translation into the Meaning language. Stored as `english`. */
  meaning?: string
  /** A model answer in the Learning language. The user writes their own answer in the app. */
  suggested?: string
  /** Useful words for an answer, shown as hints. */
  words?: string[]
  level?: StoryLevel
  tags?: string[]
}

export interface CreateQuestionsParams {
  language: LanguageCode
  /** Set name, e.g. "Arbeit". A new name starts a new set. */
  set: string
  questions: NewQuestion[]
}

export interface CreateQuestionsResult {
  set: string
  added: number
  /** Questions that were already in the set. */
  skipped: string[]
}

export interface ListQuestionsParams extends ListParams {
  /** Set name, ignoring case. Every set when left out. */
  set?: string
  /** Text to find in the question, the translation or the answers, ignoring case and accents. */
  search?: string
  tag?: string
  /** Defaults to MAX_QUESTIONS_PER_LIST. */
  limit?: number
  offset?: number
}

export interface QuestionDetails {
  id: string
  language: LanguageCode
  set: string
  question: string
  meaning?: string
  /** The user's own answer, written in the app. */
  myAnswer?: string
  suggested?: string
  words?: string[]
  level?: StoryLevel
  tags: string[]
  /** Times the user typed an answer in practice. */
  practised: number
  /** The answer the user typed last in practice, with its local date and time. */
  lastPractice?: { text: string; at: string }
}

export interface ListQuestionsResult extends ReadIn {
  /** Every set of the language read with its number of questions, in the order the app shows them. */
  sets: { name: string; questions: number }[]
  /** Questions that match, before limit and offset. */
  total: number
  offset: number
  /** By set, oldest first, as in the app. */
  questions: QuestionDetails[]
}

export interface GrammarTopicSummary {
  id: string
  language: LanguageCode
  /** In the Learning language, e.g. "Der Dativ". */
  title: string
  english?: string
  level?: StoryLevel
  /** Section on the Grammar page. */
  group: string
  exercises: number
}

export interface ReadGrammarTopicParams {
  /** Topic id or title. */
  topic: string
}

export interface GrammarTopicDetails extends Omit<GrammarTopicSummary, 'exercises'> {
  summary?: string
  /** The explanation, in the app's plain-text format. */
  rule: string
  examples: NewGrammarExample[]
  exercises: {
    id: string
    text: string
    meaning?: string
    why?: string
    /** How the user has done on it so far. Left out before the first answer. */
    right?: number
    wrong?: number
  }[]
  /** A card drill the topic also practises. */
  drill?: { kind: DrillKind; tense?: Tense }
}

/** A grammar example, stored as `de` and `en`. */
export interface NewGrammarExample {
  text: string
  meaning?: string
}

export interface NewGrammarExercise {
  /**
   * One exercise: "Ich helfe {{dem|den|der}} Mann." (choices, the first one right),
   * "Du {{fährst}} zu schnell." (typed), "Ich helfe {{den>dem}} Mann." (find the
   * mistake), "~ Ich gebe dem Mann das Buch." (word order) or
   * "Ich esse Pizza. (Perfekt) => Ich habe Pizza gegessen." (write the sentence).
   */
  text: string
  /** Stored as `en`. */
  meaning?: string
  /** One short sentence: why the answer is right. */
  why?: string
}

export interface AddGrammarParams {
  language: LanguageCode
  /** Title or id of a topic. A new title starts a new topic. */
  topic: string
  english?: string
  /** Section for a new topic, e.g. "Cases". Defaults to "My topics". */
  group?: string
  level?: StoryLevel
  summary?: string
  /** The explanation, for a new topic or one without a rule yet. */
  rule?: string
  examples?: NewGrammarExample[]
  exercises?: NewGrammarExercise[]
}

export interface AddGrammarResult {
  topic: GrammarTopicSummary
  created: boolean
  added: number
  /** Exercises the topic already had. */
  skipped: string[]
}

export interface DocSummary {
  id: string
  title: string
  /** Folder path like "Recipes/Italian". Empty at the top level. */
  folder: string
  tags: string[]
  status: DocStatus
  words: number
  /** Local date and time. */
  updatedAt: string
}

export interface ListDocsParams {
  /** Folder path, with the folders inside it. Every doc when left out. */
  folder?: string
  /** Text to find in the title, tags or text, ignoring case. */
  search?: string
  tag?: string
  /** Defaults to MAX_DOCS_PER_LIST. */
  limit?: number
  offset?: number
}

export interface ListDocsResult {
  /** Every folder path. */
  folders: string[]
  /** Docs that match, before limit and offset. */
  total: number
  offset: number
  docs: DocSummary[]
}

export interface ReadDocParams {
  /** Doc id or exact title. */
  doc: string
}

export interface DocDetails extends DocSummary {
  /** The Markdown text. */
  body: string
}

export interface CreateDocParams {
  /** Left out: the first heading, or else the first line of the text. */
  title?: string
  /** Markdown. */
  body: string
  /** Folder path like "Recipes/Italian". Folders that are missing are made. The top level when left out. */
  folder?: string
  tags?: string[]
}

export interface CreateDocResult {
  doc: DocSummary
  /** False when the folder already had a doc with the same text. */
  created: boolean
}

export interface CreateTaskParams {
  title: string
  description?: string
  priority?: Priority
  status?: TaskStatus
  /** YYYY-MM-DD */
  dueDate?: string
  /** Topic name or id. */
  topic?: string
}

export interface TaskSummary {
  id: string
  title: string
  status: TaskStatus
  priority: Priority
  dueDate?: string
  topic?: string
}

export interface ListTasksParams {
  /** Only this board column. Every column when left out. */
  status?: TaskStatus
  /** Topic name or id. */
  topic?: string
  /** Defaults to MAX_TASKS_PER_LIST. */
  limit?: number
  offset?: number
}

export interface TaskDetails extends TaskSummary {
  description?: string
  /** Local date and time. */
  createdAt: string
  /** Local date and time it was done. */
  doneAt?: string
}

export interface ListTasksResult {
  total: number
  offset: number
  /** By column (backlog, todo, doing, done), in board order. */
  tasks: TaskDetails[]
}

export interface GetStudyTimeParams {
  /** First day, YYYY-MM-DD. Defaults to six days before `to`. */
  from?: string
  /** Last day, YYYY-MM-DD. Defaults to today. */
  to?: string
  /** Topic name or id. Every topic when left out. */
  topic?: string
}

export interface StudyTimeResult {
  from: string
  to: string
  /** Today in the user's time zone. */
  today: string
  totalMinutes: number
  /** Each topic: minutes in the stretch, the goal over those days, and days the goal was met. */
  topics: { topic: string; minutes: number; goalMinutes: number; daysGoalMet: number; daysWithGoal: number }[]
  /** Every day of the stretch, oldest first, with minutes per topic. */
  days: { date: string; minutes: number; goalMinutes: number; goalMet: boolean; topics: Record<string, number> }[]
  /** Minutes by what the time was spent on: timer, flashcards, reading, questions, grammar. */
  bySource: Record<string, number>
}

export interface LogStudyTimeParams {
  /** Topic name or id. */
  topic: string
  minutes: number
  /** Local date and time, e.g. 2026-10-15T08:30. Defaults to `minutes` ago. */
  start?: string
  note?: string
}

export interface SessionSummary {
  topic: string
  minutes: number
  /** Local date and time. */
  start: string
  end: string
}

/** A grammar point of a Sentence, as Claude sends it. */
export interface NewSentenceGrammar {
  rule: string
  why: string
  /** A grammar topic's id or title, from list_grammar_topics. */
  grammarTopic?: string
}

/** A word note of a Sentence, as Claude sends it: the grammar topic by id or title. */
export interface NewSentenceWord extends Omit<SentenceWord, 'whyHere'> {
  whyHere: { form: string; position: string; grammarTopic?: string }
}

/** A whole Sentence, as Claude writes it. */
export interface NewSentence {
  /** Corrected, in the Learning language. Stored as `german`. */
  text: string
  translation: string
  source?: string
  grammar: NewSentenceGrammar[]
  /** One note per word, in sentence order, one per occurrence. */
  words: NewSentenceWord[]
}

export interface CreateSentencesParams {
  language: LanguageCode
  sentences: NewSentence[]
}

export interface CreateSentencesResult {
  saved: { id: string; text: string }[]
  /** Text the User already had in the language, or sent twice in the call, with the id of the Sentence that has it. */
  skipped: { text: string; existingId: string }[]
}

export interface ListSentencesParams extends ListParams {
  /** Text in the sentence, translation, source or a word's base form, ignoring case and accents. */
  search?: string
  /** Defaults to MAX_SENTENCES_PER_LIST. */
  limit?: number
  offset?: number
}

/** A Sentence in a list: without its notes. */
export interface SentenceListItem {
  id: string
  language: LanguageCode
  text: string
  translation: string
  source?: string
  /** Local date and time. */
  createdAt: string
  /** Local date and time. */
  updatedAt: string
  /** How many days the User has seen it on. */
  seenCount: number
  /** Local date and time it was last seen. */
  lastSeen?: string
}

export interface ListSentencesResult extends ReadIn {
  /** Sentences that match, before limit and offset. */
  total: number
  offset: number
  /** Newest first. */
  sentences: SentenceListItem[]
}

export interface ReadSentenceParams {
  /** A Sentence's id, or its text. */
  sentence: string
}

/** A grammar topic a Sentence links to, while it exists. */
export interface GrammarTopicLink {
  id: string
  title: string
}

export interface SentenceDetails extends SentenceListItem {
  grammar: { rule: string; why: string; grammarTopic?: GrammarTopicLink }[]
  words: (Omit<SentenceWord, 'whyHere'> & { whyHere: { form: string; position: string; grammarTopic?: GrammarTopicLink } })[]
}

/** The Sentence to change and its full new content: there are no partial edits. */
export interface UpdateSentenceParams extends NewSentence {
  /** The Sentence's id, or its text as it is now. */
  sentence: string
  /** Its Learning language, which cannot change: a different one is refused. */
  language?: LanguageCode
}

export interface DeleteSentencesParams {
  /** Each a Sentence's id or its text. */
  sentences: string[]
}

export interface DeleteSentencesResult {
  deleted: { id: string; text: string }[]
  /** The entries that matched no Sentence of the User's. */
  notFound: string[]
}

type NoParams = Record<string, never>

export interface ListDecksResult extends ReadIn {
  decks: DeckSummary[]
}

export interface ListGrammarTopicsResult extends ReadIn {
  topics: GrammarTopicSummary[]
}

/** What each action takes and returns. */
export interface ActionMap {
  list_topics: { params: NoParams; result: TopicSummary[] }
  list_decks: { params: ListParams; result: ListDecksResult }
  list_cards: { params: ListCardsParams; result: ListCardsResult }
  create_deck: { params: CreateDeckParams; result: CreateDeckResult }
  create_cards: { params: CreateCardsParams; result: CreateCardsResult }
  move_cards: { params: MoveCardsParams; result: MoveCardsResult }
  delete_cards: { params: DeleteCardsParams; result: DeleteCardsResult }
  delete_deck: { params: DeleteDeckParams; result: DeleteDeckResult }
  list_stories: { params: ListStoriesParams; result: ListStoriesResult }
  read_story: { params: ReadStoryParams; result: StoryDetails }
  create_story: { params: CreateStoryParams; result: CreateStoryResult }
  list_questions: { params: ListQuestionsParams; result: ListQuestionsResult }
  create_questions: { params: CreateQuestionsParams; result: CreateQuestionsResult }
  list_grammar_topics: { params: ListParams; result: ListGrammarTopicsResult }
  read_grammar_topic: { params: ReadGrammarTopicParams; result: GrammarTopicDetails }
  add_grammar: { params: AddGrammarParams; result: AddGrammarResult }
  list_docs: { params: ListDocsParams; result: ListDocsResult }
  read_doc: { params: ReadDocParams; result: DocDetails }
  create_doc: { params: CreateDocParams; result: CreateDocResult }
  list_tasks: { params: ListTasksParams; result: ListTasksResult }
  create_task: { params: CreateTaskParams; result: TaskSummary }
  get_study_time: { params: GetStudyTimeParams; result: StudyTimeResult }
  log_study_time: { params: LogStudyTimeParams; result: SessionSummary }
  list_sentences: { params: ListSentencesParams; result: ListSentencesResult }
  read_sentence: { params: ReadSentenceParams; result: SentenceDetails }
  create_sentences: { params: CreateSentencesParams; result: CreateSentencesResult }
  update_sentence: { params: UpdateSentenceParams; result: SentenceDetails }
  delete_sentences: { params: DeleteSentencesParams; result: DeleteSentencesResult }
}

export type ActionName = keyof ActionMap
export type ActionParams<A extends ActionName> = ActionMap[A]['params']
export type ActionResult<A extends ActionName> = ActionMap[A]['result']

/* -------------------------------------------------------------- Errors ---- */

export type BridgeErrorCode =
  | 'deck_not_found'
  | 'topic_not_found'
  | 'doc_not_found'
  | 'story_not_found'
  | 'grammar_topic_not_found'
  | 'folder_not_found'
  | 'sentence_not_found'
  | 'duplicate_sentence'
  | 'invalid_input'
  | 'internal'

export interface BridgeErrorBody {
  code: BridgeErrorCode
  message: string
}

/** An error whose message is written for the AI to read and act on. */
export class BridgeError extends Error {
  readonly code: BridgeErrorCode

  constructor(code: BridgeErrorCode, message: string) {
    super(message)
    this.name = 'BridgeError'
    this.code = code
  }
}

export function toErrorBody(error: unknown): BridgeErrorBody {
  if (error instanceof BridgeError) return { code: error.code, message: error.message }
  return { code: 'internal', message: error instanceof Error ? error.message : String(error) }
}
