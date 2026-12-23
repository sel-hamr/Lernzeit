import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getActiveTimer, getSettings, KV_KEYS, LernzeitDB, updateSettings } from '@/db/db'
import { getDeviceId } from '@/sync/device'
import { setFetch } from '@/sync/api'
import { signedIn, useTestCloud } from '@/test/cloud'
import { seedGerman } from '@/test/fixtures'
import { loadPack, packLevels } from '@/languages'
import { addStarterConjugations, syncStarterTopics } from './languages'
import { MINUTE } from '@lernzeit/core/time'
import { completePhase, pauseTimer, resumeTimer, startTimer, stopTimer, getPendingNote, resolvePendingNote, recordReviewTime } from './timer'
import { createDeck, deleteCard, deleteDeck, gradeReview, moveCard, quickAddCard, saveCard, undoGrade, updateDeck } from './cards'
import { saveDrillAnswer } from './drills'
import { savePracticeRun } from './practice'
import type { PracticeRun, Sentence } from '@lernzeit/core/types'
import { markSentenceSeen } from './sentences'
import { DEFAULT_GROUP, deleteTopic, saveExerciseAnswer, saveTopic, STARTER_GRAMMAR_VERSION } from './grammar'
import { createTask, setColumnOrder, toggleTaskDone } from './tasks'
import { recordTimeZone } from './timeZone'
import { exportBackup, importCsvRows, parseCardPack, parseCardsCsv, prepareCardPack, restoreBackup, writeCardPack } from './io'
import { markStoryOpened, markStoryRead, parseLevel, readStory, saveStory } from './stories'
import { createPrivateTopic, readTopics, updateTopic } from './topics'
import { readDoc, saveDoc, setDocPinned } from './docs'
import { DOC_ROOT } from '@lernzeit/core/docs'
import { uniformGoals } from '@lernzeit/core/goals'
import { recordGrammarTime, recordQuestionTime, recordReadingTime } from './timer'
import { DEFAULT_SET, deleteQuestion, parseWords, readQuestions, saveMyAnswer, saveQuestion, saveResponse } from './questions'
import { formsOf } from '@lernzeit/core/conjugation'
import { tensesOf } from '@lernzeit/core/wordCards'
import { drillQuestions, pickRound } from '@lernzeit/core/drills'
import { buildTopicRound, exerciseProblem, parseExercise, parseInline, parseRule, wordsOf } from '@lernzeit/core/grammar'
import { groupBySet } from '@lernzeit/core/questions'
import { alignTranslation, annotate, buildLexicon, coverage, splitParagraphs } from '@lernzeit/core/reader'
import { clearClips, clipKey, readClip, saveClip } from './clips'
import { removeThorsten } from './voice'

let database: LernzeitDB
let counter = 0

/** A second database signed in to the in-memory cloud, as restoring a backup needs. */
async function signedInDb(): Promise<LernzeitDB> {
  return signedIn(new LernzeitDB(`test-${counter++}`))
}

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min)

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(at(2026, 10, 14, 14, 2))
  useTestCloud()
  database = new LernzeitDB(`test-${counter++}`)
  await seedGerman(database)
})

afterEach(async () => {
  setFetch()
  vi.useRealTimers()
  await database.delete()
})

async function germanId() {
  return (await database.topics.orderBy('order').first())!.id
}

/** The German pack's grammar topics at every level, as they are installed. */
async function germanTopics() {
  return packLevels(await loadPack(), ['A1', 'A2', 'B1']).topics
}

describe('German pack', () => {
  it('counts toward one German topic, with half an hour a day', async () => {
    // The goal is the User's own Goal for the topic.
    const topics = await readTopics(database)
    expect(topics.map((t) => [t.name, t.goalMinutes.mon])).toEqual([
      ['German', 30],
      ['AI', 120],
    ])
  })

  it('loads the starter pack with My Words first and nothing twice', async () => {
    const decks = await database.decks.orderBy('order').toArray()
    const count = async (deckId: string) => database.cards.where('deckId').equals(deckId).count()
    expect(decks.map((d) => d.name)).toEqual(['My Words', 'German Top Words', 'German Everyday Sentences', 'AI terms'])
    expect(await count('my-words')).toBe(53)
    expect(await count('german-top-words')).toBe(601 - 39)
    expect(await count('german-everyday-sentences')).toBe(56 - 2)
    expect(await database.cards.count()).toBe(657 + 12)
    // Words from the personal list moved out of the big deck.
    expect((await database.cards.get('de-0040'))?.deckId).toBe('my-words')
    // German decks count review time toward German.
    const german = (await database.topics.orderBy('order').first())!
    expect(decks.slice(0, 3).every((d) => d.topicId === german.id)).toBe(true)
  })

  it('keeps emoji pictures, uses illustrations where it has them, and asks picture questions for nouns only', async () => {
    const dog = (await database.cards.get('de-0224'))!
    expect(dog).toMatchObject({ german: 'Hund', gender: 'der', emoji: '🐕', partOfSpeech: 'noun' })
    const directions = async (id: string) => (await database.reviews.where('cardId').equals(id).toArray()).map((r) => r.direction).sort()
    expect(await directions('de-0224')).toEqual(['deToEn', 'enToDe', 'imageToDe'])
    // gehen has 🚶, but a walking emoji could be several verbs.
    expect(await directions('de-0263')).toEqual(['deToEn', 'enToDe'])
    // Everyday sentences do not practise from the picture.
    expect(await directions('de-0603')).toEqual(['deToEn', 'enToDe'])
    const apple = (await database.cards.get('de-0046'))!
    expect(apple.imageId).toBeDefined()
    expect((await database.images.get(apple.imageId!))?.blob.type).toBe('image/svg+xml')
  })

})

describe('card packs', () => {
  it('rejects files that are not packs, with a readable reason', () => {
    expect(() => parseCardPack({ hello: 1 })).toThrow('not a Lernzeit card pack')
    expect(() => parseCardPack({ format: 'lernzeit-cards', version: 1, decks: [{ id: 'a', name: 'A' }], cards: [{ deckId: 'b', english: 'x', german: 'y' }] })).toThrow('unknown deck')
  })

  it('imports a pack into a new deck and skips cards it already has', async () => {
    const pack = parseCardPack({
      format: 'lernzeit-cards',
      version: 1,
      decks: [{ id: 'animals', name: 'Animals', topic: 'German', directions: { imageToDe: true, enToDe: true, deToEn: false } }],
      cards: [
        { id: 'a-1', deckId: 'animals', english: 'fox', german: 'Fuchs', gender: 'der', partOfSpeech: 'noun', emoji: '🦊' },
        { id: 'a-2', deckId: 'animals', english: 'owl', german: 'Eule', gender: 'die', partOfSpeech: 'noun', emoji: null },
      ],
    })
    const first = await writeCardPack(await prepareCardPack(pack), {}, database)
    expect(first).toEqual({ cards: 2, skipped: 0, newDecks: 1 })
    const again = await writeCardPack(await prepareCardPack(pack), {}, database)
    expect(again).toEqual({ cards: 0, skipped: 2, newDecks: 0 })
    expect((await database.reviews.where('cardId').equals('a-1').toArray()).map((r) => r.direction).sort()).toEqual(['enToDe', 'imageToDe'])
    expect((await database.reviews.where('cardId').equals('a-2').toArray()).map((r) => r.direction)).toEqual(['enToDe'])
  })

  it('imports a verb with its conjugation, tidied', async () => {
    const pack = parseCardPack({
      format: 'lernzeit-cards',
      version: 1,
      decks: [{ id: 'verbs', name: 'Verbs' }],
      cards: [{ id: 'v-1', deckId: 'verbs', english: 'to swim', german: 'schwimmen', conjugation: { present: 'schwimme,schwimmst, schwimmt, schwimmen, schwimmt, schwimmen', past: ' ' } }],
    })
    await writeCardPack(await prepareCardPack(pack), {}, database)
    expect((await database.cards.get('v-1'))?.conjugation).toEqual({ present: 'schwimme, schwimmst, schwimmt, schwimmen, schwimmt, schwimmen' })
  })
})

