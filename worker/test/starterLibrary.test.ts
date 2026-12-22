import { SELF } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { packCardRows } from '@lernzeit/core/cardPack'
import type { PullResponse, PulledChange } from '@lernzeit/core/sync'
import type { Card, Deck, Story, Topic } from '@lernzeit/core/types'
import { beforeEach, describe, expect, it } from 'vitest'
import { cloudOwnerStatements } from '../../scripts/cloud-owner-sql.ts'
import type { StarterFile } from '../../scripts/starter-sql.ts'
import { hashPassword } from '../src/password.ts'
import starterJson from '../../public/starter/german.json'
import { PASSWORD, clearSyncData, login, seedLibrary, seedUser, syncFetch } from './helpers.ts'

// The starter is in the Library from the start: `npm run cloud:owner` creating the first Admin puts
// it there, as `wrangler d1 execute` would run it against the real schema (GLOSSARY.md, docs/adr/0001).
const starter = starterJson as unknown as StarterFile

async function runCloudOwner(email: string, now = Date.now()): Promise<void> {
  const stored = await hashPassword('a new password 2')
  await env.DB.batch(cloudOwnerStatements(email, stored, now, crypto.randomUUID(), starter).map((sql) => env.DB.prepare(sql)))
}

async function tokenFor(email: string, password = PASSWORD): Promise<string> {
  const response = await login({ email, password, device: { name: 'Phone' } })
  return (await response.json<{ token: string }>()).token
}

/** Every change the User pulls from the start. */
async function pullAll(token: string): Promise<PulledChange[]> {
  const changes: PulledChange[] = []
  let cursor = ''
  for (;;) {
    const response = await syncFetch(`https://x/api/sync/pull?cursor=${cursor}`, { headers: { Authorization: `Bearer ${token}` } })
    expect(response.status).toBe(200)
    const page = await response.json<PullResponse>()
    changes.push(...page.changes)
    cursor = page.cursor
    if (!page.more) return changes
  }
}

const idsOf = (changes: PulledChange[], tbl: string) => changes.filter((c) => c.tbl === tbl).map((c) => c.id).sort()

beforeEach(async () => {
  await clearSyncData()
  await env.DB.batch([env.DB.prepare('DELETE FROM auth_tokens'), env.DB.prepare('DELETE FROM users')])
})

describe('the starter in the Library', () => {
  it("the first Admin's setup fills an empty Library, and a new Normal user pulls it on first sign-in with no Progress", async () => {
    await runCloudOwner('first@example.com')
    await seedUser({ id: 'sam', email: 'sam@example.com', role: 'normal' })

    const changes = await pullAll(await tokenFor('sam@example.com'))

    expect(idsOf(changes, 'decks')).toEqual(starter.pack.decks.map((d) => d.id).sort())
    expect(idsOf(changes, 'cards')).toEqual(starter.pack.cards.map((c) => c.id).sort())
    expect(idsOf(changes, 'stories')).toEqual(starter.stories.map((s) => s.id).sort())
    expect(idsOf(changes, 'questions')).toEqual(starter.questions.map((q) => q.id).sort())
    expect(idsOf(changes, 'grammarTopics')).toEqual(starter.grammarTopics.map((t) => t.id).sort())
    expect(idsOf(changes, 'topics')).toHaveLength(1)
    // Only Library records: nobody's reviews, answers or settings.
    expect(new Set(changes.map((c) => c.tbl))).toEqual(new Set(['topics', 'decks', 'cards', 'images', 'stories', 'questions', 'grammarTopics']))
  })

  it('holds the starter as the apps install it: cards with their decks under the German topic, and their pictures', async () => {
    const now = 1_780_000_000_000
    await runCloudOwner('first@example.com', now)
    const token = await tokenFor('first@example.com', 'a new password 2')
    const changes = await pullAll(token)
    const data = <T,>(tbl: string) => changes.filter((c) => c.tbl === tbl).map((c) => c.data as T)

    const [topic] = data<Topic>('topics')
    expect(topic).toMatchObject({ name: 'German', archived: false })
    // Goals and reading state are each User's own Progress, not part of the Library.
    expect(topic).not.toHaveProperty('goalMinutes')
    const decks = new Map(data<Deck>('decks').map((d) => [d.id, d]))
    expect([...decks.values()].every((d) => d.topicId === topic.id)).toBe(true)
    expect(data<Story>('stories').every((s) => s.topicId === topic.id && !('readCount' in s))).toBe(true)

    const cards = new Map(data<Card>('cards').map((c) => [c.id, c]))
    starter.pack.cards.forEach((pc, index) => {
      const card = cards.get(pc.id!)!
      const expected = packCardRows(pc, decks.get(pc.deckId)!, { id: pc.id!, now, index, imageId: card.imageId }).card
      expect(card).toEqual(JSON.parse(JSON.stringify(expected)))
    })

    const pictured = starter.pack.cards.filter((pc) => pc.image)
    expect(pictured.length).toBeGreaterThan(0)
    for (const pc of pictured) {
      const response = await SELF.fetch(`https://x/api/images/${cards.get(pc.id!)!.imageId}`, { headers: { Authorization: `Bearer ${token}` } })
      expect(response.status).toBe(200)
      const [, type, base64] = /^data:([^;]+);base64,(.*)$/.exec(pc.image!)!
      expect(response.headers.get('Content-Type')).toBe(type)
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0)))
    }
  })

  it('leaves a Library that already has records alone', async () => {
    await seedLibrary('someone', { cards: [{ id: 'der-topf', deckId: 'd1', german: 'Topf' }] })
    await runCloudOwner('first@example.com')

    const changes = await pullAll(await tokenFor('first@example.com', 'a new password 2'))
    expect(changes.map((c) => `${c.tbl}/${c.id}`)).toEqual(['cards/der-topf'])
  })

  it('adds nothing once there are Users, even to an empty Library (another Admin, a new password)', async () => {
    await seedUser({ id: 'owner', email: 'owner@example.com', role: 'admin' })
    await runCloudOwner('owner@example.com')
    await runCloudOwner('lea@example.com')

    expect(await pullAll(await tokenFor('lea@example.com', 'a new password 2'))).toEqual([])
  })
})
