import { env } from 'cloudflare:workers'
import type { PullResponse, PulledChange } from '@lernzeit/core/sync'
import type { Card, Deck, GrammarTopic, Question, Story, Topic } from '@lernzeit/core/types'
import { beforeEach, describe, expect, it } from 'vitest'
import { cloudOwnerStatements } from '../../scripts/cloud-owner-sql.ts'
import { addStarterStatements } from '../../scripts/starter-add-sql.ts'
import type { StarterFile } from '../../scripts/starter-sql.ts'
import { resetLibrary } from '../src/reset.ts'
import { hashPassword } from '../src/password.ts'
import englishJson from '../../public/starter/english.json'
import frenchJson from '../../public/starter/french.json'
import germanJson from '../../public/starter/german.json'
import { PASSWORD, clearSyncData, login, seedLibrary, seedUser, syncFetch } from './helpers.ts'

// `npm run cloud:starter -- fr` (docs/languages.md, "French and English starters"), its SQL run
// against the real schema as `wrangler d1 execute` would.
const french = frenchJson as unknown as StarterFile
const english = englishJson as unknown as StarterFile
const german = germanJson as unknown as StarterFile

async function runStarter(starter: StarterFile, now = 2_000, topicId = crypto.randomUUID()): Promise<void> {
  await env.DB.batch(addStarterStatements(starter, now, topicId).map((sql) => env.DB.prepare(sql)))
}

async function runCloudOwner(email: string): Promise<void> {
  const stored = await hashPassword(PASSWORD)
  await env.DB.batch(cloudOwnerStatements(email, stored, 1_000, crypto.randomUUID(), german, [french, english]).map((sql) => env.DB.prepare(sql)))
}

async function counter(): Promise<number | undefined> {
  return (await env.DB.prepare("SELECT seq FROM counters WHERE owner = '*'").first<{ seq: number }>())?.seq
}

/** Every live Library record of `tbl`. */
async function library<T>(tbl: string): Promise<T[]> {
  const { results } = await env.DB.prepare("SELECT data FROM records WHERE owner = '*library' AND tbl = ?1 AND deleted = 0").bind(tbl).all<{ data: string }>()
  return results.map((r) => JSON.parse(r.data) as T)
}

/** The whole records table, to see that a run changed nothing. */
async function snapshot(): Promise<unknown[]> {
  return (await env.DB.prepare('SELECT * FROM records ORDER BY owner, tbl, id').all()).results
}

async function pull(email: string, cursor = ''): Promise<{ changes: PulledChange[]; cursor: string }> {
  const { token } = await (await login({ email, password: PASSWORD, device: { name: 'Phone' } })).json<{ token: string }>()
  const changes: PulledChange[] = []
  for (;;) {
    const response = await syncFetch(`https://x/api/sync/pull?cursor=${cursor}`, { headers: { Authorization: `Bearer ${token}` } })
    expect(response.status).toBe(200)
    const page = await response.json<PullResponse>()
    changes.push(...page.changes)
    cursor = page.cursor
    if (!page.more) return { changes, cursor }
  }
}

const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort()
const germanTopic = { id: 't-german', name: 'German', color: 'sage', archived: false, order: 0, createdAt: 1 }
const germanDeck = { id: 'd-german', name: 'Wörter', topicId: 't-german', newPerDay: 15, reviewsPerDay: 150, directions: { imageToDe: true, enToDe: true, deToEn: false }, order: 0, createdAt: 1 }

beforeEach(async () => {
  await clearSyncData()
  await env.DB.batch([env.DB.prepare('DELETE FROM auth_tokens'), env.DB.prepare('DELETE FROM users')])
})