describe('device settings', () => {
  it('keeps theme and voice in deviceSettings, away from the synced settings', async () => {
    await updateSettings({ theme: 'dark', pomodoroFocus: 40 }, database)
    expect((await database.kv.get(KV_KEYS.deviceSettings))?.value).toEqual({ theme: 'dark' })
    expect((await database.kv.get(KV_KEYS.settings))?.value).toMatchObject({ pomodoroFocus: 40 })
    expect((await database.kv.get(KV_KEYS.settings))?.value).not.toHaveProperty('theme')
    expect(await getSettings(database)).toMatchObject({ theme: 'dark', pomodoroFocus: 40 })
  })

  it('reads device settings from the old settings row until deviceSettings exists', async () => {
    await database.kv.put({ key: KV_KEYS.settings, value: { theme: 'dark', speechRate: 1.2 } })
    expect(await getSettings(database)).toMatchObject({ theme: 'dark', speechRate: 1.2 })
    await updateSettings({ theme: 'light' }, database)
    expect(await getSettings(database)).toMatchObject({ theme: 'light', speechRate: 1.2 })
  })

  it('gives every concurrent first call the same device id', async () => {
    const ids = await Promise.all([getDeviceId(database), getDeviceId(database), getDeviceId(database)])
    expect(new Set(ids).size).toBe(1)
    expect(await getDeviceId(database)).toBe(ids[0])
  })

  it('marks a new timer with the device that started it', async () => {
    await startTimer({ topicId: await germanId(), mode: 'free' }, database)
    expect((await getActiveTimer(database))?.deviceId).toBe(await getDeviceId(database))
  })

  it('saves the same session ids when another device stops the run', async () => {
    await startTimer({ topicId: await germanId(), mode: 'free' }, database)
    const timer = (await getActiveTimer(database))!
    await database.kv.put({ key: KV_KEYS.activeTimer, value: { ...timer, deviceId: 'phone' } })
    vi.setSystemTime(at(2026, 10, 14, 14, 32))
    await stopTimer(database)
    expect((await database.sessions.toArray()).map((s) => s.id)).toEqual([`${timer.runId}:${timer.cycle}:0`])
  })
})

describe('focus timer', () => {
  it('saves a stopped run as a session and leaves a note prompt', async () => {
    const topicId = await germanId()
    await startTimer({ topicId, mode: 'free' }, database)
    vi.setSystemTime(at(2026, 10, 14, 14, 47))
    const saved = await stopTimer(database)
    expect(saved?.minutes).toBe(45)
    const sessions = await database.sessions.toArray()
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ topicId, date: '2026-10-14', minutes: 45, source: 'timer' })
    expect(await getActiveTimer(database)).toBeUndefined()

    await resolvePendingNote('Akkusativ after für, durch, gegen, ohne, um.', database)
    expect((await database.sessions.get(sessions[0].id))?.note).toContain('Akkusativ')
    expect(await getPendingNote(database)).toBeUndefined()
  })

  it('keeps running after a "refresh" because state lives in the database', async () => {
    const topicId = await germanId()
    await startTimer({ topicId, mode: 'countdown', targetMinutes: 45 }, database)
    // A new connection is what a reloaded tab would see.
    const reopened = new LernzeitDB(database.name)
    vi.setSystemTime(at(2026, 10, 14, 14, 30))
    const timer = await getActiveTimer(reopened)
    expect(timer?.topicId).toBe(topicId)
    expect(timer?.startedAt).toBe(at(2026, 10, 14, 14, 2).getTime())
    reopened.close()
  })

  it('excludes paused time from the saved minutes', async () => {
    const topicId = await germanId()
    await startTimer({ topicId, mode: 'free' }, database)
    vi.setSystemTime(at(2026, 10, 14, 14, 12))
    await pauseTimer(database)
    vi.setSystemTime(at(2026, 10, 14, 14, 42))
    await resumeTimer(database)
    vi.setSystemTime(at(2026, 10, 14, 14, 52))
    const saved = await stopTimer(database)
    expect(saved?.minutes).toBe(20)
  })

  it('completes a countdown at its end time even if checked late, exactly once', async () => {
    const topicId = await germanId()
    await startTimer({ topicId, mode: 'countdown', targetMinutes: 25 }, database)
    const timer = (await getActiveTimer(database))!
    vi.setSystemTime(at(2026, 10, 14, 16, 0)) // came back much later
    const outcome = await completePhase({ runId: timer.runId, cycle: 1, phase: 'focus' }, database)
    expect(outcome?.kind).toBe('countdown-done')
    const again = await completePhase({ runId: timer.runId, cycle: 1, phase: 'focus' }, database)
    expect(again).toBeNull()
    const sessions = await database.sessions.toArray()
    expect(sessions).toHaveLength(1)
    expect(sessions[0].minutes).toBe(25)
    expect(sessions[0].end).toBe(at(2026, 10, 14, 14, 27).getTime())
  })

  it('runs pomodoro focus → break → ready for round 2', async () => {
    const topicId = await germanId()
    await startTimer({ topicId, mode: 'pomodoro' }, database)
    let timer = (await getActiveTimer(database))!
    vi.setSystemTime(at(2026, 10, 14, 14, 27))
    expect((await completePhase({ runId: timer.runId, cycle: 1, phase: 'focus' }, database))?.kind).toBe('focus-done')
    timer = (await getActiveTimer(database))!
    expect(timer.phase).toBe('break')
    vi.setSystemTime(at(2026, 10, 14, 14, 32))
    expect((await completePhase({ runId: timer.runId, cycle: 1, phase: 'break' }, database))?.kind).toBe('break-done')
    timer = (await getActiveTimer(database))!
    expect(timer).toMatchObject({ phase: 'focus', cycle: 2 })
    expect(timer.pausedAt).toBeDefined()
    expect((await database.sessions.toArray()).map((s) => s.minutes)).toEqual([25])
  })

  it('splits a run across midnight between the two days', async () => {
    vi.setSystemTime(at(2026, 10, 14, 23, 30))
    const topicId = await germanId()
    await startTimer({ topicId, mode: 'free' }, database)
    vi.setSystemTime(at(2026, 10, 15, 0, 20))
    await stopTimer(database)
    const sessions = await database.sessions.orderBy('start').toArray()
    expect(sessions.map((s) => [s.date, s.minutes])).toEqual([
      ['2026-10-14', 30],
      ['2026-10-15', 20],
    ])
  })

  it('saves the previous run when a new timer starts', async () => {
    const topicId = await germanId()
    await startTimer({ topicId, mode: 'free' }, database)
    vi.setSystemTime(at(2026, 10, 14, 14, 32))
    const ai = (await database.topics.orderBy('order').last())!.id
    await startTimer({ topicId: ai, mode: 'free' }, database)
    expect((await database.sessions.toArray()).map((s) => s.minutes)).toEqual([30])
    expect((await getActiveTimer(database))?.topicId).toBe(ai)
  })

  it('records flashcard review time idempotently', async () => {
    const topicId = await germanId()
    const start = at(2026, 10, 14, 9).getTime()
    await recordReviewTime({ runId: 'rv', topicId, start, end: start + 5 * MINUTE, minutes: 4 }, database)
    await recordReviewTime({ runId: 'rv', topicId, start, end: start + 9 * MINUTE, minutes: 8 }, database)
    const sessions = await database.sessions.toArray()
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ minutes: 8, source: 'flashcards' })
  })

  it('does not keep runs under half a minute', async () => {
    const topicId = await germanId()
    await startTimer({ topicId, mode: 'free' }, database)
    vi.setSystemTime(new Date(at(2026, 10, 14, 14, 2).getTime() + 10_000))
    expect(await stopTimer(database)).toBeNull()
    expect(await database.sessions.count()).toBe(0)
    expect(await database.kv.get(KV_KEYS.pendingNote)).toBeUndefined()
  })
})

