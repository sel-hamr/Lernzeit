import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, KV_KEYS, mergeSettings } from '@/db/db'
import type { ActiveTimer, Card, CardReview, Deck, DocFolder, DocWithReading, DrillStat, ExerciseStat, GrammarTopic, ImageFit, PracticeRun, QuestionResponse, QuestionWithAnswer, ReviewLog, Sentence, SentenceStudy, Session, Settings, StoryWithReading, Task, TopicWithGoal } from '@lernzeit/core/types'
import type { ReviewPlan } from '@lernzeit/core/practice'
import { buildQueue, NEW_WORDS_PER_DAY, startedToday, usageToday } from '@lernzeit/core/queue'
import { practiceDays, type PracticeDay } from '@lernzeit/core/practiceDays'
import { browserVoices, onVoicesChanged } from '@/lib/speech'
import { dateKey, nextMidnightMs } from '@lernzeit/core/time'
import { inDecksOf, inLanguage, learningLanguage, type LanguageCode, type LearningLanguage } from '@lernzeit/core/languages'
import type { PendingNote } from './timer'
import { readTopics } from './topics'
import { libraryTopics } from '@lernzeit/core/privateTopics'
import { readDoc, readDocs } from './docs'
import { readStories, readStory } from './stories'
import { recentPracticeDays } from './practice'
import { readQuestions } from './questions'

export function useSettings(): Settings {
  const rows = useLiveQuery(() => db.kv.bulkGet([KV_KEYS.settings, KV_KEYS.deviceSettings]), [])
  return useMemo(() => mergeSettings(rows?.[0]?.value, rows?.[1]?.value), [rows])
}

/** Set by the providers in src/app/learningLanguage.tsx. */
export const LanguageContext = createContext<LearningLanguage>(learningLanguage('de'))

/** The Learning language of the page: the User's current one, unless the page keeps another. */
export function useLanguage(): LearningLanguage {
  return useContext(LanguageContext)
}

/** Attributes for text in the Learning language. */
export function useLearningText(): { lang: string } {
  const { speech } = useLanguage()
  return useMemo(() => ({ lang: speech }), [speech])
}

/**
 * Attributes for text in the Meaning language: meanings, translations, explanations. Arabic runs
 * right to left, so a block of it starts at the right edge.
 */
export function useMeaningText(): { lang: string; dir?: 'rtl' } {
  const { code } = useLanguage().meaning
  return useMemo(() => (code === 'ar' ? { lang: code, dir: 'rtl' as const } : { lang: code }), [code])
}

/** Attributes for a field where a meaning is typed: Arabic runs right to left even before the first letter. */
export function useMeaningField(): { lang: string; dir: 'rtl' | 'auto' } {
  const { code } = useLanguage().meaning
  return useMemo(() => ({ lang: code, dir: code === 'ar' ? 'rtl' : 'auto' }), [code])
}

const EMPTY: never[] = []

/** Active topics in display order, with the User's own Goal for each. Pass `true` to include archived ones. */
export function useTopics(includeArchived = false): TopicWithGoal[] {
  const topics = useLiveQuery(() => readTopics(db), [])
  return useMemo(() => (topics ?? EMPTY).filter((t) => includeArchived || !t.archived), [topics, includeArchived])
}

/**
 * The active Library Topics: the ones a Library item (a Deck, a story) may count toward. A Private
 * topic holds no Library items, so it is left out.
 */
export function useLibraryTopics(): TopicWithGoal[] {
  const topics = useTopics()
  return useMemo(() => libraryTopics(topics), [topics])
}

/** `undefined` while loading, `null` when no timer is running. */
export function useActiveTimer(): ActiveTimer | null | undefined {
  return useLiveQuery(async () => ((await db.kv.get(KV_KEYS.activeTimer))?.value as ActiveTimer | undefined) ?? null, [])
}

export function usePendingNote(): PendingNote | undefined {
  return useLiveQuery(async () => (await db.kv.get(KV_KEYS.pendingNote))?.value as PendingNote | undefined, [])
}

/** Sessions with from <= date <= to. */
export function useSessionsBetween(from: string, to: string): Session[] {
  return useLiveQuery(() => db.sessions.where('date').between(from, to, true, true).sortBy('start'), [from, to]) ?? EMPTY
}

export function useAllSessions(): Session[] | undefined {
  return useLiveQuery(() => db.sessions.toArray(), [])
}

/** Every Deck, whatever its Learning language. `undefined` while loading. */
export function useAllDecks(): Deck[] | undefined {
  return useLiveQuery(() => db.decks.orderBy('order').toArray(), [])
}

/**
 * The Decks of the page's Learning language. Like everything below that says so, they are picked
 * here from every row, so a switch never shows the other language's while a query runs.
 */
export function useDecks(): Deck[] {
  return useInLanguage(useAllDecks()) ?? EMPTY
}

