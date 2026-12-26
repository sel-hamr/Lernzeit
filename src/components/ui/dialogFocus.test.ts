import { describe, expect, it } from 'vitest'
import { asksForText } from './dialogFocus'

const field = (type: string, value = '', disabled = false) => ({ type, value, disabled })

describe('asksForText', () => {
  it('is true for an empty text field', () => {
    for (const type of ['text', 'search', 'password', 'textarea']) expect(asksForText(field(type)), type).toBe(true)
  })
  it('is false while editing something that has text, so a phone keyboard stays down', () => {
    expect(asksForText(field('text', 'Hund'))).toBe(false)
  })
  it('is false for other fields and for none', () => {
    expect(asksForText(field('select-one'))).toBe(false)
    expect(asksForText(field('checkbox'))).toBe(false)
    expect(asksForText(field('text', '', true))).toBe(false)
    expect(asksForText(null)).toBe(false)
  })
})