describe('flashcards', () => {
  it('quick add splits the article and tags the card incomplete', async () => {
    const deck = (await database.decks.orderBy('order').first())!
    const card = await quickAddCard({ english: 'dog', german: 'der Hund', deckId: deck.id }, database)
    expect(card).toMatchObject({ german: 'Hund', gender: 'der', tags: ['incomplete'] })
    // No picture yet, so image → German is skipped.
    const reviews = await database.reviews.where('cardId').equals(card.id).toArray()
    expect(reviews.map((r) => r.direction).sort()).toEqual(['deToEn', 'enToDe'])
  })

  it('keeps an image a doc still shows when the card that had it is deleted, alone or with its deck', async () => {
    const deck = await createDeck({ name: 'Bilder', language: 'de' }, database)
    const image = (id: string) => ({ id, blob: new Blob(['x'], { type: 'image/png' }), width: 1, height: 1, fit: 'cover' as const })
    await database.images.bulkAdd([image('shared'), image('alone'), image('deck-shared')])
    const card = await quickAddCard({ english: 'dog', german: 'Hund', deckId: deck.id }, database)
    const other = await quickAddCard({ english: 'cat', german: 'Katze', deckId: deck.id }, database)
    const third = await quickAddCard({ english: 'cow', german: 'Kuh', deckId: deck.id }, database)
    await database.cards.update(card.id, { imageId: 'shared' })
    await database.cards.update(other.id, { imageId: 'alone' })
    await database.cards.update(third.id, { imageId: 'deck-shared' })
    await database.docs.add({ id: 'doc', folderId: 'root', title: 'Hund', body: '![dog](image:shared) ![cow](image:deck-shared)', tags: [], createdAt: 1, updatedAt: 1 })

    await deleteCard(card.id, database)
    await deleteCard(other.id, database)
    expect(await database.images.get('shared')).toBeDefined()
    expect(await database.images.get('alone')).toBeUndefined()

    await deleteDeck(deck.id, database)
    expect(await database.cards.get(third.id)).toBeUndefined()
    expect(await database.images.get('deck-shared')).toBeDefined()
  })

  it('creates review rows for enabled directions and a cloze row for cloze cards', async () => {
    const deck = (await database.decks.orderBy('order').first())!
    const cloze = await saveCard({ deckId: deck.id, type: 'cloze', english: 'The dog plays.', german: 'Der Hund {{spielt}}.', tags: [] }, { kind: 'keep' }, undefined, database)
    expect((await database.reviews.where('cardId').equals(cloze.id).toArray()).map((r) => r.direction)).toEqual(['cloze'])
  })

  it('grades with FSRS, logs the review and can undo it', async () => {
    const review = (await database.reviews.toArray())[0]
    const result = (await gradeReview(review.id, 3, 4000, database))!
    expect(result.next.state).not.toBe(0)
    expect(result.next.due).toBeGreaterThan(Date.now())
    expect(await database.reviewLogs.count()).toBe(1)
    await undoGrade(result.previous, result.logId, database)
    expect((await database.reviews.get(review.id))?.state).toBe(0)
    expect(await database.reviewLogs.count()).toBe(0)
  })

  it('moves a card with its progress and adds the directions the new deck practises', async () => {
    const from = await createDeck({ name: 'Words only', language: 'de' }, database)
    await database.decks.update(from.id, { directions: { imageToDe: false, enToDe: true, deToEn: false } })
    const to = await createDeck({ name: 'Pictures', language: 'de' }, database)
    const card = await saveCard(
      { deckId: from.id, type: 'word', english: 'dog', german: 'Hund', gender: 'der', partOfSpeech: 'noun', emoji: '🐕', tags: [] },
      { kind: 'keep' },
      undefined,
      database,
    )
    const [review] = await database.reviews.where('cardId').equals(card.id).toArray()
    const { next } = (await gradeReview(review.id, 3, 4000, database))!

    await moveCard(card.id, to.id, database)
    expect((await database.cards.get(card.id))?.deckId).toBe(to.id)
    const reviews = await database.reviews.where('cardId').equals(card.id).toArray()
    expect(reviews.map((r) => [r.direction, r.deckId]).sort()).toEqual([['enToDe', to.id], ['imageToDe', to.id]])
    expect(reviews.find((r) => r.direction === 'enToDe')).toMatchObject({ state: next.state, due: next.due })

    // An unknown deck leaves the card where it is.
    await moveCard(card.id, 'nowhere', database)
    expect((await database.cards.get(card.id))?.deckId).toBe(to.id)
  })

  it('imports CSV rows, creating unknown decks', async () => {
    const csv = 'english,german,gender,plural,example_de,example_en,tags,deck\n' +
      'dog,Hund,der,die Hunde,Der Hund spielt.,The dog plays.,"Animals, A1",German A1\n' +
      'cat,die Katze,,die Katzen,,,Animals,Tiere\n' +
      ',missing english,,,,,,\n'
    const preview = parseCardsCsv(csv, 'de')
    const verbs = parseCardsCsv('english,german,present\nto go,gehen,"gehe, gehst, geht, gehen, geht, gehen"\n', 'de')
    expect(verbs.rows[0].conjugation).toEqual({ present: 'gehe, gehst, geht, gehen, geht, gehen' })
    expect(preview.rows).toHaveLength(2)
    expect(preview.skipped).toHaveLength(1)
    expect(preview.rows[1]).toMatchObject({ german: 'Katze', gender: 'die', tags: ['Animals'] })
    const deck = (await database.decks.orderBy('order').first())!
    const result = await importCsvRows(preview.rows, deck.id, 'de', database)
    expect(result).toEqual({ cards: 2, newDecks: 2 })
    expect(await database.decks.filter((d) => d.name === 'Tiere').count()).toBe(1)
  })
})

