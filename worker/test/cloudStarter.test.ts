import { env } from 'cloudflare:workers'
import type { PullResponse, PulledChange } from '@lernzeit/core/sync'
import type { Card, Deck, GrammarTopic, Question, Story, Topic } from '@lernzeit/core/types'
import { beforeEach, describe, expect, it } from 'vitest'
import { cloudOwnerStatements } from '../../scripts/cloud-owner-sql.ts'
import { addStarterStatements, splitStarterStatements } from '../../scripts/starter-add-sql.ts'
import { D1_MAX_STATEMENT_BYTES, type StarterFile } from '../../scripts/starter-sql.ts'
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
    expect(decks.map((d) => d.order).sort((a, b) => a - b)).toEqual(french.pack.decks.map((_, i) => i + 1))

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

  it('gives the Topic of each language its own colour', async () => {
    for (const starter of [german, french, english]) await runStarter(starter)
    expect((await library<Topic>('topics')).map((t) => [t.name, t.color]).sort()).toEqual([['English', 'clay'], ['French', 'blue'], ['German', 'sage']])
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
    expect(cards.find((c) => c.id === 'fr-0002')).toMatchObject({ german: 'la femme', createdAt: 3_000 + french.pack.cards.findIndex((c) => c.id === 'fr-0002') })
    expect(ids(await library<Deck>('decks'))).toEqual(ids(french.pack.decks.filter((d) => d.id !== sentences.id)))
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

  it('sorts the cards of the first version into the Decks by theme once, with their reviews, and leaves what an Admin changed', async () => {
    // The first version: two Decks, and only the cards with ids under 1000.
    const names: Record<string, string> = { 'fr-words': 'French Words', 'fr-sentences': 'French Everyday Sentences' }
    const oldCards = french.pack.cards.filter((c) => Number(c.id!.slice(3)) < 1000)
    const first: StarterFile = {
      ...french,
      pack: {
        ...french.pack,
        decks: french.pack.decks.filter((d) => names[d.id]).map((d) => ({ ...d, name: names[d.id] })),
        cards: oldCards.map((c) => ({ ...c, deckId: c.type === 'word' ? 'fr-words' : 'fr-sentences' })),
      },
    }
    await seedUser({ id: 'sam', email: 'sam@example.com', role: 'normal' })
    await runStarter(first)
    const { cursor } = await pull('sam@example.com')
    const review = { id: 'fr-0025:enToDe', cardId: 'fr-0025', deckId: 'fr-words', direction: 'enToDe', due: 1, state: 2, fsrs: { reps: 3 } }
    await env.DB.batch([
      env.DB.prepare("INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq) VALUES ('sam', 'reviews', ?1, ?2, 1, 0, 1)").bind(review.id, JSON.stringify(review)),
      // An Admin moved this card before.
      env.DB.prepare("UPDATE records SET data = json_set(data, '$.deckId', 'fr-sentences') WHERE id = 'fr-0026'"),
    ])
    const split = async (now: number) => {
      await runStarter(french, now)
      await env.DB.batch(splitStarterStatements(french, now).map((sql) => env.DB.prepare(sql)))
    }
    await split(3_000)

    const cards = new Map((await library<Card>('cards')).map((c) => [c.id, c]))
    expect(cards.size).toBe(french.pack.cards.length)
    for (const card of french.pack.cards) expect(cards.get(card.id!)!.deckId, card.id).toBe(card.id === 'fr-0026' ? 'fr-sentences' : card.deckId)
    const deckNames = (await library<Deck>('decks')).map((d) => d.name).sort()
    expect(deckNames).toEqual(french.pack.decks.map((d) => d.name).sort())
    const { changes } = await pull('sam@example.com', cursor)
    expect(changes.find((c) => c.tbl === 'reviews')!.data).toEqual({ ...review, deckId: 'fr-animals' })
    expect(changes.find((c) => c.id === 'fr-0025')!.data).toMatchObject({ deckId: 'fr-animals' })

    // Again, after an Admin put a card back: nothing changes.
    await env.DB.prepare("UPDATE records SET data = json_set(data, '$.deckId', 'fr-words') WHERE tbl = 'cards' AND id = 'fr-0025'").run()
    const seq = await counter()
    const before = await snapshot()
    await split(4_000)
    expect(await counter()).toBe(seq)
    expect(await snapshot()).toEqual(before)
  })

  it('keeps every statement under what D1 takes', () => {
    for (const starter of [german, french, english]) {
      for (const sql of addStarterStatements(starter, 1, 'x')) expect(new TextEncoder().encode(sql).length).toBeLessThan(D1_MAX_STATEMENT_BYTES)
    }
  })
})