/** The records of the page's Learning language. */
function useInLanguage<T extends { language?: LanguageCode }>(records: T[] | undefined): T[] | undefined {
  const { code } = useLanguage()
  return useMemo(() => records && inLanguage(records, code), [records, code])
}

/** The cards, or their reviews, in Decks of the page's Learning language. */
function useInDecks<T extends { deckId: string }>(rows: T[] | undefined): T[] | undefined {
  const decks = useAllDecks()
  const { code } = useLanguage()
  return useMemo(() => rows && decks && inDecksOf(rows, decks, code), [rows, decks, code])
}

/** The cards of the page's Learning language. */
export function useCards(): Card[] | undefined {
  return useInDecks(useLiveQuery(() => db.cards.toArray(), []))
}

export function useCard(id: string | undefined): Card | undefined {
  return useLiveQuery(() => (id ? db.cards.get(id) : undefined), [id])
}

/** The reviews of the page's Learning language's cards. */
export function useReviews(): CardReview[] | undefined {
  return useInDecks(useLiveQuery(() => db.reviews.toArray(), []))
}

export function useLogsForCard(cardId: string | undefined): ReviewLog[] {
  return useLiveQuery(() => (cardId ? db.reviewLogs.where('cardId').equals(cardId).toArray() : []), [cardId]) ?? EMPTY
}

/** The ratings of the page's Learning language's cards since a day, `undefined` while loading. A rating keeps the deck its card was in then, so its card decides. */
function useLoadedLogsSince(day: string): ReviewLog[] | undefined {
  const logs = useLiveQuery(() => db.reviewLogs.where('day').aboveOrEqual(day).toArray(), [day])
  const cards = useCards()
  return useMemo(() => {
    if (!logs || !cards) return undefined
    const ids = new Set(cards.map((c) => c.id))
    return logs.filter((l) => ids.has(l.cardId))
  }, [logs, cards])
}

/** The same, with no ratings while loading. */
export function useLogsSince(day: string): ReviewLog[] {
  return useLoadedLogsSince(day) ?? EMPTY
}

/** Flashcard practice per day, newest first, from every review log: of every Learning language, so pair it with useCards. */
export function usePracticeDays(): PracticeDay[] | undefined {
  const logs = useLiveQuery(() => db.reviewLogs.toArray(), [])
  return useMemo(() => logs && practiceDays(logs), [logs])
}

/** The newest `count` practice days of the page's Learning language. `undefined` while loading. */
export function useRecentPracticeDays(count: number): PracticeDay[] | undefined {
  const cards = useCards()
  return useLiveQuery(async () => {
    if (!cards) return undefined
    const ids = new Set(cards.map((c) => c.id))
    return recentPracticeDays(count, (id) => ids.has(id))
  }, [cards, count])
}

/** The practice runs of the page's Learning language, newest first. */
export function usePracticeRuns(): PracticeRun[] | undefined {
  return useInLanguage(useLiveQuery(() => db.practiceRuns.orderBy('start').reverse().toArray(), []))
}

export function useTasks(): Task[] | undefined {
  return useLiveQuery(() => db.tasks.orderBy('order').toArray(), [])
}

/** Every doc with the User's own reading state, last opened first. */
export function useDocs(): DocWithReading[] | undefined {
  return useLiveQuery(() => readDocs(db), [])
}

/** `undefined` while loading, `null` when there is no such doc. */
export function useDoc(id: string | undefined): DocWithReading | null | undefined {
  return useLiveQuery(async () => (id ? readDoc(id, db) : null), [id])
}

export function useDocFolders(): DocFolder[] | undefined {
  return useLiveQuery(async () => (await db.docFolders.toArray()).sort((a, b) => a.name.localeCompare(b.name)), [])
}

/** The stories of the page's Learning language with the User's own reading of each, last opened or added first. */
export function useStories(): StoryWithReading[] | undefined {
  return useInLanguage(useLiveQuery(() => readStories(db), []))
}

/** `undefined` while loading, `null` when there is no such story. */
export function useStory(id: string | undefined): StoryWithReading | null | undefined {
  return useLiveQuery(async () => (id ? readStory(id, db) : null), [id])
}

/** The questions of the page's Learning language with the User's own answer to each. */
export function useQuestions(): QuestionWithAnswer[] | undefined {
  return useInLanguage(useLiveQuery(() => readQuestions(db), []))
}

/** Every answer typed in practice, oldest first: of every Learning language, so pair it with useQuestions. */
export function useResponses(): QuestionResponse[] | undefined {
  return useLiveQuery(() => db.responses.orderBy('at').toArray(), [])
}

/** The User's Sentences in the page's Learning language, in no order: the page orders them (@lernzeit/core/sentences). */
export function useSentences(): Sentence[] | undefined {
  return useInLanguage(useLiveQuery(() => db.sentences.toArray(), []))
}

