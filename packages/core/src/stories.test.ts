import { describe, expect, it } from 'vitest'
import type { Coverage } from './reader'
import { byReadability, storyLevels } from './stories'
import type { StoryLevel } from './types'

const story = (id: string, level: StoryLevel | undefined, cover: Partial<Coverage>) => ({ id, level, cover: { words: 100, known: 0, learning: 0, new: 0, unknown: 0, ...cover } })
const order = (stories: ReturnType<typeof story>[]) => byReadability(stories, (s) => s.cover).map((s) => s.id)

describe('byReadability', () => {
  it('puts the story with the most words known or being learned first', () => {
    expect(order([story('few', 'A1', { known: 10, new: 90 }), story('most', 'B1', { known: 30, learning: 40, unknown: 30 }), story('some', 'A1', { learning: 40, unknown: 60 })])).toEqual(['most', 'some', 'few'])
  })

  it('goes by the words in the decks, then by level, for a User who knows none yet', () => {
    expect(order([story('b1', 'B1', { new: 60, unknown: 40 }), story('none', undefined, { new: 60, unknown: 40 }), story('a1', 'A1', { new: 60, unknown: 40 }), story('decks', 'B2', { new: 80, unknown: 20 })])).toEqual(['decks', 'a1', 'b1', 'none'])
  })

  it('takes a story without words', () => {
    expect(order([story('empty', 'A1', { words: 0 }), story('a', 'A1', { known: 1 })])).toEqual(['a', 'empty'])
  })
})

describe('storyLevels', () => {
  it('lists the levels there are, easiest first', () => {
    expect(storyLevels([{ level: 'B1' }, { level: 'A1' }, {}, { level: 'B1' }])).toEqual([
      { level: 'A1', count: 1 },
      { level: 'B1', count: 2 },
    ])
  })
})