describe('the Learning language of a Deck', () => {
  const word = (deckId: string) => ({ deckId, type: 'word' as const, english: 'dog', german: 'chien', tags: [] })

  it('is stored when the Deck is made and stays when the Deck is edited', async () => {
    const deck = await createDeck({ name: 'Animaux', language: 'fr' }, database)
    expect(deck.language).toBe('fr')
    await updateDeck(deck.id, { name: 'Les animaux', directions: { imageToDe: true, enToDe: true, deToEn: true } }, database)
    expect(await database.decks.get(deck.id)).toMatchObject({ name: 'Les animaux', language: 'fr' })
  })

  it('keeps cards among Decks of the same one', async () => {
    const french = await createDeck({ name: 'Animaux', language: 'fr' }, database)
    const more = await createDeck({ name: 'Mots', language: 'fr' }, database)
    const german = await createDeck({ name: 'Tiere', language: 'de' }, database)
    // Decks from before there were several languages store none, and are German.
    await database.decks.add({ ...german, id: 'old', name: 'Alt', language: undefined })
    const card = await saveCard(word(french.id), { kind: 'keep' }, undefined, database)

    const refusal = 'Cards move only between decks of the same language: "Alt" is German, and the card is French.'
    await expect(moveCard(card.id, 'old', database)).rejects.toThrow(refusal)
    await expect(saveCard(word('old'), { kind: 'keep' }, card.id, database)).rejects.toThrow(refusal)
    expect((await database.cards.get(card.id))?.deckId).toBe(french.id)

    await moveCard(card.id, more.id, database)
    expect((await database.cards.get(card.id))?.deckId).toBe(more.id)
    const hund = await saveCard({ ...word(german.id), german: 'Hund' }, { kind: 'keep' }, undefined, database)
    await saveCard({ ...word('old'), german: 'Hund' }, { kind: 'keep' }, hund.id, database)
    expect((await database.cards.get(hund.id))?.deckId).toBe('old')
  })

  it('decides which Decks a CSV import goes to: a name counts only inside one language', async () => {
    const german = await createDeck({ name: 'Food', language: 'de' }, database)
    const csv = 'french,english,kind,gender,feminine,future,deck\n' +
      'le pain,bread,,,,,Food\n' +
      'beau,beautiful,adjective,,belle,,food\n' +
      "l'école,school,noun,f,,,\n" +
      'aller,to go,verb,,,"irai, iras, ira, irons, irez, iront",Food\n'
    const { rows } = parseCardsCsv(csv, 'fr')
    const fallback = await createDeck({ name: 'Mots', language: 'fr' }, database)
    expect(await importCsvRows(rows, fallback.id, 'fr', database)).toEqual({ cards: 4, newDecks: 1 })
    const french = (await database.decks.toArray()).find((d) => d.name === 'Food' && d.language === 'fr')!
    expect(await database.cards.where('deckId').equals(french.id).count()).toBe(3)
    expect(await database.cards.where('deckId').equals(german.id).count()).toBe(0)
    const cards = await database.cards.toArray()
    expect(cards.find((c) => c.german === 'beau')).toMatchObject({ feminine: 'belle', partOfSpeech: 'adjective' })
    expect(cards.find((c) => c.german === "l'école")).toMatchObject({ nounGender: 'f', partOfSpeech: 'noun', deckId: fallback.id })
    expect(cards.find((c) => c.german === 'aller')?.conjugation).toEqual({ future: 'irai, iras, ira, irons, irez, iront' })
  })

  it('is the one each card pack Deck names, matched here by id or by name in that language', async () => {
    const german = await createDeck({ name: 'Animals', language: 'de' }, database)
    const french = await createDeck({ name: 'Animaux', language: 'fr' }, database)
    const pack = parseCardPack({
      format: 'lernzeit-cards',
      version: 1,
      decks: [
        { id: 'fr-animals', name: 'Animals', language: 'fr' },
        { id: 'fr-animaux', name: 'animaux', language: 'fr' },
        { id: 'en-animals', name: 'Animals', language: 'en' },
        { id: german.id, name: 'Something else', language: 'de' },
      ],
      cards: [
        { id: 'c-1', deckId: 'fr-animals', english: 'fox', german: 'le renard' },
        { id: 'c-2', deckId: 'fr-animaux', english: 'cat', german: 'le chat' },
        { id: 'c-3', deckId: 'en-animals', english: 'ثعلب', german: 'fox' },
        { id: 'c-4', deckId: german.id, english: 'dog', german: 'Hund' },
      ],
    })
    expect(await writeCardPack(await prepareCardPack(pack), {}, database)).toMatchObject({ cards: 4, newDecks: 2 })
    expect(await database.decks.get('fr-animals')).toMatchObject({ name: 'Animals', language: 'fr' })
    expect(await database.decks.get('en-animals')).toMatchObject({ name: 'Animals', language: 'en' })
    expect(await database.cards.get('c-2')).toMatchObject({ deckId: french.id })
    expect(await database.cards.get('c-4')).toMatchObject({ deckId: german.id })
    expect(() => parseCardPack({ format: 'lernzeit-cards', version: 1, decks: [{ id: 'a', name: 'A', language: 'es' }], cards: [] })).toThrow('Deck "A" has an unknown language "es"')
  })

  it('is German for a card pack Deck that names none', async () => {
    const french = await createDeck({ name: 'Animals', language: 'fr' }, database)
    const pack = parseCardPack({ format: 'lernzeit-cards', version: 1, decks: [{ id: 'animals', name: 'Animals' }], cards: [{ id: 'a-1', deckId: 'animals', english: 'fox', german: 'Fuchs' }] })
    expect(await writeCardPack(await prepareCardPack(pack), {}, database)).toMatchObject({ cards: 1, newDecks: 1 })
    expect(await database.decks.get('animals')).toMatchObject({ language: 'de' })
    expect(await database.cards.where('deckId').equals(french.id).count()).toBe(0)
  })
})

describe('the Learning language of a story, Question and grammar topic', () => {
  const story = { title: 'Au parc', text: 'Le chat joue.', tags: [] }
  const question = { set: 'Travail', question: 'Que fais-tu ?', tags: [] }
  const topic = { title: 'Les articles', group: 'Noms', rule: 'le, la, les', examples: [], exercises: [], drill: undefined }

  it('is stored when it is made and stays when it is edited, whatever the User learns then', async () => {
    const { id: storyId } = await saveStory({ ...story, language: 'fr' }, undefined, database)
    const { id: questionId } = await saveQuestion({ ...question, language: 'fr' }, undefined, database)
    const { id: topicId } = await saveTopic({ ...topic, language: 'fr' }, undefined, database)
    await saveStory({ ...story, title: 'Dans le parc', language: 'de' }, storyId, database)
    await saveQuestion({ ...question, set: 'Le travail', language: 'de' }, questionId, database)
    await saveTopic({ ...topic, rule: 'le, la, l’, les', language: 'de' }, topicId, database)
    expect(await database.stories.get(storyId)).toMatchObject({ title: 'Dans le parc', language: 'fr' })
    expect(await database.questions.get(questionId)).toMatchObject({ set: 'Le travail', language: 'fr' })
    expect(await database.grammarTopics.get(topicId)).toMatchObject({ rule: 'le, la, l’, les', language: 'fr' })
  })

  it('stays unnamed on those from before there were several, which are German', async () => {
    const old = { createdAt: 1, updatedAt: 1 }
    await database.stories.put({ ...story, ...old, id: 'old' })
    await database.questions.put({ ...question, ...old, id: 'old' })
    await database.grammarTopics.put({ ...topic, ...old, id: 'old' })
    await saveStory({ ...story, title: 'Neu', language: 'fr' }, 'old', database)
    await saveQuestion({ ...question, set: 'Neu', language: 'fr' }, 'old', database)
    await saveTopic({ ...topic, title: 'Neu', language: 'fr' }, 'old', database)
    expect(await database.stories.get('old')).not.toHaveProperty('language')
    expect(await database.questions.get('old')).not.toHaveProperty('language')
    expect(await database.grammarTopics.get('old')).not.toHaveProperty('language')
  })
})

describe('tasks', () => {
  it('moves tasks between columns and marks them done', async () => {
    const a = await createTask({ title: 'A', status: 'todo', priority: 'high' }, database)
    const b = await createTask({ title: 'B', status: 'todo', priority: 'low' }, database)
    await setColumnOrder('doing', [b.id], database)
    expect((await database.tasks.get(b.id))?.status).toBe('doing')
    await toggleTaskDone(a.id, database)
    const done = await database.tasks.get(a.id)
    expect(done?.status).toBe('done')
    expect(done?.doneAt).toBeDefined()
  })
})

