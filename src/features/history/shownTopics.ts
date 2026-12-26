import type { Session, TopicColor, TopicWithGoal } from '@lernzeit/core/types'
import { WEEKDAYS } from '@lernzeit/core/time'
import { TOPIC_COLORS } from '@/lib/colors'

/** Whether the User has a Goal for the Topic on any weekday. */
export const hasGoal = (topic: Pick<TopicWithGoal, 'goalMinutes'>) => WEEKDAYS.some((day) => topic.goalMinutes[day] > 0)

/** The Topics that say something in History: the ones with a Goal, and the ones studied in `sessions`. */
export function topicsToShow<T extends Pick<TopicWithGoal, 'id' | 'goalMinutes'>>(topics: T[], sessions: Pick<Session, 'topicId'>[]): T[] {
  const studied = new Set(sessions.map((s) => s.topicId))
  return topics.filter((t) => hasGoal(t) || studied.has(t.id))
}

/**
 * The Topics with a colour each, to tell stacked bars apart: the first Topic of a colour keeps it and
 * a later one takes a free colour. Only for History; the Topic itself keeps the colour it has.
 */
export function withOwnColors<T extends { color: TopicColor }>(topics: T[]): T[] {
  const free = TOPIC_COLORS.filter((color) => !topics.some((t) => t.color === color))
  const taken = new Set<TopicColor>()
  return topics.map((topic) => {
    if (!taken.has(topic.color)) {
      taken.add(topic.color)
      return topic
    }
    const color = free.shift()
    return color ? { ...topic, color } : topic
  })
}
