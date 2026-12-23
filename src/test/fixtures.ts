import { newId, updateSettings, KV_KEYS, type LernzeitDB } from '@/db/db'
import { installStarterTopics, STARTER_GRAMMAR_VERSION } from '@/data/grammar'
import { prepareCardPack, writeCardPack } from '@/data/io'
import { createTopic } from '@/data/topics'
import { uniformGoals } from '@lernzeit/core/goals'
import type { StoredImage } from '@lernzeit/core/types'
import { loadPack, PACK, packLevels } from '@/languages'

function svgImage(body: string): StoredImage {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="180" viewBox="0 0 120 90">${body}</svg>`
  return { id: newId(), blob: new Blob([svg], { type: 'image/svg+xml' }), width: 240, height: 180, fit: 'contain' }
}

/**
 * Puts every level of the German pack into an empty database, as installs from before language
 * packs had it: its decks, cards, stories, questions and grammar, under a German topic.
 */
async function installStarter(database: LernzeitDB): Promise<void> {
  const pack = packLevels(await loadPack(), PACK.levels)
  const german = await createTopic({ name: PACK.name, color: 'sage', goals: uniformGoals(30) }, database)
  const images = new Map([...pack.art].map(([cardId, body]) => [cardId, svgImage(body)]))
  await database.images.bulkAdd([...images.values()])
  await writeCardPack(await prepareCardPack(pack.cards), { imageForCard: (id) => images.get(id)?.id }, database)
  const now = Date.now()
  // The Stories page shows the newest first, the Questions page the oldest first: both keep the pack's order.
  await database.stories.bulkAdd(pack.stories.map(({ topic, ...story }, i) => ({ ...story, topicId: topic === german.name ? german.id : undefined, createdAt: now - i, updatedAt: now - i })))
  await database.questions.bulkAdd(pack.questions.map((q, i) => ({ ...q, createdAt: now + i, updatedAt: now + i })))
  await installStarterTopics(pack.topics, database)
  await updateSettings({ levels: [...PACK.levels] }, database)
  await database.kv.bulkPut([
    { key: KV_KEYS.starterGrammar, value: STARTER_GRAMMAR_VERSION },
    { key: KV_KEYS.starterConjugations, value: now },
  ])
}

/** The German pack (see `installStarter`), and an AI topic with an empty deck, for tests about more than one topic. */
export async function seedGerman(database: LernzeitDB): Promise<void> {
  await installStarter(database)
  const ai = await createTopic({ name: 'AI', color: 'blue', goals: uniformGoals(120) }, database)
  await database.decks.add({
    id: newId(), name: 'AI terms', topicId: ai.id, newPerDay: 15, reviewsPerDay: 150,
    directions: { imageToDe: false, enToDe: true, deToEn: true }, order: 100, createdAt: Date.now(),
  })
}