describe('stories', () => {
  it('keeps the order of the list, with every story linked to German', async () => {
    const stories = await database.stories.orderBy('createdAt').reverse().toArray()
    expect(stories).toHaveLength(103)
    // Newest first keeps the list's order: the longer first stories, then the easy ones by theme.
    expect(stories.slice(0, 4).map((s) => s.title)).toEqual(['Ein Tag in Berlin', 'Im Café', 'Der verlorene Schlüssel', 'Meine Familie'])
    expect(stories.at(-1)?.id).toBe('story-0103')
    expect(stories.every((s) => s.topicId === stories[0].topicId)).toBe(true)
    expect(await database.storyReading.count()).toBe(0)
    expect(stories[0].topicId).toBe(await germanId())
  })

  it('writes every starter story with starter words and a translation that lines up', async () => {
    const lexicon = buildLexicon(await database.cards.toArray())
    let words = 0
    let inDecks = 0
    for (const story of await database.stories.toArray()) {
      const result = coverage(splitParagraphs(story.text).map((p) => annotate(p, lexicon)), (piece) => (piece.cardIds.length ? 'new' : 'unknown'))
      // The rest are names and a few new words to add from the reader.
      expect(result.new / result.words, story.title).toBeGreaterThan(0.8)
      expect(alignTranslation(story.text, story.translation), story.title).not.toBeNull()
      words += result.words
      inDecks += result.new
    }
    expect(inDecks / words).toBeGreaterThan(0.9)
  })

  it('saves a story tidied up, and keeps its history when edited', async () => {
    expect(parseLevel(' b1')).toBe('B1')
    expect(parseLevel('D7')).toBeUndefined()
    const story = await saveStory({ language: 'de', title: '  Mein Tag ', text: '\nIch lerne Deutsch.\n', translation: '   ', level: 'B1', topicId: '', tags: ['me', ' me ', ''] }, undefined, database)
    expect(story).toMatchObject({ title: 'Mein Tag', text: 'Ich lerne Deutsch.', translation: undefined, level: 'B1', topicId: undefined, tags: ['me'] })
    await markStoryRead(story.id, database)
    await markStoryOpened(story.id, database)
    vi.setSystemTime(at(2026, 10, 15, 9, 0))
    const edited = await saveStory({ language: 'de', title: 'Mein Tag', text: 'Ich lerne viel Deutsch.', level: undefined, tags: [] }, story.id, database)
    expect(edited).toMatchObject({ id: story.id, createdAt: story.createdAt, text: 'Ich lerne viel Deutsch.' })
    expect(edited.updatedAt).toBeGreaterThan(story.updatedAt)
    // Reading it is the User's own, apart from the story: editing keeps it.
    expect(await readStory(story.id, database)).toMatchObject({ readCount: 1, openedAt: at(2026, 10, 14, 14, 2).getTime() })
    await expect(saveStory({ language: 'de', title: ' ', text: 'x', tags: [] }, undefined, database)).rejects.toThrow('title')
    await expect(saveStory({ language: 'de', title: 'x', text: ' ', tags: [] }, undefined, database)).rejects.toThrow('needs some text')
  })

  it('keeps the teaching notes when the story is edited', async () => {
    const note = { word: 'lerne', sentence: 'Ich lerne Deutsch.', baseForm: 'lernen', partOfSpeech: 'verb', translation: 'learn' }
    const story = await saveStory({ language: 'de', title: 'Mein Tag', text: 'Ich lerne Deutsch.', tags: [], words: [note] }, undefined, database)
    // The editor sends only its own fields.
    await saveStory({ language: 'de', title: 'Neu', text: story.text, level: 'A1', topicId: story.topicId, tags: story.tags }, story.id, database)
    expect(await database.stories.get(story.id)).toMatchObject({ title: 'Neu', words: [note] })
  })

  it('records reading time as one session that grows', async () => {
    const topicId = await germanId()
    const start = Date.now()
    const run = { runId: 'reading:1', topicId, start, title: 'Im Café' }
    await recordReadingTime({ ...run, end: start + 3 * MINUTE, minutes: 2 }, database)
    await recordReadingTime({ ...run, end: start + 6 * MINUTE, minutes: 5 }, database)
    const sessions = await database.sessions.where('runId').equals('reading:1').toArray()
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ minutes: 5, source: 'reading', note: 'Reading: Im Café', topicId })
  })

  it('backs up stories and restores backups made before stories', async () => {
    // Images go through FileReader, which Node does not have.
    await database.images.clear()
    const backup = await exportBackup(database)
    expect(backup.stories).toHaveLength(await database.stories.count())

    const other = await signedInDb()
    try {
      await restoreBackup(JSON.parse(JSON.stringify(backup)), other)
      expect((await other.stories.get('story-0001'))?.title).toBe('Ein Tag in Berlin')
      // JSON drops undefined fields, like a backup file from before stories.
      await restoreBackup(JSON.parse(JSON.stringify({ ...backup, stories: undefined })), other)
      expect(await other.stories.count()).toBe(0)
      expect(await other.cards.count()).toBe(backup.cards.length)
    } finally {
      await other.delete()
    }
  })
})

describe('questions', () => {
  it('holds its questions in sets', async () => {
    const questions = await database.questions.toArray()
    expect(questions).toHaveLength(45)
    expect(groupBySet(questions).map((g) => g.set)).toEqual([
      'Sich vorstellen',
      'Familie und Freunde',
      'Freizeit',
      'Arbeit und Schule',
      'Wohnen und Alltag',
      'Beim Arzt und auf dem Amt',
    ])
    expect(groupBySet(questions)[0].questions[0]).toMatchObject({ id: 'question-0001', question: 'Wie heißt du?', suggested: 'Ich heiße Anna.', level: 'A1' })
    // Every one is a question with its English and an example answer, and none has the user's answer yet.
    for (const q of questions) {
      expect(q.question, q.id).toMatch(/\?$/)
      expect(q.english && q.suggested, q.id).toBeTruthy()
      expect(q.words?.length, q.id).toBeGreaterThanOrEqual(4)
    }
    expect(await database.answers.count()).toBe(0)
  })

  it('saves a question tidied up, and keeps its date when edited', async () => {
    const question = await saveQuestion(
      { language: 'de', set: '  ', question: ' Was ist dein Beruf? ', english: ' ', suggested: '', level: 'a2' as 'A2', tags: ['x', ' x'] },
      undefined,
      database,
    )
    expect(question).toMatchObject({ set: DEFAULT_SET, question: 'Was ist dein Beruf?', english: undefined, suggested: undefined, words: undefined, level: 'A2', tags: ['x'] })
    expect(parseWords(' Lehrer, die  Ärztin;;\narbeiten als ')).toEqual(['Lehrer', 'die  Ärztin', 'arbeiten als'])
    const withWords = await saveQuestion({ language: 'de', set: 'Arbeit', question: 'Wo arbeitest du?', words: ['bei', ' die  Firma ', 'Bei', ''], tags: [] }, undefined, database)
    expect(withWords.words).toEqual(['bei', 'die Firma'])
    vi.setSystemTime(at(2026, 10, 15, 9, 0))
    await saveMyAnswer(question.id, ' Ich bin Entwickler. ', database)
    const edited = await saveQuestion({ ...question, language: 'de', set: ' Arbeit  und Schule ' }, question.id, database)
    expect(edited).toMatchObject({ id: question.id, set: 'Arbeit und Schule', createdAt: question.createdAt })
    // The User's own answer is kept apart from the question, tidied, and stays when it is edited.
    expect((await readQuestions(database)).find((q) => q.id === question.id)?.myAnswer).toBe('Ich bin Entwickler.')
    expect(edited.updatedAt).toBeGreaterThan(question.updatedAt)
    await expect(saveQuestion({ language: 'de', set: 'x', question: '  ', tags: [] }, undefined, database)).rejects.toThrow('needs some text')
  })

  it('keeps every typed answer, and deletes them with their question', async () => {
    const { id } = await saveQuestion({ language: 'de', set: 'Arbeit', question: 'Wo arbeitest du?', tags: [] }, undefined, database)
    expect(await saveResponse(id, '   ', database)).toBeUndefined()
    const first = await saveResponse(id, ' Ich arbeite in Berlin. ', database)
    vi.setSystemTime(at(2026, 10, 15, 9, 0))
    await saveResponse(id, 'Ich arbeite bei einer Firma.', database)
    await saveResponse('question-0001', 'Ich heiße Sam.', database)
    expect(first).toMatchObject({ questionId: id, text: 'Ich arbeite in Berlin.', at: at(2026, 10, 14, 14, 2).getTime() })
    expect(await database.responses.where('questionId').equals(id).count()).toBe(2)
    await deleteQuestion(id, database)
    expect(await database.responses.where('questionId').equals(id).count()).toBe(0)
    expect(await database.responses.count()).toBe(1)
  })

  it('records practice time as one session that grows', async () => {
    const topicId = await germanId()
    const start = Date.now()
    const run = { runId: 'questions:all:1', topicId, start, set: 'Freizeit' }
    await recordQuestionTime({ ...run, end: start + 2 * MINUTE, minutes: 2 }, database)
    await recordQuestionTime({ ...run, end: start + 4 * MINUTE, minutes: 4 }, database)
    const sessions = await database.sessions.where('runId').equals('questions:all:1').toArray()
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ minutes: 4, source: 'questions', note: 'Questions: Freizeit', topicId })
    await recordQuestionTime({ runId: 'questions:all:2', topicId, start, end: start + 2 * MINUTE, minutes: 2 }, database)
    expect((await database.sessions.where('runId').equals('questions:all:2').first())?.note).toBe('Questions')
  })

  it('backs up questions with their answers and restores backups made before questions', async () => {
    await database.images.clear()
    await saveResponse('question-0001', 'Ich heiße Sam.', database)
    const backup = await exportBackup(database)
    expect(backup.questions).toHaveLength(45)
    expect(backup.responses).toHaveLength(1)

    const other = await signedInDb()
    try {
      await restoreBackup(JSON.parse(JSON.stringify(backup)), other)
      expect((await other.responses.toArray()).map((r) => r.text)).toEqual(['Ich heiße Sam.'])
      expect(await other.questions.count()).toBe(45)
      await restoreBackup(JSON.parse(JSON.stringify({ ...backup, questions: undefined, responses: undefined })), other)
      expect(await other.questions.count()).toBe(0)
      expect(await other.responses.count()).toBe(0)
      expect(await other.stories.count()).toBe(backup.stories!.length)
      await expect(restoreBackup({ ...backup, responses: 'oops' }, other)).rejects.toThrow('broken "responses"')
    } finally {
      await other.delete()
    }
  })
})

