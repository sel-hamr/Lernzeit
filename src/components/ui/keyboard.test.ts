import { describe, expect, it } from 'vitest'
import { arrowTarget } from './keyboard'

describe('arrowTarget', () => {
  it('goes to the next and the one before, and the ends join up', () => {
    expect(arrowTarget('ArrowRight', 0, 3)).toBe(1)
    expect(arrowTarget('ArrowDown', 2, 3)).toBe(0)
    expect(arrowTarget('ArrowLeft', 2, 3)).toBe(1)
    expect(arrowTarget('ArrowUp', 0, 3)).toBe(2)
  })
  it('goes to the ends with Home and End', () => {
    expect(arrowTarget('Home', 2, 3)).toBe(0)
    expect(arrowTarget('End', 0, 3)).toBe(2)
  })
  it('starts from an end when nothing is picked', () => {
    expect(arrowTarget('ArrowRight', -1, 3)).toBe(0)
    expect(arrowTarget('ArrowLeft', -1, 3)).toBe(2)
  })
  it('leaves every other key alone', () => {
    expect(arrowTarget('Tab', 0, 3)).toBeUndefined()
    expect(arrowTarget('Enter', 0, 3)).toBeUndefined()
    expect(arrowTarget('ArrowRight', -1, 0)).toBeUndefined()
  })
})
