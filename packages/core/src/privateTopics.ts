/*
 * Private topics: Topics a User makes for themselves (GLOSSARY.md). They are that User's Progress,
 * kept in the `privateTopics` table, so the cloud keeps them in the User's own partition and only
 * their devices pull them; a Normal user may write them as they may write any Progress.
 *
 * A Private topic is stored in the same shape as a Library Topic (name, colour, archiving, order),
 * and its Goal is in `goals` under its id like any Topic's. So the timer, History, Goals and Tasks
 * take both kinds alike. It holds no Decks, stories or other Library items: the pickers that attach
 * a Library item to a Topic offer the Library's Topics only (`libraryTopics`).
 */
import { withGoals } from './personal'
import type { Topic, TopicColor, TopicGoal, TopicWithGoal } from './types'

const byOrder = (a: Topic, b: Topic) => a.order - b.order

/** The Library's Topics, then the User's Private topics (marked `private`), each in its order and with the User's Goal. */
export function allTopics(library: Topic[], own: Topic[], goals: TopicGoal[]): TopicWithGoal[] {
  return [
    ...withGoals([...library].sort(byOrder), goals),
    ...withGoals([...own].sort(byOrder), goals).map((topic): TopicWithGoal => ({ ...topic, private: true })),
  ]
}

/** The Topics a Library item (a Deck, a story) may count toward: the Library's, never a Private topic. */
export function libraryTopics<T extends { private?: true }>(topics: T[]): T[] {
  return topics.filter((topic) => !topic.private)
}

/** A new Private topic after the User's others. */
export function newPrivateTopic(id: string, input: { name: string; color: TopicColor }, others: Topic[], now: number): Topic {
  const order = Math.max(-1, ...others.map((t) => t.order)) + 1
  return { id, name: input.name.trim(), color: input.color, archived: false, order, createdAt: now }
}
