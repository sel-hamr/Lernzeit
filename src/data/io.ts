import { isLibraryTable, isSynced, keptByReset, LEARNING_LANGUAGE_KEY, SYNCED_KV_KEYS, SYNC_TABLES, splitSettings } from '@lernzeit/core/sync'
import { OfflineError, SignedOutError, resetCloud, resetProgressCloud } from '@/sync/api'
import { readAccount } from '@/sync/account'
import { MERGED_KEY } from '@/sync/firstSignIn'
import { MISSING_IMAGES_KEY, REVIEWS_CURSOR_KEY, stopSync, syncNow, withLock } from '@/sync/engine'
import { applyRemote } from '@/sync/outbox'
import { getLearningLanguage } from './learningLanguage'
import { clearLocalResults } from './localProgress'
import { recordTimeZone } from './timeZone'
import { db, getSettings, KV_KEYS, newId, type LernzeitDB, type OutboxEntry } from '@/db/db'
import type { Card, Deck, KV, StoredImage, CardReview } from '@lernzeit/core/types'
import { blobToDataUrl, dataUrlToBlob } from '@/lib/image'
import { directionsFor, newReview } from '@lernzeit/core/srs'
import { packCardRows, type CardPack, type CardPackDeck } from '@lernzeit/core/cardPack'
import { inLanguage, isLanguageCode, languageOf, type LanguageCode } from '@lernzeit/core/languages'

/* ---------------------------------------------------------------- CSV ---- */

export { csvColumns, csvTemplate, parseCardsCsv, type CsvPreview, type CsvRow } from '@lernzeit/core/csv'
import type { CsvRow } from '@lernzeit/core/csv'

/**
 * Imports parsed rows as cards of one Learning language, into its decks only. Rows without a deck go
 * to `fallbackDeckId`; unknown deck names are created.
 */
export async function importCsvRows(rows: CsvRow[], fallbackDeckId: string, language: LanguageCode, database: LernzeitDB = db): Promise<{ cards: number; newDecks: number }> {
  return database.transaction('rw', [database.decks, database.cards, database.reviews], async () => {
    const all = await database.decks.toArray()
    const decks = inLanguage(all, language)
    const byName = new Map(decks.map((d) => [d.name.toLowerCase(), d]))
    const fallback = decks.find((d) => d.id === fallbackDeckId) ?? decks[0]
    let order = all.reduce((max, d) => Math.max(max, d.order), -1) + 1
    let newDecks = 0
    const now = Date.now()
    const cards: Card[] = []
    const reviews: CardReview[] = []

    for (const [i, row] of rows.entries()) {
      let deck: Deck | undefined = row.deck ? byName.get(row.deck.toLowerCase()) : fallback
      if (!deck && row.deck) {
        deck = {
          id: newId(),
          name: row.deck,
          language,
          topicId: fallback?.topicId,
          newPerDay: 15,
          reviewsPerDay: 150,
          directions: { imageToDe: true, enToDe: true, deToEn: false },
          order: order++,
          createdAt: now,
        }
        await database.decks.add(deck)
        byName.set(deck.name.toLowerCase(), deck)
        newDecks++
      }
      if (!deck) throw new Error('Create a deck before importing')
      const card: Card = {
        id: newId(),
        deckId: deck.id,
        type: row.type,
        english: row.english,
        german: row.german,
        gender: row.type === 'word' ? row.gender : undefined,
        nounGender: row.type === 'word' ? row.nounGender : undefined,
        partOfSpeech: row.partOfSpeech,
        plural: row.plural,
        feminine: row.feminine,
        verbForms: row.verbForms,
        conjugation: row.conjugation,
        exampleDe: row.exampleDe,
        exampleEn: row.exampleEn,
        emoji: row.emoji,
        tags: row.tags,
        createdAt: now + i,
        updatedAt: now + i,
      }
      cards.push(card)
      for (const direction of directionsFor(card, deck)) reviews.push(newReview(card, direction, now))
    }
    await database.cards.bulkAdd(cards)
    await database.reviews.bulkAdd(reviews)
    return { cards: cards.length, newDecks }
  })
}


/* --------------------------------------------------------- Card packs ---- */

export type { CardPack, CardPackCard, CardPackDeck } from '@lernzeit/core/cardPack'

export function isCardPack(value: unknown): value is CardPack {
  const v = value as Partial<CardPack> | null
  return !!v && v.format === 'lernzeit-cards' && Array.isArray(v.decks) && Array.isArray(v.cards)
}

