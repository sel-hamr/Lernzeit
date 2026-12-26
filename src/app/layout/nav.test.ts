import { describe, expect, it } from 'vitest'
import { pickedState } from '@lernzeit/core/picked'
import { PLUGINS } from '@/app/plugins'
import { groupFeatures, hidesBottomBar, isMenuPage, menuItems, pageTitle, phoneTabs, roundTitle, sidebarTopics } from './nav'

const without = (...ids: string[]) => PLUGINS.filter((p) => !ids.includes(p.id))
const ids = (list: { id: string }[]) => list.map((p) => p.id)

describe('phoneTabs', () => {
  it('is Today, Cards, Stories, Timer in that order', () => {
    expect(ids(phoneTabs(PLUGINS))).toEqual(['today', 'flashcards', 'stories', 'timer'])
  })
  it('leaves a turned-off feature out without replacing it', () => {
    expect(ids(phoneTabs(without('stories')))).toEqual(['today', 'flashcards', 'timer'])
  })
})

describe('menuItems', () => {
  it('lists every other enabled page', () => {
    expect(ids(menuItems(PLUGINS))).toEqual(['grammar', 'sentences', 'questions', 'docs', 'genders', 'recall', 'sounds', 'speak', 'history', 'board'])
  })
  it('does not list a turned-off tab or page', () => {
    const list = ids(menuItems(without('stories', 'grammar')))
    expect(list).not.toContain('stories')
    expect(list).not.toContain('grammar')
    expect(list).toContain('board')
  })
})

describe('groupFeatures', () => {
  const shape = (features: typeof PLUGINS) => groupFeatures(features).map(({ group, items }) => [group, ids(items)])
  it('groups the phone menu as the sidebar, without the tabs', () => {
    expect(shape(menuItems(PLUGINS))).toEqual([
      ['Learn', ['grammar', 'sentences', 'questions']],
      ['Train', ['genders', 'recall', 'sounds', 'speak']],
      ['Plan', ['docs', 'history', 'board']],
    ])
  })
  it('leaves out a group with every page turned off', () => {
    expect(shape(without('genders', 'recall', 'sounds', 'speak')).map(([group]) => group)).toEqual(['Learn', 'Plan'])
  })
})

describe('isMenuPage', () => {
  it('is true on pages the menu opens and on the pages under them', () => {
    for (const path of ['/grammar', '/grammar/review', '/questions/practice', '/docs/new', '/settings']) expect(isMenuPage(PLUGINS, path), path).toBe(true)
  })
  it('is false where a tab is lit', () => {
    for (const path of ['/', '/flashcards', '/flashcards/days/2026-12-26', '/stories/x', '/timer']) expect(isMenuPage(PLUGINS, path), path).toBe(false)
  })
})

describe('pageTitle', () => {
  it('names the feature of the page', () => {
    expect(pageTitle(PLUGINS, { pathname: '/' })).toBe('Today · Lernzeit')
    expect(pageTitle(PLUGINS, { pathname: '/stories/x' })).toBe('Stories · Lernzeit')
    expect(pageTitle(PLUGINS, { pathname: '/settings' })).toBe('Settings · Lernzeit')
  })
  it('names a round after what it practises', () => {
    expect(pageTitle(PLUGINS, { pathname: '/flashcards/review', search: '?decks=a' })).toBe('Review · Lernzeit')
    expect(pageTitle(PLUGINS, { pathname: '/flashcards/review', search: '?decks=a&cards=all' })).toBe('Flashcard practice · Lernzeit')
    expect(pageTitle(PLUGINS, { pathname: '/flashcards/review', state: pickedState(['c1']) })).toBe('Flashcard practice · Lernzeit')
    expect(pageTitle(PLUGINS, { pathname: '/grammar/t1/practice' })).toBe('Grammar practice · Lernzeit')
  })
  it('is the app alone on an unknown address', () => {
    expect(pageTitle(PLUGINS, { pathname: '/nowhere' })).toBe('Lernzeit')
  })
})

describe('roundTitle', () => {
  it('leaves pages with a title of their own alone', () => {
    for (const path of ['/', '/flashcards', '/grammar', '/grammar/t1', '/questions/practice']) expect(roundTitle({ pathname: path }), path).toBeUndefined()
  })
})

describe('sidebarTopics', () => {
  it('leaves out topics with neither a goal nor time today', () => {
    const topics = [{ goal: 0, done: 0 }, { goal: 30, done: 0 }, { goal: 0, done: 12 }]
    expect(sidebarTopics(topics)).toEqual([topics[1], topics[2]])
  })
})

describe('hidesBottomBar', () => {
  it('hides the bar while practising flashcards', () => {
    expect(hidesBottomBar('/flashcards/review')).toBe(true)
  })
  it('keeps it on Flashcards and other pages', () => {
    expect(hidesBottomBar('/flashcards')).toBe(false)
    expect(hidesBottomBar('/')).toBe(false)
    expect(hidesBottomBar('/questions/practice')).toBe(false)
    expect(hidesBottomBar('/sentences')).toBe(false)
  })
})
