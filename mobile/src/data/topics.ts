/*
 * Topics over the local library, with the web's rules (src/data/topics.ts): a topic's name, colour
 * and archiving are the Library's, its daily goals are each User's own Goal (Progress, `goals`; see
 * core's personal.ts), joined onto the topic for the screens. Changing a Goal keeps the goal that
 * applied on each past day, so History still judges those days by it. A Private topic is the User's
 * own, kept in their Progress (`privateTopics`; core's privateTopics.ts), and listed after the
 * Library's Topics.
 */
import { goalWith } from '@lernzeit/core/personal'
import { allTopics, newPrivateTopic } from '@lernzeit/core/privateTopics'
import type { Task, Topic, TopicColor, TopicGoal, TopicWithGoal, WeekGoals } from '@lernzeit/core/types'
import type { LocalLibrary } from '../store/library'
import { newId } from './ids'

/** The tables `readTopics` reads, for live queries. */
export const TOPIC_TABLES = ['topics', 'privateTopics', 'goals'] as const

/** Every topic in display order, the Library's then the User's Private topics, with the signed-in User's Goal for each. */
export const readTopics = (library: LocalLibrary): TopicWithGoal[] => allTopics(library.list<Topic>('topics'), library.list<Topic>('privateTopics'), library.list<TopicGoal>('goals'))

/** Sets the User's own Goal for a topic from `today` on; past days keep the goal that applied then. */
export function setTopicGoal(library: LocalLibrary, topicId: string, goals: WeekGoals, today: string): void {
  library.write(() => library.put('goals', goalWith(topicId, library.get<TopicGoal>('goals', topicId), goals, today, Date.now())))
}

/** Adds a topic to the Library, with the goal as the User's own Goal for it. */
export function createTopic(library: LocalLibrary, input: { name: string; color: TopicColor; goals: WeekGoals }, today: string): Topic {
  return library.write(() => {
    const order = Math.max(-1, ...library.list<Topic>('topics').map((t) => t.order)) + 1
    const topic: Topic = { id: newId(), name: input.name.trim(), color: input.color, archived: false, order, createdAt: Date.now() }
    library.put('topics', topic)
    setTopicGoal(library, topic.id, input.goals, today)
    return topic
  })
}

/** Adds a Private topic: the User's own, in their Progress, with the goal as their Goal for it. */
export function createPrivateTopic(library: LocalLibrary, input: { name: string; color: TopicColor; goals: WeekGoals }, today: string): Topic {
  return library.write(() => {
    const topic = newPrivateTopic(newId(), input, library.list<Topic>('privateTopics'), Date.now())
    library.put('privateTopics', topic)
    setTopicGoal(library, topic.id, input.goals, today)
    return topic
  })
}

/**
 * Changes a topic: its name, colour and archiving in the Library, or for a Private topic in the
 * User's Progress (only written when one of them changes, so a Normal user setting their Goal
 * leaves a Library Topic alone), its goal as the User's own Goal.
 */
export function updateTopic(library: LocalLibrary, id: string, patch: { name?: string; color?: TopicColor; archived?: boolean; goals?: WeekGoals }, today: string): void {
  const { goals, ...shared } = patch
  library.write(() => {
    const own = library.get<Topic>('privateTopics', id)
    const tbl = own ? 'privateTopics' : 'topics'
    const topic = own ?? library.get<Topic>('topics', id)
    if (!topic) return
    const next: Topic = { ...topic }
    if (shared.name !== undefined) next.name = shared.name.trim() || topic.name
    if (shared.color) next.color = shared.color
    if (shared.archived !== undefined) next.archived = shared.archived
    if (next.name !== topic.name || next.color !== topic.color || next.archived !== topic.archived) library.put(tbl, next)
    if (goals) setTopicGoal(library, id, goals, today)
  })
}

/** Deletes one of the User's Private topics with its study history and Goal, as the web deletes a topic. Tasks just lose the link. */
export function deletePrivateTopic(library: LocalLibrary, id: string): void {
  library.write(() => {
    if (!library.get<Topic>('privateTopics', id)) return
    library.remove('privateTopics', id)
    library.remove('goals', id)
    for (const sessionId of library.listIds('sessions', { topicId: id })) library.remove('sessions', sessionId)
    for (const task of library.list<Task>('tasks', { topicId: id })) library.put('tasks', { ...task, topicId: undefined })
  })
}