/** Checks a parsed JSON file and returns it as a pack, or throws a readable error. */
export function parseCardPack(value: unknown): CardPack {
  if (!isCardPack(value)) throw new Error('This file is not a Lernzeit card pack')
  if (value.version > 1) throw new Error('This card pack comes from a newer version of Lernzeit')
  for (const d of value.decks) {
    if (d.language !== undefined && !isLanguageCode(d.language)) throw new Error(`Deck "${d.name}" has an unknown language "${String(d.language)}"`)
  }
  const deckIds = new Set(value.decks.map((d) => d.id))
  value.cards.forEach((c, i) => {
    if (!c || typeof c.english !== 'string' || typeof c.german !== 'string' || !c.english.trim() || !c.german.trim()) {
      throw new Error(`Card ${i + 1} needs English and German`)
    }
    if (!deckIds.has(c.deckId)) throw new Error(`Card ${i + 1} points to an unknown deck "${c.deckId}"`)
  })
  return value
}

/** Images in a pack are decoded before writing, since a database transaction cannot wait for that. */
export interface PreparedPack {
  pack: CardPack
  images: Map<number, StoredImage>
}

export async function prepareCardPack(pack: CardPack): Promise<PreparedPack> {
  const images = new Map<number, StoredImage>()
  await Promise.all(
    pack.cards.map(async (c, i) => {
      if (!c.image?.startsWith('data:image/')) return
      try {
        const blob = await dataUrlToBlob(c.image)
        images.set(i, { id: newId(), blob, width: 0, height: 0, fit: blob.type === 'image/svg+xml' ? 'contain' : 'cover' })
      } catch {
        /* a broken image just means no picture */
      }
    }),
  )
  return { pack, images }
}

export interface PackResult {
  cards: number
  skipped: number
  newDecks: number
}

/** The deck a pack's deck stands for here: by id, then by name among the decks of its language (German when it names none). */
export function deckOfPack(decks: Deck[], packDeck: Pick<CardPackDeck, 'id' | 'name' | 'language'>): Deck | undefined {
  const name = packDeck.name.trim().toLowerCase()
  return decks.find((d) => d.id === packDeck.id) ?? inLanguage(decks, languageOf(packDeck)).find((d) => d.name.toLowerCase() === name)
}

/** Writes a prepared pack. Existing cards (same id) are left alone; decks are matched with `deckOfPack`. */
export async function writeCardPack(
  { pack, images }: PreparedPack,
  opts: { imageForCard?: (cardId: string) => string | undefined } = {},
  database: LernzeitDB = db,
): Promise<PackResult> {
  return database.transaction('rw', [database.topics, database.decks, database.cards, database.reviews, database.images], async () => {
    const [topics, decks] = await Promise.all([database.topics.toArray(), database.decks.toArray()])
    const topicByName = new Map(topics.map((t) => [t.name.toLowerCase(), t]))
    let order = decks.reduce((max, d) => Math.max(max, d.order), -1) + 1
    const now = Date.now()
    const deckFor = new Map<string, Deck>()
    let newDecks = 0

    for (const pd of pack.decks) {
      let deck = deckOfPack(decks, pd)
      if (!deck) {
        deck = {
          id: pd.id,
          name: pd.name.trim(),
          language: languageOf(pd),
          topicId: pd.topic ? topicByName.get(pd.topic.toLowerCase())?.id : undefined,
          newPerDay: pd.newPerDay ?? 15,
          reviewsPerDay: pd.reviewsPerDay ?? 150,
          directions: { imageToDe: true, enToDe: true, deToEn: false, ...pd.directions },
          order: order++,
          createdAt: now,
        }
        await database.decks.add(deck)
        newDecks++
      }
      deckFor.set(pd.id, deck)
    }

    const ids = pack.cards.map((c) => c.id).filter((id): id is string => !!id)
    const existing = new Set((await database.cards.bulkGet(ids)).filter((c): c is Card => !!c).map((c) => c.id))
    const cards: Card[] = []
    const reviews: CardReview[] = []
    const newImages: StoredImage[] = []

    pack.cards.forEach((pc, i) => {
      if (pc.id && existing.has(pc.id)) return
      const id = pc.id ?? newId()
      const image = images.get(i)
      if (image) newImages.push(image)
      const rows = packCardRows(pc, deckFor.get(pc.deckId)!, { id, now, index: i, imageId: image?.id ?? opts.imageForCard?.(id) })
      cards.push(rows.card)
      reviews.push(...rows.reviews)
    })

    if (newImages.length) await database.images.bulkAdd(newImages)
    await database.cards.bulkAdd(cards)
    await database.reviews.bulkAdd(reviews)
    return { cards: cards.length, skipped: pack.cards.length - cards.length, newDecks }
  })
}

