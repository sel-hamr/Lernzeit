import { goalFor, isGoalHit } from '../goals'
import { MAX_STUDY_DAYS, MAX_STUDY_MINUTES, type GetStudyTimeParams, type LogStudyTimeParams, type SessionSummary, type StudyTimeResult } from '../protocol'
import { manualSessions } from '../sessions'
import { addDays, dateKeyIn, daysBetween, MINUTE, parseLocalDateTimeIn } from '../time'
import { withGoals } from '../personal'
import type { Session, TopicGoal } from '../types'
import { findTopic, invalid, localDateTime, userTopics, type ActionContext } from './shared'
import { DATE_KEY_RE } from './tasks'

const isDateKey = (day: string) => DATE_KEY_RE.test(day) && !Number.isNaN(Date.parse(day))
/** Minutes as people read them: whole minutes, or one decimal under ten. */
const round = (minutes: number) => (minutes < 10 ? Math.round(minutes * 10) / 10 : Math.round(minutes))

/** Study time per day and topic, with the daily goals, as History shows it. */
export async function getStudyTime({ from, to, topic }: GetStudyTimeParams, ctx: ActionContext): Promise<StudyTimeResult> {
  const today = dateKeyIn(ctx.now, ctx.timeZone)
  if (to !== undefined && !isDateKey(to)) throw invalid('to must be a date like 2026-10-20.')
  if (from !== undefined && !isDateKey(from)) throw invalid('from must be a date like 2026-10-14.')
  const last = to ?? today
  const first = from ?? addDays(last, -6)
  if (first > last) throw invalid('from must be on or before to.')
  if (daysBetween(first, last) + 1 > MAX_STUDY_DAYS) throw invalid(`Ask for at most ${MAX_STUDY_DAYS} days at once.`)

  const linked = topic ? await findTopic(ctx, topic) : undefined
  const [everyTopic, goals, sessions] = await Promise.all([
    userTopics(ctx),
    ctx.store.list<TopicGoal>('goals'),
    ctx.store.list<Session>('sessions', linked ? { topicId: linked.id } : undefined),
  ])
  // The Library's and the User's Private topics, in order, with the User's own Goal for each.
  // Archived topics still count for the time studied, but not for goals.
  const allTopics = withGoals(everyTopic, goals)
  const topics = linked ? allTopics.filter((t) => t.id === linked.id) : allTopics
  const names = new Map(allTopics.map((t) => [t.id, t.name]))
  const inRange = sessions.filter((s) => s.date >= first && s.date <= last)

  const minutes = new Map<string, Map<string, number>>()
  const bySource: Record<string, number> = {}
  for (const s of inRange) {
    let day = minutes.get(s.date)
    if (!day) minutes.set(s.date, (day = new Map()))
    day.set(s.topicId, (day.get(s.topicId) ?? 0) + s.minutes)
    bySource[s.source] = (bySource[s.source] ?? 0) + s.minutes
  }

  const totals = new Map(topics.map((t) => [t.id, { minutes: 0, goalMinutes: 0, daysGoalMet: 0, daysWithGoal: 0 }]))
  const days: StudyTimeResult['days'] = []
  for (let day = first; day <= last; day = addDays(day, 1)) {
    const done = minutes.get(day) ?? new Map<string, number>()
    let dayMinutes = 0
    let dayGoal = 0
    let goals = 0
    let met = 0
    const perTopic: Record<string, number> = {}
    for (const [topicId, value] of done) {
      dayMinutes += value
      perTopic[names.get(topicId) ?? 'Deleted topic'] = round(value)
    }
    for (const t of topics) {
      const total = totals.get(t.id)!
      const value = done.get(t.id) ?? 0
      total.minutes += value
      const goal = t.archived ? 0 : goalFor(t, day)
      if (goal <= 0) continue
      total.goalMinutes += goal
      total.daysWithGoal++
      dayGoal += goal
      goals++
      if (isGoalHit(value, goal)) {
        total.daysGoalMet++
        met++
      }
    }
    days.push({ date: day, minutes: round(dayMinutes), goalMinutes: dayGoal, goalMet: goals > 0 && met === goals, topics: perTopic })
  }

  return {
    from: first,
    to: last,
    today,
    totalMinutes: round(inRange.reduce((sum, s) => sum + s.minutes, 0)),
    topics: topics
      .filter((t) => !t.archived || totals.get(t.id)!.minutes > 0)
      .map((t) => {
        const total = totals.get(t.id)!
        return { topic: t.name, ...total, minutes: round(total.minutes) }
      }),
    days,
    bySource: Object.fromEntries(Object.entries(bySource).map(([source, value]) => [source, round(value)])),
  }
}

/** Logs study time that happened away from the timer, split at the owner's midnight. */
export async function logStudyTime({ topic, minutes, start, note }: LogStudyTimeParams, ctx: ActionContext): Promise<SessionSummary> {
  if (!(minutes > 0 && minutes <= MAX_STUDY_MINUTES)) throw invalid(`minutes must be more than 0 and at most ${MAX_STUDY_MINUTES}.`)
  const linked = await findTopic(ctx, topic)
  const startMs = start ? parseLocalDateTimeIn(start, ctx.timeZone) : ctx.now - minutes * MINUTE
  if (Number.isNaN(startMs)) throw invalid('start must be a local date and time like 2026-10-15T08:30.')
  const endMs = startMs + minutes * MINUTE
  if (endMs > ctx.now + MINUTE) throw invalid('Study time cannot end in the future.')
  for (const session of manualSessions({ topicId: linked.id, start: startMs, minutes, note }, ctx.newId(), ctx.timeZone)) ctx.store.put('sessions', session)
  return { topic: linked.name, minutes, start: localDateTime(ctx, startMs), end: localDateTime(ctx, endMs) }
}