describe('drills', () => {
  it('finds plenty to drill in the starter cards', async () => {
    const cards = await database.cards.toArray()
    const count = (kind: 'gender' | 'plural' | 'verbs') => cards.filter((c) => drillQuestions(c, kind).length).length
    expect(count('gender')).toBeGreaterThan(200)
    expect(count('plural')).toBeGreaterThan(200)
    expect(count('verbs')).toBe(139)
  })

  it('has a full conjugation for every starter verb', async () => {
    for (const card of (await database.cards.toArray()).filter((c) => c.verbForms)) {
      for (const tense of tensesOf('de')) expect(formsOf(card.conjugation?.[tense]), `${card.german} ${tense}`).toHaveLength(6)
    }
  })

  it('gives starter verbs saved before conjugations their tables, once', async () => {
    const verbs = (await database.cards.toArray()).filter((c) => c.conjugation)
    const [plain, changed, own] = verbs
    // As an install from before drills: no tables, and nothing done yet.
    await database.cards.bulkPut([
      { ...plain, conjugation: undefined },
      { ...changed, conjugation: undefined, verbForms: 'my own forms' },
      { ...own, conjugation: { present: 'my, own, table, of, six, forms' } },
    ])
    await database.kv.delete('starterConjugations')
    expect(await addStarterConjugations(database)).toBe(1)
    expect((await database.cards.get(plain.id))?.conjugation).toEqual(plain.conjugation)
    // A verb you changed or gave a table yourself is left alone.
    expect((await database.cards.get(changed.id))?.conjugation).toBeUndefined()
    expect((await database.cards.get(own.id))?.conjugation).toEqual({ present: 'my, own, table, of, six, forms' })
    await database.cards.put({ ...plain, conjugation: undefined })
    expect(await addStarterConjugations(database)).toBe(0)
  })

  it('keeps one stat per card and drill', async () => {
    const card = (await database.cards.toArray()).find((c) => c.gender)!
    await saveDrillAnswer(card.id, 'gender', false, database)
    vi.setSystemTime(at(2026, 10, 14, 15, 0))
    const stat = await saveDrillAnswer(card.id, 'gender', true, database)
    expect(stat).toEqual({ id: `${card.id}:gender`, cardId: card.id, drill: 'gender', right: 1, wrong: 1, score: 1, lastAt: at(2026, 10, 14, 15, 0).getTime() })
    await saveDrillAnswer(card.id, 'plural', true, database)
    expect(await database.drillStats.count()).toBe(2)
    // The word you got wrong leads the next round.
    const stats = new Map((await database.drillStats.where('drill').equals('gender').toArray()).map((s) => [s.cardId, s]))
    expect(pickRound(await database.cards.toArray(), 'gender', stats)[0].id).toBe(card.id)
  })

  it('deletes the stats with their card or deck', async () => {
    const [first, second] = (await database.cards.toArray()).filter((c) => c.gender)
    await saveDrillAnswer(first.id, 'gender', false, database)
    await saveDrillAnswer(second.id, 'plural', false, database)
    await deleteCard(first.id, database)
    expect((await database.drillStats.toArray()).map((s) => s.cardId)).toEqual([second.id])
    await deleteDeck(second.deckId, database)
    expect(await database.drillStats.count()).toBe(0)
  })

  it('backs up drill stats and restores backups made before drills', async () => {
    await database.images.clear()
    const card = (await database.cards.toArray()).find((c) => c.gender)!
    await saveDrillAnswer(card.id, 'gender', false, database)
    const backup = await exportBackup(database)
    expect(backup.drillStats).toHaveLength(1)

    const other = await signedInDb()
    try {
      await restoreBackup(JSON.parse(JSON.stringify(backup)), other)
      expect(await other.drillStats.get(`${card.id}:gender`)).toMatchObject({ wrong: 1, score: 2 })
      await restoreBackup(JSON.parse(JSON.stringify({ ...backup, drillStats: undefined })), other)
      expect(await other.drillStats.count()).toBe(0)
      await expect(restoreBackup({ ...backup, drillStats: {} }, other)).rejects.toThrow('broken "drillStats"')
    } finally {
      await other.delete()
    }
  })
})

describe('practice history', () => {
  const run = (patch: Partial<PracticeRun> = {}): PracticeRun => ({
    id: 'run-1',
    kind: 'all',
    start: Date.now(),
    end: Date.now() + 60_000,
    activeMs: 50_000,
    reviewed: 2,
    correct: 1,
    directions: ['enToDe'],
    decks: { d1: { ms: 50_000, reviewed: 2, correct: 1 } },
    day: '2026-10-14',
    ...patch,
  })

  it('saves a session after each rating and drops it once every rating is undone', async () => {
    await savePracticeRun(run({ reviewed: 1, correct: 1 }), database)
    await savePracticeRun(run(), database)
    expect(await database.practiceRuns.toArray()).toEqual([run()])
    await savePracticeRun(run({ reviewed: 0, correct: 0, activeMs: 0, decks: {} }), database)
    expect(await database.practiceRuns.count()).toBe(0)
  })

  it('backs up sessions and restores backups made before practice history', async () => {
    await database.images.clear()
    await savePracticeRun(run(), database)
    const backup = await exportBackup(database)
    expect(backup.practiceRuns).toEqual([run()])

    const other = await signedInDb()
    try {
      await restoreBackup(JSON.parse(JSON.stringify(backup)), other)
      expect(await other.practiceRuns.get('run-1')).toEqual(run())
      await restoreBackup(JSON.parse(JSON.stringify({ ...backup, practiceRuns: undefined })), other)
      expect(await other.practiceRuns.count()).toBe(0)
      await expect(restoreBackup({ ...backup, practiceRuns: {} }, other)).rejects.toThrow('broken "practiceRuns"')
    } finally {
      await other.delete()
    }
  })
})