/* ------------------------------------------------------------- Backup ---- */

import { readBackup, restoreWarning, type Backup } from '@lernzeit/core/backup'
import { splitPersonalState, withPersonalState } from '@lernzeit/core/personal'

export type { Backup }

export async function exportBackup(database: LernzeitDB = db): Promise<Backup> {
  const [topics, sessions, decks, cards, reviews, reviewLogs, tasks, stories, questions, responses, drillStats, grammarTopics, exerciseStats, practiceRuns, docFolders, docs, images, settings, learningLanguage] = await Promise.all([
    database.topics.toArray(),
    database.sessions.toArray(),
    database.decks.toArray(),
    database.cards.toArray(),
    database.reviews.toArray(),
    database.reviewLogs.toArray(),
    database.tasks.toArray(),
    database.stories.toArray(),
    database.questions.toArray(),
    database.responses.toArray(),
    database.drillStats.toArray(),
    database.grammarTopics.toArray(),
    database.exerciseStats.toArray(),
    database.practiceRuns.toArray(),
    database.docFolders.toArray(),
    database.docs.toArray(),
    database.images.toArray(),
    getSettings(database),
    getLearningLanguage(database),
  ])
  const [privateTopics, goals, storyReading, answers, docReading] = await Promise.all([database.privateTopics.toArray(), database.goals.toArray(), database.storyReading.toArray(), database.answers.toArray(), database.docReading.toArray()])
  const [sentences, sentenceStudy] = await Promise.all([database.sentences.toArray(), database.sentenceStudy.toArray()])
  return {
    app: 'lernzeit',
    version: 2,
    exportedAt: Date.now(),
    learningLanguage,
    sessions,
    decks,
    cards,
    reviews,
    reviewLogs,
    tasks,
    responses,
    drillStats,
    grammarTopics,
    exerciseStats,
    practiceRuns,
    docFolders,
    // The User's own answers, reading state and Goals, on the records as backups keep them, and their Private topics.
    ...withPersonalState({ topics, privateTopics, stories, questions, docs }, { goals, storyReading, answers, docReading }),
    sentences,
    sentenceStudy,
    images: await Promise.all(
      images.map(async (img) => ({ id: img.id, width: img.width, height: img.height, fit: img.fit, dataUrl: await blobToDataUrl(img.blob) })),
    ),
    settings,
  }
}

/** Words for why the cloud could not be reset, ending in what the owner was trying to do. */
function cloudFailure(error: unknown, task: string): Error {
  if (error instanceof OfflineError) return new Error(`You're offline. Connect to ${task}.`)
  if (error instanceof SignedOutError) return new Error(`Sign in to ${task}.`)
  return error instanceof Error ? error : new Error(String(error))
}

/** A restore or reset is running here: a second one would empty the cloud again under the first. */
let replacing = false

/** Queues every synced row of this device in the outbox at `at`. */
async function queueAll(database: LernzeitDB, at: number): Promise<void> {
  const entries: OutboxEntry[] = []
  for (const tbl of SYNC_TABLES) {
    for (const key of await database.table(tbl).toCollection().primaryKeys()) {
      if (isSynced(tbl, String(key))) entries.push({ tbl, id: String(key), at })
    }
  }
  await database.outbox.bulkPut(entries)
}

/**
 * Deletes the synced kv keys here for a reset, but the current Learning language, which the cloud
 * keeps too (its outbox entry, if any, is left to the caller). A User who never picked one has been
 * in German: that is saved, so the app does not ask them what they want to learn once their Progress
 * is gone. It is stamped 0, so a choice made on another device wins over it.
 */
async function resetSyncedKeys(database: LernzeitDB): Promise<void> {
  await database.kv.bulkDelete(SYNCED_KV_KEYS.filter((key) => !keptByReset('kv', key)))
  if (await database.kv.get(LEARNING_LANGUAGE_KEY)) return
  await database.kv.put({ key: LEARNING_LANGUAGE_KEY, value: await getLearningLanguage(database) })
  await database.outbox.put({ tbl: 'kv', id: LEARNING_LANGUAGE_KEY, at: 0 })
}