/** How often the User has seen each Sentence, of every Learning language. A record may outlive its Sentence, and is then ignored. */
export function useSentenceStudies(): SentenceStudy[] | undefined {
  return useLiveQuery(() => db.sentenceStudy.toArray(), [])
}

/** The grammar topics of the page's Learning language, oldest first. */
export function useGrammarTopics(): GrammarTopic[] | undefined {
  return useInLanguage(useLiveQuery(() => db.grammarTopics.orderBy('createdAt').toArray(), []))
}

/** `undefined` while loading, `null` when there is no such topic. */
export function useGrammarTopic(id: string | undefined): GrammarTopic | null | undefined {
  return useLiveQuery(async () => (id ? ((await db.grammarTopics.get(id)) ?? null) : null), [id])
}

/** How each exercise in the page's Learning language's grammar topics has gone. */
export function useExerciseStats(): ExerciseStat[] | undefined {
  const stats = useLiveQuery(() => db.exerciseStats.toArray(), [])
  const topics = useGrammarTopics()
  return useMemo(() => {
    if (!stats || !topics) return undefined
    const ids = new Set(topics.map((t) => t.id))
    return stats.filter((s) => ids.has(s.topicId))
  }, [stats, topics])
}

/** How each card does in each drill: of every Learning language, so pair it with useCards. */
export function useDrillStats(): DrillStat[] | undefined {
  return useLiveQuery(() => db.drillStats.toArray(), [])
}

/** Current time, refreshed every `intervalMs` while `enabled`. */
export function useNow(intervalMs = 1000, enabled = true): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!enabled) return
    const tick = () => setNow(Date.now())
    tick()
    // Align to the next whole second so clocks tick together.
    let interval: ReturnType<typeof setInterval> | undefined
    const align = setTimeout(() => {
      tick()
      interval = setInterval(tick, intervalMs)
    }, intervalMs - (Date.now() % intervalMs))
    const onVisible = () => document.visibilityState === 'visible' && tick()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(align)
      if (interval) clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [intervalMs, enabled])
  return now
}

/** Today's date key; updates itself at midnight. */
export function useToday(): string {
  const [today, setToday] = useState(() => dateKey())
  useEffect(() => {
    const id = setTimeout(() => setToday(dateKey()), nextMidnightMs(Date.now()) - Date.now() + 500)
    const onVisible = () => setToday(dateKey())
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [today])
  return today
}

const imageCache = new Map<string, { url: string; fit: ImageFit }>()

/** Object URL and fit for a stored image (cached, so lists do not flicker). */
export function useImage(imageId: string | undefined): { url?: string; fit?: ImageFit } {
  const cached = imageId ? imageCache.get(imageId) : undefined
  const image = useLiveQuery(() => (imageId && !cached ? db.images.get(imageId) : undefined), [imageId, cached])
  return useMemo(() => {
    if (!imageId) return {}
    if (cached) return cached
    if (!image) return {}
    const entry = { url: URL.createObjectURL(image.blob), fit: image.fit }
    imageCache.set(imageId, entry)
    return entry
  }, [imageId, cached, image])
}

export interface StudyQueue {
  queue: CardReview[]
  newWords: number
  newCount: number
  reviewCount: number
  learningCount: number
  total: number
  /** The cards that got a Direction for the first time today: their other Directions wait for another day. */
  started: ReadonlySet<string>
  loaded: boolean
}

/**
 * Today's review queue in the page's Learning language: what is due, and a few new words. `plan` keeps it
 * to some decks and directions; keep the same object between renders.
 */
export function useStudyQueue(plan?: Pick<ReviewPlan, 'deckIds' | 'directions'>, refreshMs = 60_000): StudyQueue {
  const today = useToday()
  const now = useNow(refreshMs)
  const reviews = useReviews()
  const decks = useDecks()
  const cards = useCards()
  const logs = useLoadedLogsSince(today)
  return useMemo(() => {
    if (!reviews || !cards || !logs) {
      return { queue: [], newWords: 0, newCount: 0, reviewCount: 0, learningCount: 0, total: 0, started: new Set<string>(), loaded: false }
    }
    const created = new Map(cards.map((c) => [c.id, c.createdAt]))
    const usage = usageToday(logs, today, reviews)
    const { queue, counts } = buildQueue({
      reviews,
      decks,
      usage,
      now,
      createdAt: (id) => created.get(id),
      newLimit: NEW_WORDS_PER_DAY,
      plan,
    })
    return { queue, ...counts, started: startedToday(usage), loaded: true }
  }, [reviews, cards, decks, logs, today, now, plan])
}

/** The browser's voices of a Learning language. They load asynchronously, so a change renders again. */
export function useVoices(code: LanguageCode) {
  const [, setLoads] = useState(0)
  useEffect(() => onVoicesChanged(() => setLoads((n) => n + 1)), [])
  return browserVoices(code)
}