describe('grammar', () => {
  it('has well-formed starter topics: unique ids, a rule, examples and exercises that parse', async () => {
    const topics = await germanTopics()
    expect(topics.length).toBeGreaterThanOrEqual(25)
    const ids = topics.flatMap((t) => [t.id, ...t.exercises.map((e) => e.id)])
    expect(new Set(ids).size).toBe(ids.length)
    for (const t of topics) {
      expect(t.title && t.english && t.summary && t.level, t.id).toBeTruthy()
      expect(parseRule(t.rule).length, t.id).toBeGreaterThan(0)
      expect(t.examples.length, t.id).toBeGreaterThanOrEqual(3)
      expect(t.exercises.length, t.id).toBeGreaterThanOrEqual(12)
      for (const e of t.exercises) {
        expect(exerciseProblem(e.text), `${e.id} ${e.text}`).toBeUndefined()
        // Every exercise says why its answer is right; all but rewrites have their English.
        expect(e.why, e.id).toBeTruthy()
        const form = parseExercise(e.text)!
        if (form.type !== 'write') expect(e.en, e.id).toBeTruthy()
        // A choice never repeats, and its right answer is not also a wrong one.
        if (form.type === 'gap') expect(new Set(form.wrong).size, e.id).toBe(form.wrong.length)
        // A mistake really is one.
        if (form.type === 'mistake') expect(form.answers, e.id).not.toContain(form.shown)
        // Every right order uses the same words.
        if (form.type === 'order') {
          const words = (s: string) => wordsOf(s).map((w) => w.toLowerCase()).sort().join(' ')
          for (const other of form.answers) expect(words(other), e.id).toBe(words(form.answers[0]))
        }
      }
      // Each topic mixes kinds of exercise.
      expect(new Set(t.exercises.map((e) => parseExercise(e.text)!.type)).size, t.id).toBeGreaterThanOrEqual(3)
      for (const block of parseRule(t.rule)) {
        // Every table row has as many cells as its header.
        if (block.type === 'table') for (const row of block.rows) expect(row.length, `${t.id}: ${row.join(' | ')}`).toBe(block.header.length)
        // Bold and italic markers pair up, so none shows as a stray *.
        const texts = block.type === 'table' ? [...block.header, ...block.rows.flat()] : block.type === 'list' ? block.items : [block.text]
        for (const text of texts) expect(parseInline(text).some((p) => p.text.includes('*')), `${t.id}: ${text}`).toBe(false)
      }
    }
  })

  it('installs the topics once in a German install from before packs', async () => {
    const all = (await germanTopics()).length
    // As seeded before the grammar course: no topics, and the grammar never synced.
    await database.grammarTopics.clear()
    await database.kv.delete(KV_KEYS.starterGrammar)
    await database.kv.put({ key: KV_KEYS.seeded, value: Date.now() })
    expect(await syncStarterTopics(database)).toEqual({ added: all, updated: 0 })
    await deleteTopic('grammar-005', database)
    // Once means once: a deleted topic stays deleted.
    expect(await syncStarterTopics(database)).toEqual({ added: 0, updated: 0 })
    expect(await database.grammarTopics.count()).toBe(all - 1)
  })

  it('leaves a new install without topics: the packs bring their own', async () => {
    const fresh = new LernzeitDB(`test-${counter++}`)
    try {
      expect(await syncStarterTopics(fresh)).toEqual({ added: 0, updated: 0 })
      expect(await fresh.grammarTopics.count()).toBe(0)
    } finally {
      await fresh.delete()
    }
  })

  it('updates starter topics you did not edit to a newer version, keeping scores', async () => {
    const plain = (await database.grammarTopics.get('grammar-001'))!
    const edited = (await database.grammarTopics.get('grammar-002'))!
    // As installed by an older version: fewer exercises, no explanations, one exercise since removed.
    const old = { ...plain, exercises: [...plain.exercises.slice(0, 3).map(({ id, text, en }) => ({ id, text, en })), { id: 'grammar-001-99', text: 'Alt {{x}}.' }] }
    await database.grammarTopics.put(old)
    await saveTopic({ ...edited, language: 'de', summary: 'My own words' }, edited.id, database)
    await saveExerciseAnswer('grammar-001', 'grammar-001-01', false, database)
    await saveExerciseAnswer('grammar-001', 'grammar-001-99', false, database)
    await deleteTopic('grammar-003', database)
    await database.kv.put({ key: 'starterGrammar', value: STARTER_GRAMMAR_VERSION - 1 })

    expect(await syncStarterTopics(database)).toEqual({ added: 0, updated: 1 })
    expect((await database.grammarTopics.get('grammar-001'))!).toMatchObject({ exercises: plain.exercises, createdAt: plain.createdAt, updatedAt: plain.createdAt })
    expect((await database.grammarTopics.get('grammar-002'))!.summary).toBe('My own words')
    expect(await database.grammarTopics.get('grammar-003')).toBeUndefined()
    // The score of a kept exercise stays; a removed exercise takes its score with it.
    expect(await database.exerciseStats.get('grammar-001-01')).toMatchObject({ wrong: 1 })
    expect(await database.exerciseStats.get('grammar-001-99')).toBeUndefined()
  })

  it('saves a topic tidied up, and drops the scores of removed exercises', async () => {
    const topic = await saveTopic(
      {
        language: 'de',
        title: '  Der  Dativ ',
        group: ' ',
        rule: ' Wem? ',
        examples: [{ de: ' Ich helfe dir. ', en: ' ' }, { de: '' }],
        exercises: [{ id: 'x1', text: 'Ich helfe {{dir}}.' }, { id: 'x2', text: 'Er hilft {{mir}}.' }],
        drill: undefined,
      },
      undefined,
      database,
    )
    expect(topic).toMatchObject({ title: 'Der Dativ', group: DEFAULT_GROUP, rule: 'Wem?', examples: [{ de: 'Ich helfe dir.' }] })
    expect(topic).not.toHaveProperty('drill')
    await saveExerciseAnswer(topic.id, 'x1', false, database)
    await saveExerciseAnswer(topic.id, 'x2', false, database)
    expect(await database.exerciseStats.get('x1')).toMatchObject({ topicId: topic.id, wrong: 1, score: 2 })
    await saveTopic({ ...topic, language: 'de', exercises: [topic.exercises[1]] }, topic.id, database)
    expect((await database.exerciseStats.toArray()).map((s) => s.id)).toEqual(['x2'])
    await deleteTopic(topic.id, database)
    expect(await database.exerciseStats.count()).toBe(0)
    await expect(saveTopic({ ...topic, language: 'de', title: ' ' }, undefined, database)).rejects.toThrow('title')
  })

  it('mixes questions about your cards into a linked topic', async () => {
    const gender = (await database.grammarTopics.get('grammar-001'))!
    const round = buildTopicRound({ topic: gender, exerciseStats: new Map(), cards: await database.cards.toArray(), drillStats: [] })
    expect(round.filter((i) => i.question.kind === 'exercise')).toHaveLength(12)
    expect(round.filter((i) => i.question.kind === 'gender')).toHaveLength(5)
    const past = (await database.grammarTopics.get('grammar-016'))!
    const verbs = buildTopicRound({ topic: past, exerciseStats: new Map(), cards: await database.cards.toArray(), drillStats: [] })
    expect(verbs.filter((i) => i.question.kind === 'verbs').every((i) => i.question.kind === 'verbs' && i.question.tense === 'past')).toBe(true)
  })

  it('records practice time as one session that grows', async () => {
    const topicId = await germanId()
    const start = Date.now()
    const run = { runId: 'grammar:t1:1', topicId, start, title: 'Der Dativ' }
    await recordGrammarTime({ ...run, end: start + 2 * MINUTE, minutes: 2 }, database)
    await recordGrammarTime({ ...run, end: start + 3 * MINUTE, minutes: 3 }, database)
    const sessions = await database.sessions.where('runId').equals(run.runId).toArray()
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ minutes: 3, source: 'grammar', note: 'Grammar: Der Dativ', topicId })
  })

  it('backs up topics with their scores, and restores backups made before grammar', async () => {
    await database.images.clear()
    await saveExerciseAnswer('grammar-001', 'grammar-001-01', false, database)
    const backup = await exportBackup(database)
    expect(backup.grammarTopics?.length).toBeGreaterThanOrEqual(25)
    const other = await signedInDb()
    try {
      await restoreBackup(JSON.parse(JSON.stringify(backup)), other)
      expect(await other.exerciseStats.get('grammar-001-01')).toMatchObject({ wrong: 1 })
      await restoreBackup(JSON.parse(JSON.stringify({ ...backup, grammarTopics: undefined, exerciseStats: undefined })), other)
      expect(await other.grammarTopics.count()).toBe(0)
      await expect(restoreBackup({ ...backup, grammarTopics: 'x' }, other)).rejects.toThrow('broken "grammarTopics"')
    } finally {
      await other.delete()
    }
  })
})

describe('speech clips', () => {
  const wav = (n: number) => new Blob([new Uint8Array(n)], { type: 'audio/wav' })

  it('keys clips by voice and trimmed text, so spacing does not make a new clip', () => {
    expect(clipKey('de_DE-thorsten-medium', '  der Hund ')).toBe(clipKey('de_DE-thorsten-medium', 'der Hund'))
    expect(clipKey('de_DE-thorsten-medium', 'der Hund')).not.toBe(clipKey('de_DE-thorsten-high', 'der Hund'))
  })

  it('reads back a saved clip and marks it as used', async () => {
    const key = clipKey('v', 'der Hund')
    expect(await readClip(key, database)).toBeUndefined()
    await saveClip(key, wav(8), database)
    vi.setSystemTime(at(2026, 10, 15, 9))
    expect((await readClip(key, database))?.size).toBe(8)
    expect((await database.clips.get(key))?.usedAt).toBe(at(2026, 10, 15, 9).getTime())
  })

  it('drops the least recently used clips once they pass the size limit', async () => {
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(at(2026, 10, 14, 15, i))
      await saveClip(`v:${i}`, wav(10), database, 30)
    }
    expect((await database.clips.toArray()).map((c) => c.key).sort()).toEqual(['v:2', 'v:3', 'v:4'])
    // Playing a clip keeps it.
    vi.setSystemTime(at(2026, 10, 14, 16))
    await readClip('v:2', database)
    await saveClip('v:5', wav(10), database, 30)
    expect((await database.clips.toArray()).map((c) => c.key).sort()).toEqual(['v:2', 'v:4', 'v:5'])
    // A clip bigger than the limit is still kept until the next one.
    await saveClip('v:big', wav(50), database, 30)
    expect((await database.clips.toArray()).map((c) => c.key)).toEqual(['v:big'])
    await clearClips(database)
    expect(await database.clips.count()).toBe(0)
  })

  it('leaves clips out of backups', async () => {
    await database.images.clear() // images go through FileReader, which Node does not have
    await saveClip('v:a', wav(1), database)
    expect(Object.keys(await exportBackup(database))).not.toContain('clips')
  })
})

