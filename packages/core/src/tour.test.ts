import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { LEARNING_LANGUAGES, type LanguageCode } from './languages'
import { storyThemes } from './storyThemes'
import { FIRST_TOUR_STOPS, stopsFor, TOUR_MENU, TOUR_STOPS, tourRoute, tourStops, tourTarget, type TourFacts, type TourStop } from './tour'

const SRC = fileURLToPath(new URL('../../../src', import.meta.url))

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.test.ts') ? [path] : []
  })
}

const code = sources(SRC).map((file) => readFileSync(file, 'utf8')).join('\n')
const ALL_FEATURES = ['today', 'timer', 'flashcards', 'grammar', 'stories', 'sentences', 'questions', 'docs', 'genders', 'recall', 'sounds', 'speak', 'history', 'board']
const EVERYTHING: TourFacts = { language: 'de', cards: true, story: 'story-1', notes: true, recall: true, wide: true, canEdit: true }
const NOTHING: TourFacts = { language: 'de', cards: false, notes: false, recall: true, wide: true, canEdit: true }
const ids = (stops: Pick<TourStop, 'id'>[]) => stops.map((s) => s.id)
const stop = (id: string, language: LanguageCode = 'de') => tourStops(ALL_FEATURES, { ...EVERYTHING, language }).find((s) => s.id === id)!

const EVERY_STOP = [...FIRST_TOUR_STOPS, ...TOUR_STOPS]

describe('the first tour', () => {
  const first = (facts: Partial<TourFacts> = {}, features = ALL_FEATURES) => tourStops(features, { ...EVERYTHING, canEdit: false, ...facts }, FIRST_TOUR_STOPS)

  it('is five short stops: the plan, an answer, a rating, a word and the menu', () => {
    expect(ids(first())).toEqual(['first-plan', 'first-answer', 'first-rate', 'first-word', 'first-menu'])
    for (const s of [...first(), ...first({ notes: false })]) expect(s.body.replace(/<[^>]+>/g, '').split(' ').length, s.id).toBeLessThanOrEqual(30)
  })

  it('points at the text of a story whose words have no notes', () => {
    expect(ids(first({ notes: false, language: 'en' }))).toEqual(['first-plan', 'first-answer', 'first-rate', 'first-story', 'first-menu'])
  })

  it('leaves out what is turned off or not there', () => {
    expect(ids(first({ cards: false, story: undefined, notes: false }))).toEqual(['first-plan', 'first-menu'])
    expect(ids(first({ recall: false }))).toEqual(['first-plan', 'first-word', 'first-menu'])
    expect(ids(first({}, ['today', 'stories']))).toEqual(['first-plan', 'first-word', 'first-menu'])
  })

  it("answers a card of the User's own day, not one of every card", () => {
    for (const s of EVERY_STOP) if (s.path?.startsWith('/flashcards/review')) expect(s.path).toBe('/flashcards/review')
  })

  it('starts everywhere but in Settings, which starts the full one', () => {
    expect(stopsFor('/')).toBe(FIRST_TOUR_STOPS)
    expect(stopsFor('/settings')).toBe(TOUR_STOPS)
  })
})

