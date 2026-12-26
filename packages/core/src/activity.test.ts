import { describe, expect, it } from 'vitest'
import { extraPractice, hideActivity, languageTopicId, noteInput, showActivity, startActivity, studiedToday, studyDays, studyStreak, tickActivity, type StudyRecords } from './activity'
import { contrastsOf } from './soundPairs'
import { parseDateKey } from './time'

const SECOND = 1000

describe('activity', () => {
  it('counts time while there was input in the last two minutes', () => {
    let a = startActivity(0)
    a = tickActivity(a, 60 * SECOND)
    expect(a.activeMs).toBe(60 * SECOND)
    // Nothing touched for a while: only the first two minutes count.
    a = tickActivity(a, 200 * SECOND)
    expect(a.activeMs).toBe(120 * SECOND)
    a = noteInput(a, 300 * SECOND)
    expect(a.activeMs).toBe(120 * SECOND)
    a = tickActivity(a, 330 * SECOND)
    expect(a.activeMs).toBe(150 * SECOND)
  })

  it('stops counting while the page is hidden', () => {
    let a = hideActivity(startActivity(0), 10 * SECOND)
    a = tickActivity(a, 500 * SECOND)
    expect(a.activeMs).toBe(10 * SECOND)
    a = tickActivity(showActivity(a, 1000 * SECOND), 1030 * SECOND)
    expect(a.activeMs).toBe(40 * SECOND)
  })
})

const at = (day: string, hour = 12) => parseDateKey(day).getTime() + hour * 3_600_000
const records = (fields: Partial<StudyRecords> = {}): StudyRecords => ({
  practiceRuns: [], cards: [], stories: [], questions: [], grammarTopics: [], exerciseStats: [], decks: [], topics: [],
  sentences: [], sentenceStudies: [], sessions: [], responses: [], drillStats: [], trainedAt: [], ...fields,
})
const daysOf = (fields: Partial<StudyRecords>, code: 'de' | 'fr' | 'en' = 'fr') => [...studyDays(records(fields), code)].sort()

describe('studyDays', () => {
  it('counts a day for every way to study', () => {
    expect(daysOf({
      practiceRuns: [{ day: '2026-12-01', reviewed: 3 }],
      stories: [{ id: 's', readCount: 1, openedAt: at('2026-12-02') }],
      exerciseStats: [{ lastAt: at('2026-12-03') }],
      questions: [{ id: 'q' }],
      responses: [{ questionId: 'q', at: at('2026-12-04') }],
      cards: [{ id: 'c' }],
      drillStats: [{ cardId: 'c', drill: 'plural', lastAt: at('2026-12-05') }],
      sentences: [{ id: 'x', language: 'fr' }],
      sentenceStudies: [{ id: 'x', seenAt: at('2026-12-06') }],
      trainedAt: [at('2026-12-07')],
    })).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'])
  })

  it('does not count a story that was only opened, or a round without an answer', () => {
    expect(daysOf({ stories: [{ id: 's', readCount: 0, openedAt: at('2026-12-02') }], practiceRuns: [{ day: '2026-12-01', reviewed: 0 }] })).toEqual([])
  })

  it("leaves out another language's answers, nouns and Sentences", () => {
    expect(daysOf({
      responses: [{ questionId: 'german', at: at('2026-12-04') }],
      drillStats: [{ cardId: 'german', drill: 'gender', lastAt: at('2026-12-05') }],
      sentences: [{ id: 'x' }],
      sentenceStudies: [{ id: 'x', seenAt: at('2026-12-06') }],
    })).toEqual([])
  })

  it('counts timer time of the topic its decks or its name belong to', () => {
    const timer = (topicId: string, date: string) => ({ topicId, date, source: 'timer' as const, runId: 'r' })
    const fields = {
      topics: [{ id: 'ai', name: 'AI' }, { id: 'a', name: 'Paris' }, { id: 'b', name: 'french' }, { id: 'c', name: 'German' }],
      decks: [{ topicId: 'a', language: 'fr' as const }, { topicId: 'c' }],
      sessions: [timer('ai', '2026-12-01'), timer('a', '2026-12-02'), timer('b', '2026-12-03'), timer('c', '2026-12-04')],
    }
    expect(daysOf(fields)).toEqual(['2026-12-02', '2026-12-03'])
    expect(daysOf(fields, 'de')).toEqual(['2026-12-04'])
  })

  it('reads the language of page time from what it was spent on, not from its topic', () => {
    const page = (source: 'reading' | 'grammar' | 'questions', runId: string, date: string) => ({ topicId: 'german', date, source, runId })
    expect(daysOf({
      decks: [{ topicId: 'german' }],
      stories: [{ id: 'parc', readCount: 0 }],
      grammarTopics: [{ id: 'articles' }],
      questions: [{ id: 'metier' }],
      sessions: [
        page('reading', 'reading:parc:1', '2026-12-01'), page('grammar', 'grammar:articles:1', '2026-12-02'), page('questions', 'speaking:metier:1', '2026-12-03'),
        page('grammar', `sounds:${contrastsOf('fr')[0].id}:1`, '2026-12-04'),
        page('reading', 'reading:park:1', '2026-12-05'), page('grammar', 'grammar:review:1', '2026-12-06'), page('questions', 'questions:all:1', '2026-12-07'),
      ],
    })).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'])
  })

  it('counts time on Sentences and Genders only while they hold one language', () => {
    const sessions = [{ topicId: 't', date: '2026-12-01', source: 'sentences' as const, runId: 'sentences:all:1' }, { topicId: 't', date: '2026-12-02', source: 'grammar' as const, runId: 'grammar:genders:1' }]
    const last = at('2026-12-09')
    const french = { sessions, cards: [{ id: 'c' }], sentences: [{ id: 'x', language: 'fr' as const }], drillStats: [{ cardId: 'c', drill: 'gender' as const, lastAt: last }] }
    expect(daysOf(french)).toEqual(['2026-12-01', '2026-12-02', '2026-12-09'])
    expect(daysOf({ ...french, sentences: [...french.sentences, { id: 'y' } as never], drillStats: [...french.drillStats, { cardId: 'german', drill: 'gender', lastAt: last }] })).toEqual(['2026-12-09'])
  })
})

