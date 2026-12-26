import { describe, expect, it } from 'vitest'
import { grammarStep, nextStory, questionsStep, reviewMinutes, reviewStep, storyCandidates, storyStep } from './dayPlan'
import type { GrammarTopic, StoryLevel } from './types'

const story = (id: string, level?: StoryLevel, readCount = 0, openedAt?: number) => ({ id, level, readCount, openedAt })

describe('the review step', () => {
  it('splits the questions into words met before and new words, and gives questions never asked more time', () => {
    const step = reviewStep({ total: 30, newCount: 14, newWords: 10 }, { ms: 0, reviewed: 0 }, 0)
    expect(step).toMatchObject({ status: 'todo', questions: 30, due: 20, newWords: 10, minutes: 8 })
  })
  it('is done once cards were reviewed and none wait, and rests when there was nothing', () => {
    const empty = { total: 0, newCount: 0, newWords: 0 }
    expect(reviewStep(empty, { ms: 0, reviewed: 0 }, 12).status).toBe('done')
    expect(reviewStep(empty, { ms: 0, reviewed: 0 }, 0).status).toBe('none')
  })
  it('uses the pace of the User once there are enough cards to tell', () => {
    expect(reviewMinutes(30, { ms: 19 * 60_000, reviewed: 19 })).toBe(4)
    expect(reviewMinutes(30, { ms: 20 * 20_000, reviewed: 20 })).toBe(10)
    expect(reviewMinutes(1, { ms: 0, reviewed: 0 })).toBe(1)
  })
})

describe('the story step', () => {
  it('weighs only unread stories of the easiest level', () => {
    const list = [story('b', 'B1'), story('a', 'A1'), story('read', 'A1', 1), story('none')]
    expect(storyCandidates(list).map((s) => s.id)).toEqual(['a'])
    expect(storyCandidates([story('read', 'A1', 2)])).toEqual([])
    expect(storyCandidates([story('none')]).map((s) => s.id)).toEqual(['none'])
  })
  it('picks the most familiar story, then the one with most words in decks', () => {
    const cover: Record<string, { words: number; known: number; learning: number; unknown: number }> = {
      a: { words: 100, known: 0, learning: 0, unknown: 5 },
      b: { words: 100, known: 10, learning: 20, unknown: 40 },
      c: { words: 100, known: 0, learning: 30, unknown: 10 },
    }
    expect(nextStory([story('a'), story('b'), story('c')], (s) => cover[s.id])?.id).toBe('c')
    expect(nextStory([], () => cover.a)).toBeUndefined()
  })
  it('is done once a read story was opened today', () => {
    const next = story('n', 'A1')
    expect(storyStep([next, story('r', 'A1', 1, 500)], next, 1000).status).toBe('todo')
    expect(storyStep([next, story('r', 'A1', 1, 1500)], next, 1000).status).toBe('done')
    expect(storyStep([next, story('opened', 'A1', 0, 1500)], next, 1000).status).toBe('todo')
    expect(storyStep([], undefined, 1000).status).toBe('none')
  })
})

describe('the grammar and question steps', () => {
  const topic = { id: 't' } as GrammarTopic
  it('puts due exercises before the next topic, and one topic a day is enough', () => {
    expect(grammarStep(3, topic, true).status).toBe('todo')
    expect(grammarStep(0, topic, false).status).toBe('todo')
    expect(grammarStep(0, topic, true).status).toBe('done')
    expect(grammarStep(0, undefined, false).status).toBe('none')
  })
  it('asks for a few questions, never more than there are', () => {
    expect(questionsStep(40, 0)).toMatchObject({ status: 'todo', goal: 5 })
    expect(questionsStep(2, 2)).toMatchObject({ status: 'done', goal: 2 })
    expect(questionsStep(0, 0).status).toBe('none')
  })
})
