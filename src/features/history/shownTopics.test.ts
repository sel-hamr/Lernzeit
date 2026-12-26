import { describe, expect, it } from 'vitest'
import type { TopicColor } from '@lernzeit/core/types'
import { uniformGoals } from '@lernzeit/core/goals'
import { topicsToShow, withOwnColors } from './shownTopics'

const topic = (id: string, color: TopicColor, minutes = 0) => ({ id, color, goalMinutes: uniformGoals(minutes) })

describe('withOwnColors', () => {
  it('gives a later Topic of a taken colour a free one, and leaves the others alone', () => {
    const colors = withOwnColors([topic('ai', 'blue'), topic('coding', 'sage'), topic('fr', 'blue'), topic('en', 'blue')]).map((t) => t.color)
    expect(colors.slice(0, 2)).toEqual(['blue', 'sage'])
    expect(new Set(colors).size).toBe(4)
  })

  it('keeps the colours once none is free', () => {
    const many = Array.from({ length: 10 }, (_, i) => topic(`t${i}`, 'blue'))
    const colors = withOwnColors(many).map((t) => t.color)
    expect(new Set(colors).size).toBe(8)
    expect(colors).toHaveLength(10)
  })
})

describe('topicsToShow', () => {
  it('leaves out a Topic with no Goal and no study time', () => {
    const topics = [topic('goal', 'sage', 10), topic('studied', 'blue'), topic('neither', 'clay')]
    expect(topicsToShow(topics, [{ topicId: 'studied' }]).map((t) => t.id)).toEqual(['goal', 'studied'])
  })
})
