import { describe, expect, it } from 'vitest'
import { checkMeaning } from './answer'

const right = (typed: string, meaning: string) => checkMeaning(typed, meaning, 'en').verdict

describe('a hint in brackets', () => {
  it.each([
    ['you', 'you (informal)'],
    ['free', 'free (no charge)'],
    ['time', 'time (once, twice…)'],
    ['to leave', 'to leave (not: to quit doing something)'],
    ['him', '(to) him, (to) her'],
    ['you (informal)', 'you (informal)'],
  ])('may be left out: "%s" for "%s"', (typed, meaning) => {
    expect(right(typed, meaning)).toBe(right('word', 'word'))
  })

  it('does not make another word right', () => {
    expect(right('informal', 'you (informal)')).toBe(right('house', 'word'))
    expect(right('they', 'you (formal or plural)')).toBe(right('house', 'word'))
  })
})
