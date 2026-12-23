/*
 * What syncs with the cloud, and the rules every side of sync shares: the
 * Worker, the web app and the phone app. Newest `updatedAt` wins per record.
 */
import type { ImageFit, Settings, StoredImage } from './types'
import { THORSTEN_SETTING_KEYS } from './voices'

/** The synced tables. kv comes last: only some of its keys sync. */
export const SYNC_TABLES = [
  'topics',
  'sessions',
  'decks',
  'cards',
  'reviews',
  'reviewLogs',
  'images',
  'tasks',
  'stories',
  'questions',
  'responses',
  'drillStats',
  'grammarTopics',
  'exerciseStats',
  'practiceRuns',
  'docFolders',
  'docs',
  'answers',
  'docReading',
  'storyReading',
  'goals',
  'privateTopics',
  'sentences',
  'sentenceStudy',
  'kv',
] as const

export type SyncTable = (typeof SYNC_TABLES)[number]

/**
 * The tables that make up the Library: one copy shared by every User, which only Admins change.
 * Every other table is Progress, kept per User (GLOSSARY.md, docs/adr/0001). Private topics are
 * Progress too (`privateTopics`): a User's own Topics, which only that User's devices pull. So are
 * Sentences (`sentences`, `sentenceStudy`, docs/adr/0002).
 */
export const LIBRARY_TABLES = ['topics', 'decks', 'cards', 'images', 'stories', 'questions', 'grammarTopics', 'docFolders', 'docs'] as const satisfies readonly SyncTable[]

const libraryTables = new Set<string>(LIBRARY_TABLES)

/** Whether the table is part of the Library rather than a User's Progress. */
export function isLibraryTable(tbl: SyncTable): boolean {
  return libraryTables.has(tbl)
}

/**
 * The kv keys that sync. Every other key stays on its device. `timeZone` is the owner's IANA zone
 * (e.g. "Europe/Berlin"), written by the app when signed in; the Worker dates sessions with it. It
 * is a record of its own, not a setting, so writing it never rewrites the shared settings. So is
 * `learningLanguage`, the code of the User's current Learning language (languages.ts).
 * `starterOffer` is what the welcome of older apps left behind; nothing reads it now.
 */
export const SYNCED_KV_KEYS = ['settings', 'activeTimer', 'seeded', 'starterConjugations', 'starterGrammar', 'starterOffer', 'timeZone', 'learningLanguage'] as const

/** The kv key of the User's current Learning language. */
export const LEARNING_LANGUAGE_KEY = 'learningLanguage' satisfies (typeof SYNCED_KV_KEYS)[number]

/** Whether both resets leave a record of the User's own Progress alone: only their current Learning language. */
export function keptByReset(tbl: string, id: string): boolean {
  return tbl === 'kv' && id === LEARNING_LANGUAGE_KEY
}

/**
 * Settings that belong to one device: its voices, its look and its reminders. The Thorsten voice's
 * old keys stay listed, so a backup or an old install that still has them never syncs them.
 */
export const DEVICE_SETTING_KEYS = [
  'voices',
  'speechRate',
  'theme',
  'remindersEnabled',
  'reminderTimes',
  ...THORSTEN_SETTING_KEYS,
] as const satisfies readonly (keyof Settings | (typeof THORSTEN_SETTING_KEYS)[number])[]

/** One record's change. A delete has `data` null and `deleted` true. */
export interface SyncChange {
  tbl: SyncTable
  id: string
  data: unknown | null
  updatedAt: number
  deleted: boolean
}

/** A change as the server hands it out, numbered in the order it was stored. */
export interface PulledChange extends SyncChange {
  seq: number
}

export interface PullResponse {
  changes: PulledChange[]
  cursor: string
  more: boolean
}

export interface PushResponse {
  applied: number
}

export const MAX_PUSH_CHANGES = 500
export const MAX_PUSH_BYTES = 1_500_000
export const MAX_PULL_CHANGES = 500
export const MAX_RECORD_BYTES = 1_000_000
export const MAX_IMAGE_BYTES = 1_500_000
export const MAX_ID_LENGTH = 200

/**
 * The sync version: every request to `/api/sync/*` carries it in the header `SYNC_VERSION_HEADER`,
 * and the Worker answers 426 to one without it, or with a lower one, so an app that is not updated
 * stops syncing until it is. Raise it by hand, and only when an older app could damage data.
 */
export const SYNC_VERSION = 1
export const SYNC_VERSION_HEADER = 'X-Lernzeit-Sync'
/** What an app that is not updated is told. */
export const UPDATE_NEEDED = 'Update Lernzeit to keep syncing. Your changes are safe on this device.'

/** Whether an app that sent this sync version (null or undefined for none) may sync. */
export function maySync(version: string | null | undefined): boolean {
  return /^\d+$/.test(version ?? '') && Number(version) >= SYNC_VERSION
}

const tables = new Set<string>(SYNC_TABLES)
const kvKeys = new Set<string>(SYNCED_KV_KEYS)
const deviceKeys = new Set<string>(DEVICE_SETTING_KEYS)

/** A record's id in sync: a kv row's key, every other row's id. */
export function recordId(tbl: SyncTable, row: object): string {
  return tbl === 'kv' ? (row as { key: string }).key : (row as { id: string }).id
}

export function isSynced(tbl: string, id: string): boolean {
  if (tbl === 'kv') return kvKeys.has(id)
  return tables.has(tbl)
}

/** Whether an incoming change replaces the current one. A tie goes to the later arrival. */
export function wins(incoming: { updatedAt: number }, current?: { updatedAt: number }): boolean {
  return !current || incoming.updatedAt >= current.updatedAt
}

/** What syncs of an image. Its bytes go up and down on their own. */
export interface ImageMeta {
  id: string
  width: number
  height: number
  fit: ImageFit
  type: string
}

export function imageMeta(img: StoredImage): ImageMeta {
  return { id: img.id, width: img.width, height: img.height, fit: img.fit, type: img.blob.type }
}

/** Settings split into the ones every device shares and the ones kept on this device. */
export function splitSettings(s: Partial<Settings>): { shared: Partial<Settings>; device: Partial<Settings> } {
  const shared: Record<string, unknown> = {}
  const device: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(s)) (deviceKeys.has(key) ? device : shared)[key] = value
  return { shared: shared as Partial<Settings>, device: device as Partial<Settings> }
}
