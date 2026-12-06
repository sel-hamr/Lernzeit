import type { LibraryReader, LibraryStore } from '../library'
import { BridgeError, type ActionName, type ActionParams, type ActionResult } from '../protocol'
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

export async function findDeck(ctx: ActionContext, nameOrId: string): Promise<Deck> {
  const decks = await sortedDecks(ctx)
  const deck = decks.find((d) => d.id === nameOrId) ?? decks.find((d) => key(d.name) === key(nameOrId))
  if (!deck) throw new BridgeError('deck_not_found', `No deck named "${nameOrId}". Decks: ${nameList(decks)}.`)
  return deck
}