describe('studyStreak', () => {
  it('counts the days in a row up to today', () => {
    expect(studyStreak(new Set(['2026-12-24', '2026-12-25', '2026-12-26']), '2026-12-26')).toBe(3)
  })
  it('is not broken by a today without study yet', () => {
    expect(studyStreak(new Set(['2026-12-24', '2026-12-25']), '2026-12-26')).toBe(2)
  })
  it('is broken by a day without study', () => {
    expect(studyStreak(new Set(['2026-12-23', '2026-12-24', '2026-12-26']), '2026-12-26')).toBe(1)
    expect(studyStreak(new Set(['2026-12-24']), '2026-12-26')).toBe(0)
  })
  it('counts across a year and is 0 before the first day', () => {
    expect(studyStreak(new Set(['2026-12-31', '2027-01-01']), '2027-01-01')).toBe(2)
    expect(studyStreak(new Set(), '2026-12-26')).toBe(0)
  })
})

describe('studiedToday', () => {
  it('adds up what was studied since midnight', () => {
    const today = at('2026-12-26', 0)
    expect(studiedToday(records({
      practiceRuns: [{ day: '2026-12-26', reviewed: 3 }, { day: '2026-12-26', reviewed: 4 }, { day: '2026-12-25', reviewed: 9 }],
      stories: [{ id: 'a', readCount: 1, openedAt: today + 1 }, { id: 'b', readCount: 0, openedAt: today + 1 }, { id: 'c', readCount: 1, openedAt: today - 1 }],
      exerciseStats: [{ lastAt: today }, { lastAt: today - 1 }],
      questions: [{ id: 'q' }],
      responses: [{ questionId: 'q', at: today }, { questionId: 'q', at: today + 5 }, { questionId: 'german', at: today }],
    }), today)).toEqual({ cards: 7, stories: 1, exercises: 1, questions: 1 })
  })
})

describe('languageTopicId', () => {
  const topics = [{ id: 'ai', name: 'AI' }, { id: 'en', name: 'English' }, { id: 'x', name: 'Languages' }]
  it("takes the topic of the language's decks, or the one with its name", () => {
    expect(languageTopicId([{ topicId: 'x', language: 'fr' }], topics, 'fr')).toBe('x')
    expect(languageTopicId([], topics, 'en')).toBe('en')
  })
  it('names none when the language has none, or its topic is not in the list', () => {
    expect(languageTopicId([{ topicId: 'archived', language: 'fr' }], topics, 'fr')).toBeUndefined()
  })
})

describe('extraPractice', () => {
  const all = { genders: true, recall: true, sounds: true, speak: true }
  const today = at('2026-12-26', 0)
  it('offers what was never trained first, then what was trained longest ago', () => {
    expect(extraPractice(all, {}, today)).toBe('genders')
    expect(extraPractice(all, { genders: 5, recall: 3 }, today)).toBe('sounds')
    expect(extraPractice(all, { genders: 5, recall: 3, sounds: 4, speak: 9 }, today)).toBe('recall')
  })
  it('skips what is not ready and what was trained today', () => {
    expect(extraPractice({ ...all, genders: false }, { recall: today + 1 }, today)).toBe('sounds')
    expect(extraPractice({ genders: false, recall: false, sounds: true, speak: false }, { sounds: today }, today)).toBeUndefined()
  })
})