/**
 * Empties the cloud, then this device, as one change that is not recorded in the outbox (the other
 * devices learn of it from the cloud). Runs holding the sync lock, so no sync pushes the old library
 * back in between. `write` adds the new library in the same local transaction; everything it needs
 * must be prepared before, since the cloud is emptied first. If the cloud cannot be reset (offline,
 * signed out, refused) nothing local changes and the error says why. If the local change then fails,
 * this device's library is queued for upload at once, which puts it back into the cloud. If even that
 * fails, sync stops in this tab (a pull would apply the cloud's tombstones here), `meta.merged` is deleted so the
 * next start merges rather than pulls, and the error says
 * to export a backup.
 *
 * Kept: `meta` (this device's id, the account, the pull cursor: pulling the cloud's tombstones for
 * what is gone is harmless) and every kv key that does not sync, such as this device's settings.
 * Delete all data keeps the current Learning language too; a restore writes the backup's.
 * The new rows wait in the outbox, stamped after the cloud's reset (its clock, not this device's),
 * so the reset can never win over them. The caller starts the upload. A restore names the backup's
 * cards in `keepCards`, so every User's Progress on them stays in the cloud.
 */
async function replaceLibrary(database: LernzeitDB, task: string, failed: string, write?: () => Promise<void>, keepCards?: string[]): Promise<void> {
  if (!(await readAccount(database))) throw new Error(`Sign in to ${task}.`)
  if (replacing) throw new Error('A restore or reset is already running.')
  replacing = true
  try {
    await withLock(async () => {
      let resetAt: number
      try {
        resetAt = (await resetCloud(keepCards)).at
      } catch (error) {
        throw cloudFailure(error, task)
      }
      const at = Math.max(Date.now(), resetAt + 1)
      try {
        await applyRemote(database, async () => {
          await Promise.all([
            ...SYNC_TABLES.filter((tbl) => tbl !== 'kv').map((tbl) => database.table(tbl).clear()),
            database.outbox.filter((entry) => !!write || !keptByReset(entry.tbl, entry.id)).delete(),
            database.meta.delete(MISSING_IMAGES_KEY),
          ])
          if (!write) return resetSyncedKeys(database)
          await database.kv.bulkDelete([...SYNCED_KV_KEYS])
          await write()
          await queueAll(database, at)
        })
      } catch (error) {
        console.error(`${failed} The cloud was emptied, then this browser's change failed:`, error)
        // The local change rolled back, so the old library is intact; the cloud is not. Put it back.
        try {
          await applyRemote(database, () => queueAll(database, at))
        } catch (queueError) {
          console.error(`${failed} This browser's library could not be queued to upload again:`, queueError)
          // A sync now would pull the cloud's tombstones and empty this browser too.
          stopSync()
          // Sync stays off past a reload too: the next start merges (which keeps this library) instead of pulling.
          await database.meta.delete(MERGED_KEY).catch(() => {})
          throw new Error(
            `${failed} The cloud is empty and this browser's library could not be queued to upload again. Don't close this tab: export a backup in Settings → Your data now.`,
            { cause: queueError },
          )
        }
        void syncNow(database).catch(() => {})
        throw new Error(`${failed} Your library was kept.`, { cause: error })
      }
    })
  } finally {
    replacing = false
  }
}

/**
 * What a restore of this file would delete because the backup has nothing in its Learning language,
 * to say before it runs, or undefined for nothing. Syncs first where it can, so that it counts what
 * the cloud has. Throws a readable error for a file that cannot be restored.
 */
export async function restoreWarningFor(raw: unknown, database: LernzeitDB = db): Promise<string | undefined> {
  const backup = readBackup(raw)
  if ((await readAccount(database))?.merged) await syncNow(database).catch(() => {})
  const [decks, cards, stories, questions, grammarTopics, sentences] = await Promise.all([
    database.decks.toArray(),
    database.cards.toArray(),
    database.stories.toArray(),
    database.questions.toArray(),
    database.grammarTopics.toArray(),
    database.sentences.toArray(),
  ])
  return restoreWarning({ decks, cards, stories, questions, grammarTopics, sentences }, backup)
}

/**
 * Replaces the library on every device with the backup: the cloud is emptied first, then the backup
 * is written here and waits in the outbox; the upload to the cloud starts in the background through
 * the sync engine, which retries it when it fails. Resolves once the backup is stored on this device.
 * This device keeps its own settings (voice, theme, reminders). The User's current Learning
 * language becomes the backup's.
 */