describe('removing the Thorsten voice', () => {
  it('deletes its clips and settings, and its browser voice becomes the German one', async () => {
    await saveClip(clipKey('de_DE-thorsten-medium', 'der Hund'), new Blob(['wav']), database)
    await saveClip(clipKey('other-voice', 'der Hund'), new Blob(['wav']), database)
    await database.kv.put({ key: KV_KEYS.deviceSettings, value: { voiceEngine: 'thorsten', voiceURI: 'Google Deutsch', theme: 'dark' } })
    await removeThorsten(database)
    expect((await database.clips.toArray()).map((c) => c.key)).toEqual(['other-voice:der Hund'])
    expect((await database.kv.get(KV_KEYS.deviceSettings))?.value).toEqual({ voices: { de: 'Google Deutsch' }, theme: 'dark' })
    expect((await getSettings(database)).voices).toEqual({ de: 'Google Deutsch' })
    // Running it again changes nothing.
    await removeThorsten(database)
    expect((await database.kv.get(KV_KEYS.deviceSettings))?.value).toEqual({ voices: { de: 'Google Deutsch' }, theme: 'dark' })
  })
})

describe('time zone setting', () => {
  let database: LernzeitDB
  beforeEach(() => {
    database = new LernzeitDB(`tz-${Math.random()}`)
  })

  const zoneRow = () => database.kv.get(KV_KEYS.timeZone)
  const outboxKeys = async () => (await database.outbox.toArray()).map((entry) => `${entry.tbl}/${entry.id}`)

  it('writes the browser zone into its own record when signed in, and only when it differs', async () => {
    await signedIn(database)
    await updateSettings({ pomodoroFocus: 40 }, database)
    const settings = await database.kv.get(KV_KEYS.settings)
    await database.outbox.clear()

    await recordTimeZone(database, 'Europe/Berlin')
    expect(await zoneRow()).toEqual({ key: 'timeZone', value: 'Europe/Berlin' })
    // The shared settings are not written, so this device cannot undo another one's settings change.
    expect(await database.kv.get(KV_KEYS.settings)).toEqual(settings)
    expect(await outboxKeys()).toEqual(['kv/timeZone'])

    await database.outbox.clear()
    await recordTimeZone(database, 'Europe/Berlin')
    expect(await outboxKeys()).toEqual([])
    await recordTimeZone(database, 'Asia/Tokyo')
    expect(await zoneRow()).toEqual({ key: 'timeZone', value: 'Asia/Tokyo' })
    expect(await outboxKeys()).toEqual(['kv/timeZone'])
  })

  it('moves a zone from the old settings field into its own record, leaving the settings alone', async () => {
    await signedIn(database)
    await database.kv.put({ key: KV_KEYS.settings, value: { timeZone: 'Europe/Berlin', pomodoroFocus: 40 } })
    const settings = await database.kv.get(KV_KEYS.settings)
    await recordTimeZone(database, 'Europe/Berlin')
    expect(await zoneRow()).toEqual({ key: 'timeZone', value: 'Europe/Berlin' })
    expect(await database.kv.get(KV_KEYS.settings)).toEqual(settings)
  })

  it('writes nothing when signed out', async () => {
    await recordTimeZone(database, 'Europe/Berlin')
    expect(await zoneRow()).toBeUndefined()
  })
})

describe('backups of the User’s own state', () => {
  it('keeps answers, doc and story reading and Goals on the records, as backups always had them, and restores them as the User’s own', async () => {
    await database.images.clear()
    const topicId = await germanId()
    const [question] = await readQuestions(database)
    const story = await saveStory({ language: 'de', title: 'Im Park', text: 'Die Katze spielt.', tags: [], words: [] }, undefined, database)
    const doc = await saveDoc({ title: 'Tipps', body: 'Lies.', folderId: DOC_ROOT, tags: [] }, undefined, database)
    await saveMyAnswer(question.id, 'Ich heiße Sam.', database)
    await markStoryRead(story.id, database)
    await setDocPinned(doc.id, true, database)
    await updateTopic(topicId, { goals: uniformGoals(25) }, database)

    const backup = await exportBackup(database)
    expect(backup.questions!.find((q) => q.id === question.id)).toMatchObject({ myAnswer: 'Ich heiße Sam.' })
    expect(backup.stories!.find((s) => s.id === story.id)).toMatchObject({ readCount: 1 })
    expect(backup.docs!.find((d) => d.id === doc.id)).toMatchObject({ pinned: true })
    expect(backup.topics.find((t) => t.id === topicId)).toMatchObject({ goalMinutes: uniformGoals(25) })

    const other = await signedInDb()
    try {
      await restoreBackup(JSON.parse(JSON.stringify(backup)), other)
      expect((await readQuestions(other)).find((q) => q.id === question.id)?.myAnswer).toBe('Ich heiße Sam.')
      expect((await readStory(story.id, other))?.readCount).toBe(1)
      expect((await readDoc(doc.id, other))?.pinned).toBe(true)
      expect((await readTopics(other)).find((t) => t.id === topicId)?.goalMinutes).toEqual(uniformGoals(25))
      // The Library records hold none of it.
      expect(await other.questions.get(question.id)).not.toHaveProperty('myAnswer')
      expect(await other.topics.get(topicId)).not.toHaveProperty('goalMinutes')
    } finally {
      await other.delete()
    }
  })

  it('keeps the User’s Private topics with their Goals, and restores them with the Study sessions on them', async () => {
    await database.images.clear()
    const gym = await createPrivateTopic({ name: 'Gym', color: 'teal', goals: uniformGoals(40) }, database)
    await startTimer({ topicId: gym.id, mode: 'free' }, database)
    vi.setSystemTime(at(2026, 10, 14, 14, 32))
    expect(await stopTimer(database)).not.toBeNull()

    const backup = await exportBackup(database)
    const other = await signedInDb()
    try {
      await restoreBackup(JSON.parse(JSON.stringify(backup)), other)
      expect((await readTopics(other)).find((t) => t.id === gym.id)).toMatchObject({ name: 'Gym', private: true, goalMinutes: uniformGoals(40) })
      expect((await other.sessions.toArray()).filter((s) => s.topicId === gym.id)).toHaveLength(1)
      // A Private topic is the User's own Progress, not a Library Topic.
      expect(await other.topics.get(gym.id)).toBeUndefined()
    } finally {
      await other.delete()
    }
  })

  it('keeps the User’s Sentences and how often they saw each, and restores backups made before Sentences', async () => {
    await database.images.clear()
    const salt: Sentence = {
      id: 's1',
      german: 'Kannst du mir bitte das Salz geben?',
      translation: 'Can you pass me the salt, please?',
      grammar: [{ rule: 'The verb comes first in a yes/no question.', why: 'You ask whether someone can.' }],
      words: [],
      createdAt: 1,
      updatedAt: 1,
    }
    await database.sentences.put(salt)
    await markSentenceSeen('s1', database)

    const backup = await exportBackup(database)
    const other = await signedInDb()
    try {
      await restoreBackup(JSON.parse(JSON.stringify(backup)), other)
      expect(await other.sentences.toArray()).toEqual([salt])
      expect(await other.sentenceStudy.get('s1')).toMatchObject({ seenCount: 1 })
      // JSON drops undefined fields, like a backup file from before Sentences.
      await restoreBackup(JSON.parse(JSON.stringify({ ...backup, sentences: undefined, sentenceStudy: undefined })), other)
      expect(await other.sentences.count()).toBe(0)
      expect(await other.cards.count()).toBe(backup.cards.length)
    } finally {
      await other.delete()
    }
  })
})
