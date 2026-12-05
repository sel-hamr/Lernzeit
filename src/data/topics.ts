import { db, newId, type LernzeitDB } from '@/db/db'
import type { Topic, TopicColor, TopicWithGoal, WeekGoals } from '@lernzeit/core/types'
import { goalWith, withGoals } from '@lernzeit/core/personal'
import { manualSessions } from '@lernzeit/core/sessions'
import { dateKey } from '@lernzeit/core/time'

/** Every topic in display order, with the signed-in User's Goal for it. */
export async function readTopics(database: LernzeitDB = db): Promise<TopicWithGoal[]> {
  const [topics, goals] = await Promise.all([database.topics.orderBy('order').toArray(), database.goals.toArray()])
  return withGoals(topics, goals)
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

/**
 * Changes a topic: its name, colour and archiving in the Library (only written when one of them
 * changes), its goal as the User's own Goal.
 */
export async function updateTopic(
  id: string,
  patch: { name?: string; color?: TopicColor; goals?: WeekGoals; archived?: boolean },
  database: LernzeitDB = db,
) {
  const { goals, ...shared } = patch
  if (Object.keys(shared).length) {
    await database.transaction('rw', database.topics, async () => {
      const topic = await database.topics.get(id)
      if (!topic) return
      const next: Topic = { ...topic }
      if (shared.name !== undefined) next.name = shared.name.trim() || topic.name
      if (shared.color) next.color = shared.color
      if (shared.archived !== undefined) next.archived = shared.archived
      if (next.name !== topic.name || next.color !== topic.color || next.archived !== topic.archived) await database.topics.put(next)
    })
  }
  if (goals) await setTopicGoal(id, goals, database)
}

/** Deletes a topic, its study history and the Goal for it. Tasks and decks just lose the link. */
export async function deleteTopic(id: string, database: LernzeitDB = db) {
  await database.transaction('rw', [database.topics, database.goals, database.sessions, database.tasks, database.decks, database.kv], async () => {
    await database.topics.delete(id)
    await database.goals.delete(id)
    await database.sessions.where('topicId').equals(id).delete()
    await database.tasks.where('topicId').equals(id).modify({ topicId: undefined })
    await database.decks.filter((d) => d.topicId === id).modify({ topicId: undefined })
  })
}

/** Log study time that happened away from the timer. */
export async function logManualSession(
  input: { topicId: string; start: number; minutes: number; note?: string },
  database: LernzeitDB = db,
) {
  await database.sessions.bulkAdd(manualSessions(input, newId()))
}