export async function restoreBackup(raw: unknown, database: LernzeitDB = db): Promise<{ cards: number; sessions: number; tasks: number }> {
  const backup = readBackup(raw)
  const images: StoredImage[] = await Promise.all(
    backup.images.map(async (img) => ({ id: img.id, width: img.width, height: img.height, fit: img.fit, blob: await dataUrlToBlob(img.dataUrl) })),
  )
  // The User's own state on the records goes back into their Progress.
  const own = splitPersonalState(backup)
  await replaceLibrary(database, 'restore a backup', 'Restore failed.', async () => {
    await database.topics.bulkAdd(own.topics)
    await database.privateTopics.bulkAdd(own.privateTopics)
    await database.sessions.bulkAdd(backup.sessions)
    await database.decks.bulkAdd(backup.decks)
    await database.cards.bulkAdd(backup.cards)
    await database.reviews.bulkAdd(backup.reviews)
    await database.reviewLogs.bulkAdd(backup.reviewLogs)
    await database.tasks.bulkAdd(backup.tasks)
    await database.stories.bulkAdd(own.stories)
    await database.questions.bulkAdd(own.questions)
    await database.responses.bulkAdd(backup.responses ?? [])
    await database.drillStats.bulkAdd(backup.drillStats ?? [])
    await database.grammarTopics.bulkAdd(backup.grammarTopics ?? [])
    await database.exerciseStats.bulkAdd(backup.exerciseStats ?? [])
    await database.practiceRuns.bulkAdd(backup.practiceRuns ?? [])
    await database.docFolders.bulkAdd(backup.docFolders ?? [])
    await database.docs.bulkAdd(own.docs)
    await database.sentences.bulkAdd(backup.sentences ?? [])
    await database.sentenceStudy.bulkAdd(backup.sentenceStudy ?? [])
    for (const { tbl, row } of own.progress) await database.table(tbl).put(row)
    await database.images.bulkAdd(images)
    const kv: KV[] = [
      { key: KV_KEYS.seeded, value: Date.now() },
      { key: LEARNING_LANGUAGE_KEY, value: backup.learningLanguage },
    ]
    if (backup.settings) {
      const { shared, device } = splitSettings(backup.settings)
      kv.push({ key: KV_KEYS.settings, value: shared })
      // Device settings belong to the device: a backup only seeds them where there are none.
      if (Object.keys(device).length && !(await database.kv.get(KV_KEYS.deviceSettings))) kv.push({ key: KV_KEYS.deviceSettings, value: device })
    }
    await database.kv.bulkPut(kv)
  }, backup.cards.map((card) => card.id))
  // The reset removed `kv/timeZone` (it syncs); put it back so it goes up with the backup.
  await recordTimeZone(database).catch(() => {})
  // The upload runs on its own; a failure leaves the backup in the outbox for the engine's next try.
  void syncNow(database).catch(() => {})
  return { cards: backup.cards.length, sessions: backup.sessions.length, tasks: backup.tasks.length }
}

/** Deletes the library on every device; the app starts empty again, in the same Learning language. Needs a sign-in and the cloud. */
export async function resetAllData(database: LernzeitDB = db) {
  await replaceLibrary(database, 'reset your library', 'Reset failed.')
  await recordTimeZone(database).catch(() => {})
  void syncNow(database).catch(() => {})
}

/**
 * Resets the signed-in User's Progress on every device and leaves the Library alone: the cloud
 * empties their Progress first, then this browser deletes its copy, as one change that is not
 * recorded in the outbox (their other devices pull the deletes). Library edits still waiting in the
 * outbox stay, and so does the current Learning language. The next sync makes fresh review records
 * for the Library's cards. Needs a sign-in and the cloud; if the cloud cannot be reset nothing
 * changes here.
 */
export async function resetMyProgress(database: LernzeitDB = db): Promise<void> {
  const task = 'reset your Progress'
  if (!(await readAccount(database))) throw new Error(`Sign in to ${task}.`)
  if (replacing) throw new Error('A restore or reset is already running.')
  replacing = true
  try {
    await withLock(async () => {
      try {
        await resetProgressCloud()
      } catch (error) {
        throw cloudFailure(error, task)
      }
      const progress = new Set<string>(SYNC_TABLES.filter((tbl) => !isLibraryTable(tbl)))
      await applyRemote(database, async () => {
        await Promise.all([
          ...[...progress].filter((tbl) => tbl !== 'kv').map((tbl) => database.table(tbl).clear()),
          database.outbox.filter((entry) => progress.has(entry.tbl) && !keptByReset(entry.tbl, entry.id)).delete(),
          database.meta.delete(REVIEWS_CURSOR_KEY),
        ])
        await resetSyncedKeys(database)
      })
      // The results of the Train features are the User's Progress too, but they never leave this browser.
      await clearLocalResults()
    })
  } finally {
    replacing = false
  }
  // The reset removed `kv/timeZone` (it syncs); put it back so it goes up again.
  await recordTimeZone(database).catch(() => {})
  void syncNow(database).catch(() => {})
}

export function downloadFile(name: string, content: string | Blob, type = 'application/json') {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
