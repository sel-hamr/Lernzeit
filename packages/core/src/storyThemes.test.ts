import { describe, expect, it } from 'vitest'
import { LEARNING_LANGUAGES } from './languages'
import { ALL_STORY_THEMES, featuredThemes, findThemes, pickTheme, storyThemes, THEME_GROUPS, themeOf } from './storyThemes'

const german = storyThemes('de')

describe('story themes', () => {
  it('has distinct ideas, each a scene of a sentence or two', () => {
    expect(new Set(ALL_STORY_THEMES.map((t) => t.name.toLowerCase())).size).toBe(ALL_STORY_THEMES.length)
    expect(new Set(ALL_STORY_THEMES.map((t) => t.scene)).size).toBe(ALL_STORY_THEMES.length)
    for (const { scene } of ALL_STORY_THEMES) {
      expect(scene.length).toBeGreaterThan(80)
      expect(scene).toMatch(/\.$/)
    }
  })

  it('has ideas in every group, and features ideas that exist', () => {
    for (const { code } of LEARNING_LANGUAGES) {
      const themes = storyThemes(code)
      for (const group of THEME_GROUPS) expect(themes.some((t) => t.group === group)).toBe(true)
      expect(featuredThemes(code)).toHaveLength(8)
      for (const t of featuredThemes(code)) expect(themes).toContain(t)
    }
  })

  it('shares 73 ideas, and gives each language 16 of its own in the same groups', () => {
    const shared = ALL_STORY_THEMES.filter((t) => !t.language)
    expect(shared).toHaveLength(73)
    const groupsOf = (code: string) =>
      ALL_STORY_THEMES.filter((t) => t.language === code)
        .map((t) => t.group)
        .sort()
    for (const { code } of LEARNING_LANGUAGES) {
      expect(storyThemes(code)).toHaveLength(89)
      expect(groupsOf(code)).toHaveLength(16)
      expect(groupsOf(code)).toEqual(groupsOf('de'))
    }
    expect(groupsOf('de').filter((g) => g === 'Fairy tales & legends')).toHaveLength(8)
  })

  it('keeps the German ideas to German', () => {
    const own = (code: 'de' | 'fr' | 'en') => storyThemes(code).filter((t) => t.language).map((t) => t.name)
    expect(own('de')).toEqual([
      'Little Red Riding Hood, retold',
      'Hansel and Gretel',
      'The Town Musicians of Bremen',
      'Rumpelstiltskin',
      'The Frog Prince',
      'The Pied Piper of Hamelin',
      'The Lorelei',
      'Till Eulenspiegel’s trick',
      'The detective’s first case',
      'The time machine',
      'First contact',
      'The big misunderstanding',
      'Lost in the city',
      'A trip to Berlin',
      'The German course',
      'Oktoberfest',
    ])
    expect(own('fr')).toEqual(expect.arrayContaining(['Cendrillon', 'Le Chat botté', 'La Belle et la Bête', 'A trip to Paris', '14 juillet', 'The French course']))
    expect(own('en')).toEqual(expect.arrayContaining(['Jack and the Beanstalk', 'Robin Hood', 'King Arthur', 'A trip to New York', 'Thanksgiving', 'The English course']))
    expect(storyThemes('fr').map((t) => t.name)).not.toContain('Oktoberfest')
    expect(storyThemes('en').map((t) => t.name)).not.toContain('Hansel and Gretel')
  })

  it('features each language’s own trip and tale', () => {
    expect(featuredThemes('de').map((t) => t.name)).toContain('A trip to Berlin')
    expect(featuredThemes('fr').map((t) => t.name)).toEqual(expect.arrayContaining(['A trip to Paris', 'Cendrillon']))
    expect(featuredThemes('en').map((t) => t.name)).toEqual(expect.arrayContaining(['A trip to New York', 'Jack and the Beanstalk']))
  })
})

describe('pickTheme', () => {
  it('picks one scene at a time, and clears it when it is picked again', () => {
    const [first, second] = german
    expect(pickTheme('', second.scene)).toBe(second.scene)
    expect(pickTheme(first.scene, second.scene)).toBe(second.scene)
    expect(pickTheme('a zoo', second.scene)).toBe(second.scene)
    expect(pickTheme(` ${second.scene} `, second.scene)).toBe('')
  })
})

describe('themeOf', () => {
  it('finds the idea whose scene is the theme, among the language’s ideas', () => {
    const idea = german[5]
    expect(themeOf(` ${idea.scene}\n`, 'de')).toBe(idea)
    expect(themeOf(idea.scene, 'fr')).toBeUndefined()
    expect(themeOf('a story about my cat', 'de')).toBeUndefined()
    expect(themeOf('', 'de')).toBeUndefined()
  })
})

describe('findThemes', () => {
  it('finds every idea of the language without a query or group', () => {
    expect(findThemes('', 'de')).toEqual(german)
    expect(findThemes('', 'fr')).toEqual(storyThemes('fr'))
  })

  it('searches names and scenes, ignoring case and accents', () => {
    expect(findThemes('CAFE', 'de').map((t) => t.name)).toContain('At the café')
    expect(findThemes('passport security suitcase', 'de').map((t) => t.name)).toEqual([])
    expect(findThemes('suitcase security', 'de').map((t) => t.name)).toEqual(['At the airport'])
    expect(findThemes('botte', 'fr').map((t) => t.name)).toEqual(['Le Chat botté'])
    expect(findThemes('botte', 'de')).toEqual([])
  })

  it('keeps to one group', () => {
    const health = findThemes('', 'de', 'Health')
    expect(health.length).toBeGreaterThan(0)
    expect(health.every((t) => t.group === 'Health')).toBe(true)
    expect(findThemes('train', 'de', 'Health')).toEqual([])
  })
})
