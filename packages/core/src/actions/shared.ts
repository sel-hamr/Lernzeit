import { LEARNING_LANGUAGES, languageOf, learningLanguage, readLanguageCode, type LanguageCode } from '../languages'
import type { LibraryReader, LibraryStore } from '../library'
import { BridgeError, type ActionName, type ActionParams, type ActionResult, type LanguageChoice, type ReadIn } from '../protocol'
import { LEARNING_LANGUAGE_KEY } from '../sync'
import { localDateTimeIn } from '../time'
import type { Deck, Topic } from '../types'

/** Every card, story, question and doc the AI adds gets this tag, so it is easy to find and check. */
export const AI_TAG = 'ai'

/** What an action works with: the library with this call's writes staged on top, and the call's clock. */
export interface ActionContext {
  store: LibraryReader & Pick<LibraryStore, 'put' | 'remove'>
  /** When the call runs. */
  now: number
  /** The owner's time zone: local dates and times are read and written in it. */
  timeZone: string
  newId(): string
}

export type Handler<A extends ActionName> = (params: ActionParams<A>, ctx: ActionContext) => Promise<ActionResult<A>>

export const key = (text: string) => text.trim().toLowerCase()
export const nameList = (items: { name: string }[]) => items.map((i) => i.name).join(', ') || 'none'
export const invalid = (message: string) => new BridgeError('invalid_input', message)

/** Checks a list call's limit and offset; returns them with the defaults filled in. */
export function page(limit: number | undefined, offset: number | undefined, max: number): { limit: number; offset: number } {
  const size = limit ?? max
  const skip = offset ?? 0
  if (!Number.isInteger(size) || size < 1 || size > max) throw invalid(`limit must be a whole number from 1 to ${max}.`)
  if (!Number.isInteger(skip) || skip < 0) throw invalid('offset must be a whole number, 0 or more.')
  return { limit: size, offset: skip }
}

/** Ids in the order the web app's database keeps them, so ties come out the same. */
export const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
export const byOrder = (a: { id: string; order: number }, b: { id: string; order: number }) => a.order - b.order || byId(a, b)

/** "2026-10-15T08:30" in the owner's time. */
export const localDateTime = (ctx: ActionContext, ms: number) => localDateTimeIn(ms, ctx.timeZone)

export async function sortedDecks(ctx: ActionContext): Promise<Deck[]> {
  return (await ctx.store.list<Deck>('decks')).sort(byOrder)
}

/**
 * Every Topic the User has: the Library's, then their own Private topics (core's privateTopics.ts),
 * each in its order. The store reads the Library and the User's own Progress only, so another
 * User's Private topics are never among them.
 */
export async function userTopics(ctx: ActionContext): Promise<Topic[]> {
  const [library, own] = await Promise.all([ctx.store.list<Topic>('topics'), ctx.store.list<Topic>('privateTopics')])
  return [...library.sort(byOrder), ...own.sort(byOrder)]
}

/** The User's active Topics. `library`: the Library's only, the ones a Library item (a Deck, a story) may count toward. */
export async function activeTopics(ctx: ActionContext, { library = false } = {}): Promise<Topic[]> {
  const topics = library ? (await ctx.store.list<Topic>('topics')).sort(byOrder) : await userTopics(ctx)
  return topics.filter((t) => !t.archived)
}

/** A Topic by id or name, a Library Topic before a Private topic of the same name. `library`: the Library's only. */
export async function findTopic(ctx: ActionContext, nameOrId: string, options: { library?: boolean } = {}): Promise<Topic> {
  const topics = await activeTopics(ctx, options)
  const topic = topics.find((t) => t.id === nameOrId) ?? topics.find((t) => key(t.name) === key(nameOrId))
  if (!topic) throw new BridgeError('topic_not_found', `No topic named "${nameOrId}". Topics: ${nameList(topics)}.`)
  return topic
}

/* ------------------------------------------------- Learning languages ---- */

const CODES = LEARNING_LANGUAGES.map((l) => l.code)
const CODE_LIST = 'de (German), fr (French) or en (English)'

/**
 * The User's current Learning language, from their synced `kv/learningLanguage`. Until a new User
 * has picked one it is German. Claude reads it and never writes it, so what Claude saves meanwhile
 * does not stop the first screen from asking (docs/languages.md, "The first sign-in").
 */
export async function currentLanguage(ctx: ActionContext): Promise<LanguageCode> {
  const row = await ctx.store.get<{ value?: unknown }>('kv', LEARNING_LANGUAGE_KEY)
  return readLanguageCode(row?.value)
}

/** The Learning language a tool that adds material names, which it must. An AI app could send anything. */
export function requiredLanguage(value: unknown): LanguageCode {
  const code = CODES.find((c) => c === value)
  if (!code) throw invalid(`Name the Learning language in language: ${CODE_LIST}.`)
  return code
}

/** The language a list tool reads: the one asked for, `all`, or else the User's current one. */
export async function languageToRead(ctx: ActionContext, asked: unknown): Promise<LanguageChoice> {
  if (asked === undefined || asked === null) return currentLanguage(ctx)
  if (asked === 'all') return 'all'
  const code = CODES.find((c) => c === asked)
  if (!code) throw invalid(`language is ${CODE_LIST}, or all for every language.`)
  return code
}

/** Whether a record is in the language read. */
export const inChoice = (language: LanguageChoice) => (record: { language?: LanguageCode }) => language === 'all' || languageOf(record) === language

/** What a list answer says it read, with how many of `records` each other language has. */
export function readIn(language: LanguageChoice, records: { language?: LanguageCode }[]): ReadIn {
  if (language === 'all') return { language }
  const otherLanguages: Partial<Record<LanguageCode, number>> = {}
  for (const code of CODES) if (code !== language) otherLanguages[code] = records.filter((r) => languageOf(r) === code).length
  return { language, otherLanguages }
}

export const languageName = (code: LanguageCode) => learningLanguage(code).name

/**
 * The one record a name gives, or undefined for none. A name used in more than one language is
 * refused, listing each id and language, so Claude names it by id; an id always works.
 */
export function oneNamed<T extends { id: string; language?: LanguageCode }>(matches: T[], what: string, name: string): T | undefined {
  const languages = new Set(matches.map(languageOf))
  if (languages.size > 1) {
    const each = matches.map((m) => `${m.id} (${languageName(languageOf(m))})`).join(', ')
    throw invalid(`"${name.trim()}" is a ${what} in more than one language: ${each}. Use its id.`)
  }
  return matches[0]
}

/**
 * A Deck by id, or by name: in `language` when one is given, else in any language, refused when the
 * name is used in several.
 */
export async function findDeck(ctx: ActionContext, nameOrId: string, language?: LanguageCode): Promise<Deck> {
  const decks = await sortedDecks(ctx)
  const byRefId = decks.find((d) => d.id === nameOrId)
  if (byRefId) return byRefId
  const named = decks.filter((d) => key(d.name) === key(nameOrId) && (!language || languageOf(d) === language))
  const deck = oneNamed(named, 'deck', nameOrId)
  if (!deck) {
    const known = language ? decks.filter((d) => languageOf(d) === language) : decks
    throw new BridgeError('deck_not_found', `No ${language ? `${languageName(language)} ` : ''}deck named "${nameOrId}". Decks: ${nameList(known)}.`)
  }
  return deck
}
