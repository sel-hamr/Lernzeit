import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FIGURES, METHOD, minutesADay, PACES, STORY_DEMO } from './content'

const starters = ['german', 'french', 'english'].map(
  (name) => JSON.parse(readFileSync(`public/starter/${name}.json`, 'utf8')) as { stories: { title: string; text: string }[]; grammarTopics: unknown[] },
)
const total = (key: 'stories' | 'grammarTopics') => starters.reduce((sum, starter) => sum + starter[key].length, 0)

describe('welcome page', () => {
  it('names as many stories and grammar topics as the Starters have', () => {
    expect(FIGURES[0].value).toBe(total('stories'))
    expect(FIGURES[1].value).toBe(total('grammarTopics'))
  })

  it('shows one story of each language from its Starter, with its own words and length', () => {
    const textOf = (starter: number, title: string) => starters[starter].stories.find((story) => story.title === title)?.text ?? ''
    expect(STORY_DEMO.stories.map(([, , language]) => language)).toEqual(['de', 'fr', 'en'])
    STORY_DEMO.stories.forEach(([title, words], i) => expect(`${textOf(i, title).split(/\s+/).length} words`, title).toBe(words))
    expect(textOf(1, METHOD.read.story)).toContain(METHOD.read.sentence.replaceAll('*', ''))
  })

  it('spreads the same week over six or seven days', () => {
    expect(PACES.map(({ week }) => minutesADay(week, false))).toEqual([15, 45, 120])
    expect(PACES.map(({ week }) => minutesADay(week, true))).toEqual([18, 53, 140])
  })
})
