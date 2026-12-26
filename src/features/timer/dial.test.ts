import { describe, expect, it } from 'vitest'
import { MINUTE } from '@lernzeit/core/time'
import { adjustedLength, dialFill } from './dial'

describe('the dial', () => {
  it('fills through the session when it has a length', () => {
    expect(dialFill({ elapsedMs: 15 * MINUTE, lengthMinutes: 60, goal: 30, doneToday: 30 })).toEqual({ share: 0.25, toward: 'session' })
    expect(dialFill({ elapsedMs: 90 * MINUTE, lengthMinutes: 60, goal: 0, doneToday: 0 }).share).toBe(1)
  })
  it('fills through the goal of the day in free mode, past an hour too', () => {
    expect(dialFill({ elapsedMs: 68 * MINUTE, goal: 136, doneToday: 68 })).toEqual({ share: 0.5, toward: 'goal' })
    expect(dialFill({ elapsedMs: 68 * MINUTE, goal: 60, doneToday: 68 }).share).toBe(1)
  })
  it('turns once an hour without a goal', () => {
    expect(dialFill({ elapsedMs: 75 * MINUTE, goal: 0, doneToday: 75 })).toEqual({ share: 0.25, toward: 'hour' })
  })
  it('changes a running session’s length, but never ends it', () => {
    expect(adjustedLength(25, 5, 10 * MINUTE)).toBe(30)
    expect(adjustedLength(25, -5, 10 * MINUTE)).toBe(20)
    expect(adjustedLength(25, -5, 19.5 * MINUTE)).toBeUndefined()
  })
})