describe('cloud:starter', () => {
  it('adds the French Starter in French, under a new Topic "French" after the others, its Decks after the Library\'s', async () => {
    await seedLibrary('owner', { topics: [germanTopic], decks: [germanDeck] })
    await runStarter(french, 2_000, 'new-topic')

    const topics = await library<Topic>('topics')
    expect(topics.find((t) => t.id === 'new-topic')).toEqual({ id: 'new-topic', name: 'French', color: 'blue', archived: false, order: 1, createdAt: 2_000 })
    const decks = (await library<Deck>('decks')).filter((d) => d.id !== germanDeck.id)
    expect(ids(decks)).toEqual(ids(french.pack.decks))
    expect(decks.map((d) => [d.language, d.topicId])).toEqual(decks.map(() => ['fr', 'new-topic']))
    expect(decks.map((d) => d.order).sort()).toEqual([1, 2])

    const stories = await library<Story>('stories')
    expect(ids(stories)).toEqual(ids(french.stories))
    expect(stories.every((s) => s.language === 'fr' && s.topicId === 'new-topic')).toBe(true)
    const questions = await library<Question>('questions')
    expect(ids(questions)).toEqual(ids(french.questions))
    expect(questions.every((q) => q.language === 'fr')).toBe(true)
    const grammar = await library<GrammarTopic>('grammarTopics')
    expect(ids(grammar)).toEqual(ids(french.grammarTopics))
    expect(grammar.every((t) => t.language === 'fr')).toBe(true)

    const cards = await library<Card>('cards')
    expect(ids(cards)).toEqual(ids(french.pack.cards as { id: string }[]))
    expect(cards.find((c) => c.id === 'fr-0043')).toMatchObject({ german: 'aller', verbForms: 'aller – va – est allé', conjugation: { future: 'irai, iras, ira, irons, irez, iront' } })
  })

  it('counts toward a Topic named French that exists, in any case', async () => {
    await seedLibrary('owner', { topics: [germanTopic, { ...germanTopic, id: 't-fr', name: ' french ', order: 1 }] })
    await runStarter(french)

    expect(ids(await library<Topic>('topics'))).toEqual(['t-fr', 't-german'])
    expect(new Set((await library<Deck>('decks')).map((d) => d.topicId))).toEqual(new Set(['t-fr']))
    expect(new Set((await library<Story>('stories')).map((s) => s.topicId))).toEqual(new Set(['t-fr']))
  })

  it('changes nothing when it runs again, not even the change counter', async () => {
    await runStarter(french)
    const seq = await counter()
    const before = await snapshot()
    await runStarter(french, 3_000)

    expect(await counter()).toBe(seq)
    expect(await snapshot()).toEqual(before)
  })

  it('never brings back what an Admin deleted, nor overwrites what an Admin edited, and skips the cards of a deleted Deck', async () => {
    await runStarter(french)
    const [sentences] = french.pack.decks.filter((d) => d.id === 'fr-sentences')
    const edited = { ...(await library<Record<string, unknown>>('cards')).find((c) => c.id === 'fr-0025')!, english: 'doggy' }
    await seedLibrary('owner', { cards: [edited] }, 5_000)
    await env.DB.batch([
      env.DB.prepare("UPDATE records SET data = NULL, deleted = 1 WHERE owner = '*library' AND id IN ('fr-0001', 'fr-story-01', ?1)").bind(sentences.id),
      env.DB.prepare("UPDATE records SET data = NULL, deleted = 1 WHERE owner = '*library' AND tbl = 'cards' AND json_extract(data, '$.deckId') = ?1").bind(sentences.id),
      // Cards an Admin never had: a file that grew, in a Deck that was deleted and in one that was not.
      env.DB.prepare("DELETE FROM records WHERE owner = '*library' AND id IN ('fr-0501', 'fr-0002')"),
    ])
    await runStarter(french, 3_000)

    const cards = await library<Card>('cards')
    expect(cards.find((c) => c.id === 'fr-0025')!.english).toBe('doggy')
    expect(cards.find((c) => c.id === 'fr-0001')).toBeUndefined()
    expect(cards.find((c) => c.id === 'fr-0501')).toBeUndefined()
    expect(cards.find((c) => c.id === 'fr-0002')).toMatchObject({ german: 'la femme', createdAt: 3_000 + 1 })
    expect(ids(await library<Deck>('decks'))).toEqual(['fr-words'])
    expect((await library<Story>('stories')).find((s) => s.id === 'fr-story-01')).toBeUndefined()
  })

  it('adds nothing after Delete all data', async () => {
    await runStarter(french)
    await resetLibrary(env.DB, 'owner')
    const seq = await counter()
    const before = await snapshot()
    await runStarter(french, 3_000)

    expect(await counter()).toBe(seq)
    expect(await snapshot()).toEqual(before)
  })

  it('stamps what it adds with a new change number, so a device pulls it from where it is', async () => {
    await seedUser({ id: 'sam', email: 'sam@example.com', role: 'normal' })
    await seedLibrary('owner', { topics: [germanTopic], decks: [germanDeck] })
    const { cursor } = await pull('sam@example.com')

    await runStarter(english)
    const { changes } = await pull('sam@example.com', cursor)
    expect(changes.filter((c) => c.tbl === 'cards')).toHaveLength(english.pack.cards.length)
    expect(changes.filter((c) => c.tbl === 'topics').map((c) => (c.data as Topic).name)).toEqual(['English'])
    expect(changes.some((c) => c.id === germanDeck.id)).toBe(false)
  })

  it('refuses a German Starter, which has no language of its own', () => {
    expect(() => addStarterStatements(german, 1, 'x')).toThrow(/French or English/)
  })
})

describe('cloud:owner on a new database', () => {
  it('fills the empty Library with all three Starters, each under its own Topic', async () => {
    await runCloudOwner('first@example.com')

    const topics = await library<Topic>('topics')
    expect(topics.map((t) => [t.name, t.order]).sort()).toEqual([['English', 2], ['French', 1], ['German', 0]])
    const topicOf = new Map(topics.map((t) => [t.id, t.name]))
    const decks = await library<Deck>('decks')
    expect(decks).toHaveLength(german.pack.decks.length + french.pack.decks.length + english.pack.decks.length)
    for (const deck of decks) expect(topicOf.get(deck.topicId!)).toBe(({ fr: 'French', en: 'English' } as Record<string, string>)[deck.language ?? 'de'] ?? 'German')
    expect(await library('cards')).toHaveLength(german.pack.cards.length + 145 + 145)
    expect(await library('grammarTopics')).toHaveLength(german.grammarTopics.length + 7 + 6)

    // Every record of this setup carries its one change number.
    const { results } = await env.DB.prepare("SELECT DISTINCT seq FROM records WHERE owner = '*library'").all<{ seq: number }>()
    expect(results).toEqual([{ seq: await counter() }])
  })

  it('adds no French or English to a database that has Users, nor to a Library that has records', async () => {
    await seedLibrary('someone', { cards: [{ id: 'der-topf', deckId: 'd1', german: 'Topf' }] })
    await runCloudOwner('first@example.com')
    expect(ids(await library<Card>('cards'))).toEqual(['der-topf'])

    await clearSyncData()
    await runCloudOwner('second@example.com')
    expect(await library('cards')).toEqual([])
  })
})