describe('tour stops', () => {
  it('never shows a Normal user what only an Admin has', () => {
    const stops = tourStops(ALL_FEATURES, { ...EVERYTHING, canEdit: false })
    expect(ids(stops)).not.toContain('stories')
    expect(ids(stops)).not.toContain('docs')
    for (const s of stops) expect(s.body, s.id).not.toMatch(/Add card|Add to a deck|tap to add|adds cards|Make 20 cards|Write with AI|New doc/)
  })

  it('opens no word in a story without word notes', () => {
    const stops = ids(tourStops(ALL_FEATURES, { ...EVERYTHING, notes: false }))
    expect(stops).toContain('reader')
    expect(stops).not.toContain('word-note')
    expect(stops).not.toContain('word-card')
  })

  it('walks every part of the app, from a welcome to a send-off', () => {
    expect(ids(tourStops(ALL_FEATURES, EVERYTHING))).toEqual([
      'welcome', 'plan', 'today', 'decks', 'flashcards', 'practice-card', 'practice-rate', 'stories', 'story-card', 'reader', 'word-note', 'word-card',
      'timer', 'board', 'history', 'docs', 'ai', 'audio', 'features', 'done',
    ])
  })

  it('leaves out practice without cards, and reading without a story', () => {
    const stops = ids(tourStops(ALL_FEATURES, NOTHING))
    for (const id of ['practice-card', 'practice-rate', 'story-card', 'reader', 'word-note', 'word-card']) expect(stops).not.toContain(id)
    expect(stops).toContain('flashcards')
    expect(stops).toContain('stories')
  })

  it('leaves out the practice screen when practice asks you to type', () => {
    const stops = ids(tourStops(ALL_FEATURES, { ...EVERYTHING, recall: false }))
    expect(stops).not.toContain('practice-card')
    expect(stops).not.toContain('practice-rate')
  })

  it('shows the word card beside the story only where the reader has room for it', () => {
    const stops = ids(tourStops(ALL_FEATURES, { ...EVERYTHING, wide: false }))
    expect(stops).toContain('word-note')
    expect(stops).not.toContain('word-card')
  })

  it('opens and points at the story it picked', () => {
    const stops = tourStops(ALL_FEATURES, EVERYTHING)
    expect(stops.find((s) => s.id === 'story-card')?.target).toBe('a[href="/stories/story-1"]')
    expect(stops.find((s) => s.id === 'reader')?.path).toBe('/stories/story-1')
    for (const s of stops) expect(`${s.path ?? ''} ${s.target ?? ''}`).not.toContain(':story')
  })

  it('leaves out the stops of features that are turned off', () => {
    const stops = ids(tourStops(ALL_FEATURES.filter((f) => f !== 'stories' && f !== 'board'), EVERYTHING))
    for (const id of ['stories', 'story-card', 'reader', 'word-note', 'word-card', 'board']) expect(stops).not.toContain(id)
    expect(stops).toContain('practice-rate')
  })

  it('keeps the welcome, the Settings stops and the send-off with every feature off', () => {
    expect(ids(tourStops([], EVERYTHING))).toEqual(['welcome', 'ai', 'audio', 'features', 'done'])
  })

  it('names only features that exist', () => {
    const plugins = [...code.matchAll(/definePlugin\(\{\s*id: '([^']+)'/g)].map((m) => m[1])
    expect(plugins.sort()).toEqual([...ALL_FEATURES].sort())
    for (const s of EVERY_STOP) if (s.feature) expect(ALL_FEATURES).toContain(s.feature)
  })

  it('gives every stop a unique id, a title and a body', () => {
    expect(new Set(ids(EVERY_STOP)).size).toBe(EVERY_STOP.length)
    for (const s of tourStops(ALL_FEATURES, EVERYTHING)) {
      expect(s.title.trim()).not.toBe('')
      expect(s.body.trim()).not.toBe('')
    }
  })

  it('opens the page of every stop that points at something or acts on a page', () => {
    for (const s of EVERY_STOP) if (s.target || s.prepare) expect(s.path, s.id).toMatch(/^\//)
  })

  it('points only at things the pages have', () => {
    for (const s of EVERY_STOP) {
      if (!s.target) continue
      const tag = /^\[data-tour="([^"]+)"\]$/.exec(s.target)?.[1]
      const id = /^#([\w-]+)$/.exec(s.target)?.[1]
      const attribute = /^\[(data-[\w-]+)\]$/.exec(s.target)?.[1]
      const menu = s.target === TOUR_MENU
      const storyLink = s.target === 'a[href="/stories/:story"]'
      expect(tag ?? id ?? attribute ?? (menu || storyLink), `${s.id} has an unknown selector ${s.target}`).toBeTruthy()
      if (tag) expect(code, s.id).toContain(`data-tour="${tag}"`)
      // Settings cards take their id from a prop or from AI_CONNECTION_ID.
      if (id) expect(code.includes(`id="${id}"`) || code.includes(`'${id}'`), s.id).toBe(true)
      if (attribute) expect(code, s.id).toContain(attribute)
      if (menu) for (const name of ['aria-label="Main"', ": 'Menu'}"]) expect(code).toContain(name)
      if (storyLink) expect(code).toContain('to={`/stories/${story.id}`}')
    }
  })

  it('has the buttons and words its page actions press', () => {
    for (const name of ['practice-show', 'practice-rate']) expect(code).toContain(`data-tour="${name}"`)
    expect(code).toContain('data-noted=')
  })

  it('draws the forgetting curve where it explains spaced recall', () => {
    expect(stop('flashcards').body).toContain('<svg')
  })

  it('tells the stories stop about several decks and the theme ideas', () => {
    const body = stop('stories').body
    expect(body).toContain('one, several or all')
    expect(body).toContain(`${storyThemes('de').length} theme ideas`)
  })

  it('names the language you learn, and the one its meanings are in', () => {
    expect(stop('flashcards').body).toContain('a picture, English → German or German → English')
    expect(stop('flashcards', 'fr').body).toContain('a picture, English → French or French → English')
    expect(stop('flashcards', 'en').body).toContain('a picture, Arabic → English or English → Arabic')
    expect(stop('reader').body).toContain('Haus')
    expect(stop('reader').body).toContain('nouns take the colour of <span class="lz-tour-der">der</span>')
    expect(stop('reader', 'fr').body).toContain('maison')
    expect(stop('reader', 'fr').body).toContain('shows it in English')
    expect(stop('reader', 'en').body).toContain('shows it in Arabic')
  })

  it('says nothing of German to someone who learns another language', () => {
    for (const { code: language } of LEARNING_LANGUAGES.filter((l) => l.code !== 'de')) {
      for (const s of tourStops(ALL_FEATURES, { ...EVERYTHING, language })) expect(`${s.title} ${s.body}`, s.id).not.toMatch(/German|Haus|gehen|Wald|lz-tour-(der|die|das)/)
    }
  })

  it('builds the selector for a data-tour name', () => {
    expect(tourTarget('today-goals')).toBe('[data-tour="today-goals"]')
  })
})

describe('tourRoute', () => {
  const at = (path?: string): TourStop => ({ id: 'x', title: 'X', body: 'x', path })

  it('opens the page of a stop that is elsewhere', () => {
    expect(tourRoute(at('/stories'), '/')).toBe('/stories')
    expect(tourRoute(at('/'), '/settings')).toBe('/')
    expect(tourRoute(at('/flashcards/review?cards=all'), '/flashcards')).toBe('/flashcards/review?cards=all')
  })

  it('stays when the page is already open', () => {
    expect(tourRoute(at('/flashcards'), '/flashcards')).toBeUndefined()
    expect(tourRoute(at('/flashcards'), '/flashcards/')).toBeUndefined()
    expect(tourRoute(at('/'), '/')).toBeUndefined()
    // The practice screen keeps its round: the next stop on it does not reload it.
    expect(tourRoute(at('/flashcards/review?cards=all'), '/flashcards/review')).toBeUndefined()
  })

  it('stays for a stop without a page', () => {
    expect(tourRoute(at(), '/history')).toBeUndefined()
  })
})