describe('cloud:starter -- de', () => {
  // The German Starter as cloud:owner put it in before the file grew: without the ids that start
  // with "de-1", "de-story-" and so on, which the additions have.
  const isNew = (id: string) => /^de-(1\d{3}$|[a-z])/.test(id)
  const first: StarterFile = {
    ...german,
    pack: { ...german.pack, decks: german.pack.decks.filter((d) => !isNew(d.id)), cards: german.pack.cards.filter((c) => !isNew(c.id!)) },
    stories: german.stories.filter((s) => !isNew(s.id)),
    questions: german.questions.filter((q) => !isNew(q.id)),
    grammarTopics: german.grammarTopics.filter((t) => !isNew(t.id)),
  }
  const setUp = async () => {
    const stored = await hashPassword(PASSWORD)
    await env.DB.batch(cloudOwnerStatements('first@example.com', stored, 1_000, crypto.randomUUID(), first).map((sql) => env.DB.prepare(sql)))
  }

  it('adds nothing to a Library that cloud:owner just filled: the ids are the same', async () => {
    await runCloudOwner('first@example.com')
    const seq = await counter()
    const before = await snapshot()
    await runStarter(german, 3_000)
    expect(await counter()).toBe(seq)
    expect(await snapshot()).toEqual(before)
  })

  it('adds only what the file got since, under the same Topic although it was renamed, and changes no record', async () => {
    await setUp()
    expect(first.pack.cards).toHaveLength(898)
    await env.DB.prepare("UPDATE records SET data = json_set(data, '$.name', 'Deutsch') WHERE tbl = 'topics'").run()
    const before = await snapshot()
    await runStarter(german, 3_000)

    const after = await snapshot()
    expect(after).toEqual(expect.arrayContaining(before))
    expect((await library<Topic>('topics')).map((t) => t.name)).toEqual(['Deutsch'])
    expect(ids(await library<Card>('cards'))).toEqual(ids(german.pack.cards as { id: string }[]))
    const decks = await library<Deck>('decks')
    expect(ids(decks)).toEqual(ids(german.pack.decks))
    expect(new Set(decks.map((d) => d.topicId))).toEqual(new Set(['starter-german']))
    expect(new Set(decks.map((d) => d.order)).size).toBe(decks.length)
    expect(ids(await library<Story>('stories'))).toEqual(ids(german.stories))
    expect(ids(await library<Question>('questions'))).toEqual(ids(german.questions))
    expect(ids(await library<GrammarTopic>('grammarTopics'))).toEqual(ids(german.grammarTopics))

    const seq = await counter()
    await runStarter(german, 4_000)
    expect(await counter()).toBe(seq)
    expect(await snapshot()).toEqual(after)
  })

  it('leaves deleted items deleted and edited ones as they are, with the cards of a deleted Deck', async () => {
    await setUp()
    const deck = first.pack.decks[0].id
    const story = first.stories[0].id
    const gone = first.pack.cards.filter((c) => c.deckId === deck).map((c) => c.id!)
    await env.DB.batch([
      env.DB.prepare("UPDATE records SET data = NULL, deleted = 1 WHERE owner = '*library' AND (id IN (?1, ?2, 'de-0072') OR json_extract(data, '$.deckId') = ?1)").bind(deck, story),
      env.DB.prepare("UPDATE records SET data = json_set(data, '$.english', 'my own meaning') WHERE owner = '*library' AND id = 'de-0073'"),
    ])
    await runStarter(german, 3_000)

    const cards = new Map((await library<Card>('cards')).map((c) => [c.id, c]))
    for (const id of [...gone, 'de-0072']) expect(cards.has(id), id).toBe(false)
    expect(cards.get('de-0073')!.english).toBe('my own meaning')
    expect(cards.size).toBe(german.pack.cards.length - gone.length - 1)
    expect((await library<Deck>('decks')).some((d) => d.id === deck)).toBe(false)
    expect((await library<Story>('stories')).some((s) => s.id === story)).toBe(false)
  })

  it('brings the picture of a card it adds', async () => {
    const card = german.pack.cards.find((c) => c.id === 'de-0042')!
    await runStarter({ ...german, pack: { ...german.pack, cards: [card] }, stories: [], questions: [], grammarTopics: [] })
    expect((await library<Card>('cards'))[0]).toMatchObject({ id: 'de-0042', imageId: 'starter-image-de-0042' })
    expect(ids(await library<{ id: string }>('images'))).toEqual(['starter-image-de-0042'])
    expect(await env.DB.prepare("SELECT type FROM blobs WHERE id = 'starter-image-de-0042'").first()).toEqual({ type: 'image/svg+xml' })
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
    expect(await library('cards')).toHaveLength(german.pack.cards.length + french.pack.cards.length + english.pack.cards.length)
    expect(await library('grammarTopics')).toHaveLength(german.grammarTopics.length + french.grammarTopics.length + english.grammarTopics.length)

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
