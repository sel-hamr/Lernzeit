import { db, newId, type LernzeitDB } from '@/db/db'
import type { Topic, TopicColor, TopicWithGoal, WeekGoals } from '@lernzeit/core/types'
import { goalWith } from '@lernzeit/core/personal'
import { allTopics, newPrivateTopic } from '@lernzeit/core/privateTopics'
import { manualSessions } from '@lernzeit/core/sessions'
import { dateKey } from '@lernzeit/core/time'

/** Every topic in display order, the Library's then the User's Private topics, with the signed-in User's Goal for each. */
export async function readTopics(database: LernzeitDB = db): Promise<TopicWithGoal[]> {
  const [topics, own, goals] = await Promise.all([database.topics.toArray(), database.privateTopics.toArray(), database.goals.toArray()])
  return allTopics(topics, own, goals)
}

/** Sets the User's own Goal for a topic from today on (Progress); past days keep the goal that applied then. */
export async function setTopicGoal(topicId: string, goals: WeekGoals, database: LernzeitDB = db) {
  await database.transaction('rw', database.goals, async () => {
    const now = Date.now()
    await database.goals.put(goalWith(topicId, await database.goals.get(topicId), goals, dateKey(now), now))
  })
}

/** Adds a topic to the Library, with the goal as the User's own Goal for it. */
export async function createTopic(input: { name: string; color: TopicColor; goals: WeekGoals }, database: LernzeitDB = db) {
  const now = Date.now()
  const order = ((await database.topics.orderBy('order').last())?.order ?? -1) + 1
  const topic: Topic = {
    id: newId(),
    name: input.name.trim(),
    color: input.color,
    archived: false,
    order,
    createdAt: now,
  }
  await database.topics.add(topic)
  await setTopicGoal(topic.id, input.goals, database)
  return topic
}

/** Adds a Private topic: the User's own, in their Progress, with the goal as their Goal for it. */
export async function createPrivateTopic(input: { name: string; color: TopicColor; goals: WeekGoals }, database: LernzeitDB = db) {
  const topic = newPrivateTopic(newId(), input, await database.privateTopics.toArray(), Date.now())
  await database.privateTopics.add(topic)
  await setTopicGoal(topic.id, input.goals, database)
  return topic
}

/**
 * Changes a topic: its name, colour and archiving (only written when one of them changes), in the
 * Library or, for a Private topic, in the User's Progress; its goal as the User's own Goal.
 */
export async function updateTopic(
  id: string,
  patch: { name?: string; color?: TopicColor; goals?: WeekGoals; archived?: boolean },
  database: LernzeitDB = db,
) {
  const { goals, ...shared } = patch
  if (Object.keys(shared).length) {
    await database.transaction('rw', [database.topics, database.privateTopics], async () => {
      const own = await database.privateTopics.get(id)
      const table = own ? database.privateTopics : database.topics
      const topic = own ?? (await database.topics.get(id))
      if (!topic) return
      const next: Topic = { ...topic }
      if (shared.name !== undefined) next.name = shared.name.trim() || topic.name
      if (shared.color) next.color = shared.color
      if (shared.archived !== undefined) next.archived = shared.archived
      if (next.name !== topic.name || next.color !== topic.color || next.archived !== topic.archived) await table.put(next)
    })
  }
  if (goals) await setTopicGoal(id, goals, database)
}

/**
 * Deletes a topic, its study history and the Goal for it. Tasks and decks just lose the link. A
 * Private topic goes from the User's Progress and leaves the Library untouched (it holds no decks).
 */
export async function deleteTopic(id: string, database: LernzeitDB = db) {
  await database.transaction('rw', [database.topics, database.privateTopics, database.goals, database.sessions, database.tasks, database.decks, database.kv], async () => {
    const own = await database.privateTopics.get(id)
    if (own) await database.privateTopics.delete(id)
    else {
      await database.topics.delete(id)
      await database.decks.filter((d) => d.topicId === id).modify({ topicId: undefined })
    }
    await database.goals.delete(id)
    await database.sessions.where('topicId').equals(id).delete()
    await database.tasks.where('topicId').equals(id).modify({ topicId: undefined })
  })
}

/** Log study time that happened away from the timer. */
export async function logManualSession(
  input: { topicId: string; start: number; minutes: number; note?: string },
  database: LernzeitDB = db,
) {
  await database.sessions.bulkAdd(manualSessions(input, newId()))
}
