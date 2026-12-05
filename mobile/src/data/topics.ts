/*
 * Topics over the local library, with the web's rules (src/data/topics.ts): a topic's name, colour
 * and archiving are the Library's, its daily goals are each User's own Goal (Progress, `goals`; see
 * core's personal.ts), joined onto the topic for the screens. Changing a Goal keeps the goal that
 * applied on each past day, so History still judges those days by it.
 */
import { goalWith, withGoals } from '@lernzeit/core/personal'
import type { Topic, TopicColor, TopicGoal, TopicWithGoal, WeekGoals } from '@lernzeit/core/types'
import type { LocalLibrary } from '../store/library'
import { newId } from './ids'

/** Every topic in display order, with the signed-in User's Goal for it. */
export const readTopics = (library: LocalLibrary): TopicWithGoal[] =>
  withGoals(
    library.list<Topic>('topics').sort((a, b) => a.order - b.order),
    library.list<TopicGoal>('goals'),
  )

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

/**
 * Changes a topic: its name, colour and archiving in the Library (only written when one of them
 * changes, so a Normal user setting their Goal leaves it alone), its goal as the User's own Goal.
 */
export function updateTopic(library: LocalLibrary, id: string, patch: { name?: string; color?: TopicColor; archived?: boolean; goals?: WeekGoals }, today: string): void {
  const { goals, ...shared } = patch
  library.write(() => {
    const topic = library.get<Topic>('topics', id)
    if (!topic) return
    const next: Topic = { ...topic }
    if (shared.name !== undefined) next.name = shared.name.trim() || topic.name
    if (shared.color) next.color = shared.color
    if (shared.archived !== undefined) next.archived = shared.archived
    if (next.name !== topic.name || next.color !== topic.color || next.archived !== topic.archived) library.put('topics', next)
    if (goals) setTopicGoal(library, id, goals, today)
  })
}
