import { MINUTE } from '@lernzeit/core/time'

/** What the dial's ring fills up to. `none`: free time on a topic without a goal, one turn an hour. */
export interface DialFill {
  /** 0 to 1. The ring fills clockwise, and a full ring always means done. */
  share: number
  toward: 'session' | 'goal' | 'hour'
}

/**
 * How far the ring is filled: through the session when it has a length, else through the topic's goal
 * for the day, else through the current hour.
 */
export function dialFill({ elapsedMs, lengthMinutes, goal, doneToday }: { elapsedMs: number; lengthMinutes?: number; goal: number; doneToday: number }): DialFill {
  const clamp = (n: number) => Math.max(0, Math.min(1, n))
  if (lengthMinutes) return { share: clamp(elapsedMs / (lengthMinutes * MINUTE)), toward: 'session' }
  if (goal > 0) return { share: clamp(doneToday / goal), toward: 'goal' }
  return { share: (elapsedMs / (60 * MINUTE)) % 1, toward: 'hour' }
}

/** A running session's new length after adding `by` minutes, or undefined when it would be over at once. */
export function adjustedLength(targetMinutes: number, by: number, elapsedMs: number): number | undefined {
  const next = targetMinutes + by
  return next >= 1 && next <= 24 * 60 && next * MINUTE > elapsedMs + MINUTE ? next : undefined
}
