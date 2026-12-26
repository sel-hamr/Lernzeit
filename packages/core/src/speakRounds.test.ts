import { describe, expect, it } from 'vitest'
import { modelAnswer, speakOrder, speakRound, speakWords, startSpeakRound, takeSeconds, type SpeakEvent, type SpeakRound } from './speakRounds'

const run = (round: SpeakRound, ...events: SpeakEvent[]) => events.reduce(speakRound, round)
const start: SpeakEvent = { type: 'start' }
const stop = (seconds: number, url?: string): SpeakEvent => ({ type: 'stop', take: { seconds, url } })

describe('takeSeconds', () => {
  it('gives less time for each take, and more in all at a higher level', () => {
    expect(takeSeconds(undefined)).toEqual([60, 45, 30])
    expect(takeSeconds('A1')).toEqual([60, 45, 30])
    expect(takeSeconds('A2')).toEqual([90, 60, 45])
    expect(takeSeconds('B1')).toEqual([120, 90, 60])
    expect(takeSeconds('C2')).toEqual([120, 90, 60])
  })
  it('gives every take the first time when asked', () => {
    expect(takeSeconds('A1', true)).toEqual([60, 60, 60])
    expect(takeSeconds('B2', true)).toEqual([120, 120, 120])
  })
})

describe('speakRound', () => {
  const fresh = startSpeakRound([60, 45, 30], true)

  it('goes: think, take 1, compare, take 2, take 3, end', () => {
    const kinds: string[] = [fresh.step.kind]
    let round = fresh
    for (const event of [start, stop(50), { type: 'next' }, start, stop(40), start, stop(30)] as SpeakEvent[]) {
      round = speakRound(round, event)
      kinds.push(round.step.kind)
    }
    expect(kinds).toEqual(['prepare', 'speaking', 'compare', 'ready', 'speaking', 'ready', 'speaking', 'end'])
    expect(round.takes.map((t) => t.seconds)).toEqual([50, 40, 30])
  })

  it('skips the comparison when there is no answer to compare with', () => {
    expect(run(startSpeakRound([60, 45, 30], false), start, stop(50)).step).toEqual({ kind: 'ready' })
  })

  it('offers only the running take again when the page is hidden', () => {
    const second = run(fresh, start, stop(50, 'blob:1'), { type: 'next' }, start)
    const hidden = speakRound(second, { type: 'hide' })
    expect(hidden.step).toEqual({ kind: 'ready', again: 'hidden' })
    expect(hidden.takes).toEqual([{ seconds: 50, url: 'blob:1' }])
    // The late end of the dropped take is not a take.
    expect(speakRound(hidden, stop(12))).toBe(hidden)
  })

  it('keeps its step when the page is hidden outside a take', () => {
    expect(speakRound(fresh, { type: 'hide' })).toBe(fresh)
    const compare = run(fresh, start, stop(50))
    expect(speakRound(compare, { type: 'hide' })).toBe(compare)
  })

  it('does not count a take stopped at once', () => {
    const slip = run(fresh, start, stop(0))
    expect(slip.step).toEqual({ kind: 'ready', again: 'short' })
    expect(slip.takes).toEqual([])
  })

  it('counts takes without a recording', () => {
    const round = run(fresh, start, stop(50), { type: 'next' }, start, stop(40), start, stop(30))
    expect(round.step.kind).toBe('end')
    expect(round.takes.every((t) => t.url === undefined)).toBe(true)
  })

  it('ends early with the takes there are, but not without one or during one', () => {
    expect(speakRound(fresh, { type: 'finish' })).toBe(fresh)
    const compare = run(fresh, start, stop(50))
    expect(speakRound(compare, { type: 'finish' })).toMatchObject({ step: { kind: 'end' }, takes: [{ seconds: 50 }] })
    const speaking = run(compare, { type: 'next' }, start)
    expect(speakRound(speaking, { type: 'finish' })).toBe(speaking)
  })
})

describe('speakOrder', () => {
  it('counts typed and spoken answers alike, never answered first', () => {
    const questions = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, set: 'S', createdAt: i }))
    const typed = [{ questionId: 'a', at: 10 }, { questionId: 'b', at: 20 }]
    expect(speakOrder(questions, typed, { a: { at: 40 }, c: { at: 30 } }).map((q) => q.id)).toEqual(['d', 'b', 'c', 'a'])
  })
})

describe('what a Question offers', () => {
  it('compares with your own answer before the suggested one', () => {
    expect(modelAnswer({ myAnswer: 'Ich heiße Tom.', suggested: 'Ich heiße Anna.' })).toBe('Ich heiße Tom.')
    expect(modelAnswer({ myAnswer: ' ', suggested: 'Ich heiße Anna.' })).toBe('Ich heiße Anna.')
    expect(modelAnswer({})).toBeUndefined()
  })
  it('keeps the list of words short, with the useful ones first', () => {
    const suggested = Array.from({ length: 30 }, (_, i) => `wort${i}`).join(' ')
    const words = speakWords({ id: 'q', words: ['der Beruf'], suggested })
    expect(words).toHaveLength(12)
    expect(words[0]).toBe('der Beruf')
  })
  it('leaves out words that a useful phrase already shows', () => {
    expect(speakWords({ id: 'q', words: ['I live in', 'near'], suggested: 'I live in Rabat.' })).toEqual(['I live in', 'near', 'Rabat'])
  })
})
