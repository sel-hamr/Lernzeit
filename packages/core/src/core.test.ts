import { describe, expect, it } from 'vitest'
import type { ActiveTimer, CardReview, Deck, ReviewLog, TopicWithGoal } from './types'
import { checkAnswer, diffChars } from './answer'
import { parseCloze, splitArticle, wordKind } from './german'
import { cardText } from './wordCards'
import { computeStreak, goalFor, indexMinutes, isGoalHit, topicStreak, uniformGoals, withGoalChange } from './goals'
import { heatLevel, topicWeek, weekSummary } from './history'
import { buildPickedQueue, buildPracticeQueue, buildQueue, comesBackSoon, deckReturn, pickNextReview, requeueAfterRating, returnLabel, studiesAhead, usageToday } from './queue'
import { pickedState, readPicked } from './picked'
import { splitAtMidnight } from './sessions'
import { applyGrade, GRADES, keepsSlipping, newFsrs, previewGrades, State, MAX_INTERVAL_DAYS, intervalLabel } from './srs'
import { addDays, dateKey, formatHM, formatTimer, startOfWeek, weekdayOf, DAY, MINUTE } from './time'
import { elapsedMs, isPhaseComplete, pause, remainingMs, resume, studiedMinutes } from './timer'

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime()

describe('time', () => {
  it('formats hours and minutes like the mockups', () => {
    expect(formatHM(70)).toBe('1:10')
    expect(formatHM(150)).toBe('2:30')
    expect(formatHM(5.9)).toBe('0:05')
    expect(formatTimer(24 * 60_000 + 13_000)).toBe('24:13')
    expect(formatTimer(3_723_000)).toBe('1:02:03')
  })

  it('uses Monday-based weeks', () => {
    expect(weekdayOf('2026-10-14')).toBe('wed')
    expect(startOfWeek('2026-10-14')).toBe('2026-10-12')
    expect(startOfWeek('2026-10-18')).toBe('2026-10-12')
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
  })
})

describe('splitAtMidnight', () => {
  it('keeps a same-day session whole', () => {
    const parts = splitAtMidnight(at(2026, 10, 14, 9), at(2026, 10, 14, 10, 10))
    expect(parts).toHaveLength(1)
    expect(parts[0]).toMatchObject({ date: '2026-10-14', minutes: 70 })
  })

  it('splits a session that crosses midnight between the two days', () => {
    const parts = splitAtMidnight(at(2026, 10, 14, 23, 30), at(2026, 10, 15, 0, 45))
    expect(parts.map((p) => [p.date, p.minutes])).toEqual([
      ['2026-10-14', 30],
      ['2026-10-15', 45],
    ])
  })

  it('shares paused (shorter) active time in proportion and never loses minutes', () => {
    const parts = splitAtMidnight(at(2026, 10, 14, 23, 0), at(2026, 10, 15, 1, 0), 60)
    expect(parts.map((p) => p.minutes)).toEqual([30, 30])
    const odd = splitAtMidnight(at(2026, 10, 14, 23, 20), at(2026, 10, 15, 0, 50), 61)
    expect(odd.reduce((s, p) => s + p.minutes, 0)).toBeCloseTo(61, 5)
  })
})

function topic(overrides: Partial<TopicWithGoal> = {}): TopicWithGoal {
  return {
    id: 't1',
    name: 'German',
    color: 'sage',
    goalMinutes: uniformGoals(150),
    goalHistory: [{ since: '2026-10-01', goals: uniformGoals(150) }],
    archived: false,
    order: 0,
    createdAt: at(2026, 10, 1),
    ...overrides,
  }
}

describe('goals and streaks', () => {
  it('judges past days by the goal that applied then', () => {
    const t = withGoalChange(topic(), uniformGoals(60), '2026-10-10')
    expect(goalFor(t, '2026-09-30')).toBe(0)
    expect(goalFor(t, '2026-10-05')).toBe(150)
    expect(goalFor(t, '2026-10-10')).toBe(60)
  })

  it('supports a different goal per weekday', () => {
    const goals = { ...uniformGoals(150), sat: 180 }
    const t = topic({ goalMinutes: goals, goalHistory: [{ since: '2026-10-01', goals }] })
    expect(goalFor(t, '2026-10-17')).toBe(180) // Saturday
    expect(goalFor(t, '2026-10-16')).toBe(150)
  })

  it('counts a goal as hit on whole minutes', () => {
    expect(isGoalHit(149.6, 150)).toBe(false)
    expect(isGoalHit(150, 150)).toBe(true)
    expect(isGoalHit(10, 0)).toBe(false)
  })

  it('does not break a streak on an unfinished today, and skips goal-free days', () => {
    const hit = new Set(['2026-10-10', '2026-10-11', '2026-10-13'])
    const streak = computeStreak({
      firstDay: '2026-10-08',
      today: '2026-10-14',
      counts: (d) => d !== '2026-10-12', // no goal that day
      hit: (d) => hit.has(d),
    })
    expect(streak).toEqual({ current: 3, longest: 3 })
  })

  it('computes topic streaks from sessions', () => {
    const t = topic()
    const sessions = ['2026-10-12', '2026-10-13'].map((date, i) => ({
      id: String(i), topicId: 't1', start: 0, end: 0, minutes: 150, date, source: 'timer' as const,
    }))
    expect(topicStreak(t, indexMinutes(sessions), '2026-10-14')).toEqual({ current: 2, longest: 2 })
  })

  it('summarises a week', () => {
    const t = topic()
    const sessions = [
      { id: 'a', topicId: 't1', start: 0, end: 0, minutes: 150, date: '2026-10-12', source: 'timer' as const },
      { id: 'b', topicId: 't1', start: 0, end: 0, minutes: 60, date: '2026-10-13', source: 'timer' as const },
    ]
    const days = Array.from({ length: 7 }, (_, i) => addDays('2026-10-12', i))
    const s = weekSummary([t], indexMinutes(sessions), days, '2026-10-14')
    expect(s.totalMinutes).toBe(210)
    expect(s.totalGoal).toBe(150 * 7)
    expect(s.allHitDays).toBe(1)
    expect(s.countedDays).toBe(3)
    expect(topicWeek(t, indexMinutes(sessions), days, '2026-10-14').hits).toBe(1)
  })

  it('maps study time to heatmap levels', () => {
    expect(heatLevel(0, 150, false)).toBe(0)
    expect(heatLevel(30, 150, false)).toBe(1)
    expect(heatLevel(80, 150, false)).toBe(2)
    expect(heatLevel(120, 150, false)).toBe(3)
    expect(heatLevel(150, 150, true)).toBe(4)
  })
})

describe('timer maths', () => {
  const base: ActiveTimer = {
    runId: 'r', topicId: 't1', mode: 'countdown', startedAt: at(2026, 10, 14, 14, 2), pausedTotalMs: 0,
    targetMinutes: 45, phase: 'focus', cycle: 1, firstStartedAt: at(2026, 10, 14, 14, 2), note: '',
  }

  it('derives everything from timestamps, so a refresh changes nothing', () => {
    const now = base.startedAt + 20 * MINUTE + 47_000
    expect(formatTimer(remainingMs(base, now)!)).toBe('24:13')
    expect(isPhaseComplete(base, now)).toBe(false)
    expect(isPhaseComplete(base, base.startedAt + 45 * MINUTE)).toBe(true)
  })

  it('excludes paused time', () => {
    const paused = pause(base, base.startedAt + 10 * MINUTE)
    expect(elapsedMs(paused, base.startedAt + 60 * MINUTE)).toBe(10 * MINUTE)
    const resumed = resume(paused, base.startedAt + 30 * MINUTE)
    expect(elapsedMs(resumed, base.startedAt + 35 * MINUTE)).toBe(15 * MINUTE)
    expect(isPhaseComplete(paused, base.startedAt + 120 * MINUTE)).toBe(false)
  })

  it('never counts more than the countdown length, and never counts breaks', () => {
    expect(studiedMinutes(base, base.startedAt + 90 * MINUTE)).toBe(45)
    expect(studiedMinutes({ ...base, mode: 'pomodoro', phase: 'break' }, base.startedAt + MINUTE)).toBe(0)
    expect(studiedMinutes({ ...base, mode: 'free', targetMinutes: undefined }, base.startedAt + 90 * MINUTE)).toBe(90)
  })
})

describe('typed answers', () => {
  it('accepts the exact answer and ignores end punctuation', () => {
    expect(checkAnswer('der Hund', 'der Hund').verdict).toBe('exact')
    expect(checkAnswer('Der Hund spielt im Garten', 'Der Hund spielt im Garten.').verdict).toBe('exact')
  })

  it('accepts ue for ü and a missing umlaut as close', () => {
    expect(checkAnswer('der Schluessel', 'der Schlüssel').verdict).toBe('close')
    expect(checkAnswer('der Schlussel', 'der Schlüssel').verdict).toBe('close')
    expect(checkAnswer('die Strasse', 'die Straße').verdict).toBe('close')
    expect(checkAnswer('der hund', 'der Hund').verdict).toBe('close')
  })

  it('can count a missing umlaut as wrong, but still take ue for ü', () => {
    expect(checkAnswer('Apfel', 'Äpfel', { exercise: true })).toMatchObject({ verdict: 'wrong', notes: ['Watch the umlauts'] })
    expect(checkAnswer('Aepfel', 'Äpfel', { exercise: true }).verdict).toBe('close')
    expect(checkAnswer('äpfel', 'Äpfel', { exercise: true }).verdict).toBe('close')
  })

  it('treats a missing article as close but a wrong article as wrong', () => {
    const missing = checkAnswer('Hund', 'der Hund')
    expect(missing.verdict).toBe('close')
    expect(missing.notes[0]).toContain('der')
    expect(checkAnswer('das Hund', 'der Hund').verdict).toBe('wrong')
  })

  it('does the same for French articles and accents', () => {
    const fr = { language: 'fr' } as const
    expect(checkAnswer('maison', 'la maison', fr)).toMatchObject({ verdict: 'close', notes: ['Remember the article: la'] })
    expect(checkAnswer('le maison', 'la maison', fr).verdict).toBe('wrong')
    expect(checkAnswer("l'ecole", "l'école", fr)).toMatchObject({ verdict: 'close', notes: ['Watch the accents'] })
    expect(checkAnswer('ecole', 'école', { ...fr, exercise: true }).verdict).toBe('wrong')
    expect(checkAnswer('كيف حالك', 'كيف حالك؟', { language: 'ar' }).verdict).toBe('exact')
  })

  it('rejects a different word', () => {
    expect(checkAnswer('Katze', 'der Hund').verdict).toBe('wrong')
    expect(checkAnswer('', 'der Hund').verdict).toBe('wrong')
  })

  it('marks wrong and missing letters', () => {
    expect(diffChars('Hnud', 'Hund').some((p) => p.kind !== 'ok')).toBe(true)
    expect(diffChars('Hun', 'Hund')).toEqual([
      { text: 'Hun', kind: 'ok' },
      { text: 'd', kind: 'missing' },
    ])
  })
})

describe('German helpers', () => {
  it('splits the article from a noun', () => {
    expect(splitArticle('der Hund')).toEqual({ gender: 'der', word: 'Hund' })
    expect(splitArticle('Die Sonne')).toEqual({ gender: 'die', word: 'Sonne' })
    expect(splitArticle('gehen')).toEqual({ word: 'gehen' })
    expect(splitArticle('der / die / das')).toEqual({ word: 'der / die / das' })
  })

  it('shows plural-only nouns with their article', () => {
    const leute = { type: 'word' as const, german: 'Leute', plural: 'die Leute', partOfSpeech: 'noun' }
    expect(cardText(leute, 'de')).toBe('die Leute')
    expect(cardText({ type: 'word', german: 'Hund', gender: 'der' }, 'de')).toBe('der Hund')
    expect(wordKind({ type: 'word', german: 'gehen', partOfSpeech: 'verb' })).toBe('verb')
  })

  it('parses cloze markers', () => {
    expect(parseCloze('Der Hund {{spielt}} im Garten.')).toMatchObject({
      answer: 'spielt',
      masked: 'Der Hund ___ im Garten.',
      full: 'Der Hund spielt im Garten.',
    })
    expect(parseCloze('Kein Marker')).toBeNull()
  })
})

describe('review queue', () => {
  const deck: Deck = {
    id: 'd', name: 'German A1', newPerDay: 2, reviewsPerDay: 1,
    directions: { imageToDe: true, enToDe: true, deToEn: false }, order: 0, createdAt: 0,
  }
  const now = at(2026, 10, 14, 12)
  const review = (cardId: string, direction: CardReview['direction'], state: number, due: number): CardReview => ({
    id: `${cardId}:${direction}`, cardId, deckId: 'd', direction, fsrs: { ...newFsrs(0), state, due }, due, state,
  })

  it('brings in one direction of each new word up to the deck limit, and caps reviews', () => {
    const reviews = [
      review('a', 'imageToDe', State.New, now), review('a', 'enToDe', State.New, now),
      review('b', 'enToDe', State.New, now), review('c', 'enToDe', State.New, now),
      review('x', 'enToDe', State.Review, now - 1000), review('y', 'enToDe', State.Review, now - 2000),
    ]
    const { counts, queue } = buildQueue({ reviews, decks: [deck], usage: new Map(), now })
    expect(counts.newCount).toBe(2) // one direction of a, and b
    expect(counts.reviewCount).toBe(1)
    expect(queue.some((r) => r.cardId === 'c')).toBe(false)
  })

  it('remembers new cards started earlier today', () => {
    const logs: ReviewLog[] = [
      { id: 'l', reviewId: 'a:imageToDe', cardId: 'a', deckId: 'd', direction: 'imageToDe', rating: 3, prevState: State.New, reviewedAt: now, durationMs: 0, day: dateKey(now) },
    ]
    const reviews = [review('a', 'imageToDe', State.Learning, now + DAY), review('a', 'enToDe', State.New, now), review('b', 'enToDe', State.New, now), review('c', 'enToDe', State.New, now)]
    const { queue } = buildQueue({ reviews, decks: [deck], usage: usageToday(logs, dateKey(now), reviews), now })
    // b takes the second place; the other direction of a waits for tomorrow.
    expect(queue.map((r) => r.cardId)).toEqual(['b'])
  })

  it('caps the new words of every deck together, those started today included', () => {
    const decks = [deck, { ...deck, id: 'o' }]
    const reviews = ['a', 'b', 'c', 'e'].flatMap((id, i) => [
      { ...review(id, 'imageToDe', State.New, now), deckId: i < 2 ? 'd' : 'o' },
      { ...review(id, 'enToDe', State.New, now), deckId: i < 2 ? 'd' : 'o' },
    ])
    const { counts, queue } = buildQueue({ reviews, decks, usage: new Map(), now, newLimit: 3 })
    expect(counts).toMatchObject({ newWords: 3, newCount: 3 })
    expect(queue.some((r) => r.cardId === 'e')).toBe(false)
    const usage = new Map([['d', { newCards: new Set(['a']), startedCards: new Set(['a']), reviewsDone: 0 }]])
    const later = buildQueue({ reviews, decks, usage, now, newLimit: 1 })
    expect(later.queue).toEqual([])
  })

  it('includes learning cards that are due soon', () => {
    const reviews = [review('l', 'enToDe', State.Learning, now + 5 * MINUTE), review('m', 'enToDe', State.Learning, now + 2 * 60 * MINUTE)]
    const { queue } = buildQueue({ reviews, decks: [deck], usage: new Map(), now })
    expect(queue.map((r) => r.cardId)).toEqual(['l'])
  })

  const inDeck = (deckId: string, cardId: string, direction: CardReview['direction'] = 'enToDe'): CardReview => ({ ...review(cardId, direction, State.New, now), deckId })
  const three = ['d', 'o', 'p'].map((id, order) => ({ ...deck, id, order, newPerDay: 15 }))

  it('takes new words from the decks in turn, each in the order its cards were added', () => {
    const created: Record<string, number> = { d1: 1, d2: 2, d3: 3, o1: 10, o2: 11, p1: 20 }
    const reviews = ['p1', 'd3', 'o2', 'd1', 'o1', 'd2'].map((id) => inDeck(id[0]!, id))
    const words = (newLimit: number, usage = new Map()) => buildQueue({ reviews, decks: three, usage, now, newLimit, createdAt: (id) => created[id] }).queue.map((r) => r.cardId)
    expect(words(4)).toEqual(['d1', 'o1', 'p1', 'd2'])
    expect(words(10)).toEqual(['d1', 'o1', 'p1', 'd2', 'o2', 'd3'])
    expect(buildPracticeQueue({ reviews, decks: three, now, createdAt: (id) => created[id] }).map((r) => r.cardId)).toEqual(['d1', 'o1', 'p1', 'd2', 'o2', 'd3'])
  })

  it('goes on with the next deck later in the day, and orders cards added together by id', () => {
    const reviews = ['d3', 'd2', 'o2', 'o1', 'p1'].map((id) => inDeck(id[0]!, id))
    // d1 was started this morning, so it is the other decks' turn.
    const usage = new Map([['d', { newCards: new Set(['d1']), startedCards: new Set(['d1']), reviewsDone: 0 }]])
    const { queue } = buildQueue({ reviews, decks: three, usage, now, newLimit: 4, createdAt: () => 5 })
    expect(queue.map((r) => r.cardId)).toEqual(['o1', 'p1', 'd2'])
  })

  it('brings one deck its new words, out of the same limit a day', () => {
    const reviews = [...Array.from({ length: 12 }, (_, i) => inDeck('d', `d${i}`)), ...Array.from({ length: 12 }, (_, i) => inDeck('p', `p${i}`))]
    const plan = { deckIds: ['p'], directions: [] }
    const { queue } = buildQueue({ reviews, decks: three, usage: new Map(), now, newLimit: 10, plan })
    expect(queue.map((r) => r.deckId)).toEqual(Array(10).fill('p'))
    // Seven started in another deck today leave three.
    const words = ['x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'x7']
    const usage = new Map([['d', { newCards: new Set(words), startedCards: new Set(words), reviewsDone: 0 }]])
    expect(buildQueue({ reviews, decks: three, usage, now, newLimit: 10, plan }).counts.newWords).toBe(3)
  })

  it('leaves out the reviews of a card that is gone', () => {
    const reviews = [review('gone', 'enToDe', State.Review, now - DAY), review('here', 'enToDe', State.Review, now), review('gone2', 'enToDe', State.New, now)]
    const createdAt = (id: string) => (id === 'here' ? 1 : undefined)
    const { queue, counts } = buildQueue({ reviews, decks: [deck], usage: new Map(), now, createdAt })
    expect(queue.map((r) => r.cardId)).toEqual(['here'])
    expect(counts).toMatchObject({ reviewCount: 1, newCount: 0, total: 1 })
    expect(buildPracticeQueue({ reviews, decks: [deck], now, createdAt }).map((r) => r.cardId)).toEqual(['here'])
  })

  it('counts a known card once toward the reviews of a day, however often it is rated', () => {
    const log = (id: string, cardId: string): ReviewLog => ({ id, reviewId: `${cardId}:enToDe`, cardId, deckId: 'd', direction: 'enToDe', rating: 3, prevState: State.Review, reviewedAt: now, durationMs: 0, day: dateKey(now) })
    const usage = usageToday([log('1', 'a'), log('2', 'a'), log('3', 'a'), log('4', 'b')], dateKey(now), [])
    expect(usage.get('d')!.reviewsDone).toBe(2)
  })
})

describe('review intervals', () => {
  it('reads as a rating button says it', () => {
    expect([1, 10, 180, 60 * 24, 60 * 24 * 12, 60 * 24 * 90].map((m) => intervalLabel(m * MINUTE, 0))).toEqual(['1 min', '10 min', '3 h', '1 day', '12 days', '3 months'])
    expect(intervalLabel(-5, 0)).toBe('1 min')
  })

  it('counts only the first rating of a known card on a day, but always Again', () => {
    const morning = at(2026, 10, 14, 9)
    const known = { ...newFsrs(morning - 5 * DAY), state: State.Review, stability: 5, difficulty: 5, reps: 3, last_review: morning - 5 * DAY, due: morning }
    const first = applyGrade(known, 3, morning)
    expect(first.stability).toBeGreaterThan(5)
    const noon = morning + 180 * MINUTE
    expect(applyGrade(first, 3, noon)).toEqual(first)
    expect(applyGrade(first, 4, noon, true)).toEqual(first)
    expect(previewGrades(first, noon)[4]).toEqual(first)
    const forgot = applyGrade(first, 1, noon)
    expect(forgot.state).toBe(State.Relearning)
    expect(previewGrades(first, noon)[1].due).toBe(forgot.due)
    expect(applyGrade(first, 3, morning + DAY)).not.toEqual(first)
  })

  it('never waits longer than the maximum, however strong a card looks', () => {
    const now = at(2026, 10, 14, 12)
    // FSRS varies each wait a little, so one card alone may stay below the maximum by chance.
    for (let i = 0; i < 50; i++) {
      const strong = { ...newFsrs(now - 2 * DAY), state: State.Review, stability: 4000 + i, difficulty: 1, reps: 60, last_review: now - 2 * DAY, due: now }
      const preview = previewGrades(strong, now)
      for (const next of GRADES.flatMap((g) => [applyGrade(strong, g, now), preview[g]])) {
        expect(next.due).toBeLessThanOrEqual(now + MAX_INTERVAL_DAYS * DAY)
        expect(next.scheduled_days).toBeLessThanOrEqual(MAX_INTERVAL_DAYS)
      }
    }
  })

  it('lets a better rating later the same day move the next review out, but not what FSRS knows', () => {
    const now = at(2026, 10, 14, 12)
    const known = { ...newFsrs(now - 10 * DAY), state: State.Review, stability: 30, difficulty: 5, reps: 6, last_review: now - 10 * DAY, due: now + 20 * DAY }
    const later = now + 5 * MINUTE
    for (const [first, wait] of [[2, 60 * MINUTE], [3, DAY]] as const) {
      const rated = applyGrade(known, first, now, true)
      expect(rated.due).toBe(now + wait)
      const easy = applyGrade(rated, 4, later, true)
      expect(easy).toEqual({ ...rated, due: later + 2 * DAY, scheduled_days: 2 })
      expect(previewGrades(rated, later, true)[4]).toEqual(easy)
      // A lower rating after it never brings it closer.
      expect(applyGrade(easy, 2, later + MINUTE, true)).toEqual(easy)
    }
  })

  it('never moves a card past its own FSRS interval when it is rated again', () => {
    const now = at(2026, 10, 14, 12)
    const weak = { ...newFsrs(now - DAY), state: State.Review, stability: 1, difficulty: 9, reps: 6, last_review: now - 60 * MINUTE, due: now + 60 * MINUTE }
    expect(applyGrade(weak, 4, now, true).due).toBe(now - 60 * MINUTE + DAY)
  })

  it('saves the wait its button promised, whenever the button is pressed', () => {
    const now = at(2026, 10, 14, 12)
    for (let i = 0; i < 20; i++) {
      const card = { ...newFsrs(now - 40 * DAY), state: State.Review, stability: 30 + i, difficulty: 5, reps: 6, last_review: now - 30 * DAY - i, due: now }
      const shown = previewGrades(card, now)
      for (const grade of [2, 3, 4] as const) expect(applyGrade(card, grade, now + 4321).scheduled_days).toBe(shown[grade].scheduled_days)
    }
  })

  it('still spreads cards of the same strength over different days', () => {
    const now = at(2026, 10, 14, 12)
    const days = Array.from({ length: 20 }, (_, i) => applyGrade({ ...newFsrs(0), state: State.Review, stability: 30, difficulty: 5, reps: 6, last_review: now - 30 * DAY - i, due: now }, 3, now).scheduled_days)
    expect(new Set(days).size).toBeGreaterThan(1)
  })

  it('takes a card last rated by a clock that runs ahead, or before now', () => {
    const now = at(2026, 10, 14, 12)
    const ahead = { ...newFsrs(now), state: State.Review, stability: 10, difficulty: 5, reps: 4, last_review: now + 2 * DAY, due: now }
    expect(previewGrades(ahead, now)[3].due).toBeGreaterThan(now)
    expect(applyGrade(ahead, 3, now).state).toBe(State.Review)
  })

  it('says a card keeps slipping once it was forgotten 8 times', () => {
    expect(keepsSlipping({ fsrs: { ...newFsrs(0), lapses: 7 } })).toBe(false)
    expect(keepsSlipping({ fsrs: { ...newFsrs(0), lapses: 8 } })).toBe(true)
  })
})

describe('practice queue', () => {
  const deck: Deck = {
    id: 'd', name: 'German A1', newPerDay: 0, reviewsPerDay: 0,
    directions: { imageToDe: true, enToDe: true, deToEn: false }, order: 0, createdAt: 0,
  }
  const other: Deck = { ...deck, id: 'o', name: 'Other' }
  const now = at(2026, 10, 14, 12)
  const review = (cardId: string, direction: CardReview['direction'], state: number, due: number, deckId = 'd'): CardReview => ({
    id: `${cardId}:${direction}`, cardId, deckId, direction, fsrs: { ...newFsrs(0), state, due }, due, state,
  })

  it('still has cards when the daily queue is empty', () => {
    const reviews = [review('a', 'enToDe', State.Review, now + 5 * DAY), review('b', 'enToDe', State.New, now)]
    expect(buildQueue({ reviews, decks: [deck], usage: new Map(), now }).queue).toEqual([])
    expect(buildPracticeQueue({ reviews, decks: [deck], now }).map((r) => r.cardId)).toEqual(['a', 'b'])
  })

  it('puts studied cards first, soonest due first, then new cards in the order they were added', () => {
    const reviews = [
      review('late', 'enToDe', State.Review, now + 9 * DAY),
      review('n2', 'enToDe', State.New, now),
      review('soon', 'enToDe', State.Review, now + DAY),
      review('n1', 'enToDe', State.New, now),
      review('over', 'enToDe', State.Review, now - DAY), // held back by the review limit
      review('relearn', 'enToDe', State.Relearning, now + 2 * 60 * MINUTE),
    ]
    const created: Record<string, number> = { n1: 1, n2: 2 }
    const ids = buildPracticeQueue({ reviews, decks: [deck], now, createdAt: (id) => created[id] ?? 0 }).map((r) => r.cardId)
    expect(ids).toEqual(['over', 'relearn', 'soon', 'late', 'n1', 'n2'])
  })

  it('keeps to the chosen decks, caps the round and spreads directions of one card', () => {
    const reviews = [
      review('a', 'imageToDe', State.Review, now + DAY), review('a', 'enToDe', State.Review, now + DAY + 1),
      review('b', 'enToDe', State.Review, now + 2 * DAY), review('x', 'enToDe', State.Review, now, 'o'),
    ]
    expect(buildPracticeQueue({ reviews, decks: [deck], now }).map((r) => r.id)).toEqual(['a:imageToDe', 'b:enToDe', 'a:enToDe'])
    expect(buildPracticeQueue({ reviews, decks: [deck, other], now, size: 2 }).map((r) => r.cardId)).toEqual(['x', 'a'])
    expect(buildPracticeQueue({ reviews, decks: [], now })).toEqual([])
  })
  it('puts words practised in the last hour at the back, so another round brings new words', () => {
    const practised = (cardId: string, ago: number): CardReview => {
      const r = review(cardId, 'enToDe', State.Review, now + DAY - ago)
      return { ...r, fsrs: { ...r.fsrs, last_review: now - ago } }
    }
    const reviews = [
      practised('just', MINUTE),
      practised('earlier', 30 * MINUTE),
      review('rested', 'enToDe', State.Review, now + 5 * DAY),
      practised('yesterday', DAY),
      review('n1', 'enToDe', State.New, now),
    ]
    const ids = buildPracticeQueue({ reviews, decks: [deck], now }).map((r) => r.cardId)
    expect(ids).toEqual(['yesterday', 'rested', 'n1', 'earlier', 'just'])
    // With only just-practised words left, the round still fills, oldest first.
    expect(buildPracticeQueue({ reviews: [practised('just', MINUTE), practised('earlier', 30 * MINUTE)], decks: [deck], now, size: 1 }).map((r) => r.cardId)).toEqual(['earlier'])
  })

  it('brings practised cards back soon instead of weeks out', () => {
    // A well-known card: FSRS alone would wait weeks after Good or Easy.
    const known = { ...newFsrs(0), state: State.Review, stability: 30, difficulty: 5, reps: 6, last_review: now - 10 * DAY, due: now + 20 * DAY }
    const normal = previewGrades(known, now)
    const practice = previewGrades(known, now, true)
    expect(normal[3].due - now).toBeGreaterThan(2 * DAY)
    expect(practice[1].due - now).toBeLessThanOrEqual(10 * MINUTE)
    expect(practice[2].due - now).toBeLessThanOrEqual(60 * MINUTE)
    expect(practice[3].due - now).toBe(DAY)
    expect(practice[4].due - now).toBe(2 * DAY)
    expect(applyGrade(known, 3, now, true).due).toBe(practice[3].due)
    // Never later than FSRS: a new card's Again stays at a minute.
    expect(previewGrades(newFsrs(now), now, true)[1].due).toBe(previewGrades(newFsrs(now), now)[1].due)
  })
})

describe('practising a deck', () => {
  it('brings a card back by its rating: Again soon, Hard later, Good later still, Easy not again', () => {
    const main = ['b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k']
    expect(requeueAfterRating(main, 'a', 1)).toEqual(['b', 'c', 'a', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'])
    expect(requeueAfterRating(main, 'a', 2)).toEqual(['b', 'c', 'd', 'e', 'f', 'g', 'h', 'a', 'i', 'j', 'k'])
    expect(requeueAfterRating(main, 'a', 3)).toEqual([...main, 'a'])
    expect(requeueAfterRating([...main, 'l', 'm', 'n', 'o', 'p', 'q'], 'a', 3).indexOf('a')).toBe(14)
    expect(requeueAfterRating(main, 'a', 4)).toBe(main)
  })

  it('puts a card last when fewer cards are left, and never twice', () => {
    expect(requeueAfterRating(['b'], 'a', 2)).toEqual(['b', 'a'])
    expect(requeueAfterRating([], 'a', 1)).toEqual(['a'])
    expect(requeueAfterRating(['b', 'a', 'c'], 'a', 1)).toEqual(['b', 'c', 'a'])
  })

  it('says under each rating when the card comes back, the way the web does', () => {
    const main = Array.from({ length: 20 }, (_, i) => `c${i}`)
    expect(returnLabel(deckReturn(main, 'a', 1))).toBe('in 3 cards')
    expect(returnLabel(deckReturn(main, 'a', 2))).toBe('in 8 cards')
    expect(returnLabel(deckReturn(main, 'a', 3))).toBe('in 15 cards')
    expect(returnLabel(deckReturn(main, 'a', 4))).toBe('done')
    // Fewer cards left than the gap: it comes last, and the label counts what is really left.
    expect(returnLabel(deckReturn(['b', 'c', 'd'], 'a', 2))).toBe('in 4 cards')
    expect(returnLabel(deckReturn([], 'a', 1))).toBe('next')
    expect(returnLabel('later')).toBe('later')
  })

  it('brings a rated card back after exactly the cards its label promised', () => {
    const cardOf = (id: string) => id
    for (const size of [0, 1, 2, 5, 7, 20]) {
      for (const grade of [1, 2, 3] as const) {
        const start = pickNextReview({ main: ['a', ...Array.from({ length: size }, (_, i) => `c${i}`)], learning: [] }, 0, cardOf)
        expect(start.current).toBe('a')
        const promised = deckReturn(start.main, 'a', grade)
        let session = pickNextReview({ ...start, main: requeueAfterRating(start.main, 'a', grade) }, 0, cardOf, 'a')
        let shown = 1
        while (session.current !== 'a') {
          session = pickNextReview(session, 0, cardOf, session.current)
          shown++
        }
        expect(promised).toEqual({ cards: shown })
      }
    }
  })

  it('says later for a card still being learned and due soon, done for the rest', () => {
    const now = 1_000_000
    expect(comesBackSoon({ state: State.Learning, due: now + 60_000 }, now)).toBe(true)
    expect(comesBackSoon({ state: State.Relearning, due: now + 10 * 60_000 }, now)).toBe(true)
    expect(comesBackSoon({ state: State.Learning, due: now + 2 * 3_600_000 }, now)).toBe(false)
    expect(comesBackSoon({ state: State.Review, due: now + 60_000 }, now)).toBe(false)
  })
})

describe('picked cards', () => {
  const now = at(2026, 10, 14, 12)
  const review = (cardId: string, direction: CardReview['direction'], state: number = State.Review, due = now + DAY): CardReview => ({
    id: `${cardId}:${direction}`, cardId, deckId: 'd', direction, fsrs: { ...newFsrs(0), state, due }, due, state,
  })
  const reviews = [
    review('a', 'deToEn'), review('a', 'enToDe'), review('a', 'imageToDe'),
    review('b', 'enToDe', State.New, now), review('c', 'cloze'), review('other', 'enToDe'),
  ]
  const all = () => ['imageToDe', 'enToDe', 'deToEn'] as CardReview['direction'][]

  it('keeps the picked order and asks each card once before its other directions', () => {
    const ids = buildPickedQueue({ reviews, cardIds: ['b', 'a', 'c'], directions: (id) => (id === 'c' ? ['cloze'] : all()) }).map((r) => r.id)
    expect(ids).toEqual(['b:enToDe', 'a:imageToDe', 'c:cloze', 'a:enToDe', 'a:deToEn'])
  })

  it('asks only the directions the deck practises, once per card, and skips deleted cards', () => {
    const ids = buildPickedQueue({ reviews, cardIds: ['a', 'gone', 'a'], directions: () => ['enToDe'] }).map((r) => r.id)
    expect(ids).toEqual(['a:enToDe'])
    expect(buildPickedQueue({ reviews, cardIds: [], directions: all })).toEqual([])
  })

  it('treats only known cards that are not due yet as studied ahead', () => {
    expect(studiesAhead(review('a', 'enToDe', State.Review, now + DAY), now)).toBe(true)
    expect(studiesAhead(review('a', 'enToDe', State.Review, now - MINUTE), now)).toBe(false)
    expect(studiesAhead(review('a', 'enToDe', State.New, now + DAY), now)).toBe(false)
    expect(studiesAhead(review('a', 'enToDe', State.Relearning, now + DAY), now)).toBe(false)
  })

  it('reads the picked ids back from the navigation state', () => {
    expect(readPicked(pickedState(new Set(['a', 'b'])))).toEqual(['a', 'b'])
    expect(readPicked(null)).toBeUndefined()
    expect(readPicked({ pickedCards: [] })).toBeUndefined()
    expect(readPicked({ pickedCards: ['a', 3] })).toBeUndefined()
    expect(readPicked({ other: true })).toBeUndefined()
  })
})

describe('next card in a session', () => {
  const now = at(2026, 10, 14, 12)
  const cardOf = (id: string) => id.split(':')[0]
  const session = (main: string[], learning: { id: string; due: number }[] = []) => ({ main, learning })

  it('takes due learning cards first, then the queue, then learning cards early', () => {
    expect(pickNextReview(session(['a:enToDe'], [{ id: 'b:enToDe', due: now }]), now, cardOf).current).toBe('b:enToDe')
    expect(pickNextReview(session(['a:enToDe'], [{ id: 'b:enToDe', due: now + MINUTE }]), now, cardOf).current).toBe('a:enToDe')
    const early = pickNextReview(session([], [{ id: 'c:enToDe', due: now + 5 * MINUTE }, { id: 'b:enToDe', due: now + MINUTE }]), now, cardOf)
    expect(early.current).toBe('b:enToDe')
    expect(early.learning).toEqual([{ id: 'c:enToDe', due: now + 5 * MINUTE }])
    expect(pickNextReview(session([]), now, cardOf).current).toBeNull()
  })

  it('never shows the same word twice in a row while another word is left', () => {
    // Again on the last queued card: another learning card comes before it.
    const again = pickNextReview(session([], [{ id: 'a:enToDe', due: now + MINUTE }, { id: 'b:enToDe', due: now + 3 * MINUTE }]), now, cardOf, 'a:enToDe')
    expect(again.current).toBe('b:enToDe')
    expect(again.learning).toEqual([{ id: 'a:enToDe', due: now + MINUTE }])
    // Another direction of the same word waits for the next word in the queue.
    const sibling = pickNextReview(session(['a:deToEn', 'b:enToDe', 'c:enToDe']), now, cardOf, 'a:enToDe')
    expect(sibling.current).toBe('b:enToDe')
    expect(sibling.main).toEqual(['a:deToEn', 'c:enToDe'])
    // A due learning card of the same word waits too.
    expect(pickNextReview(session(['b:enToDe'], [{ id: 'a:enToDe', due: now }]), now, cardOf, 'a:imageToDe').current).toBe('b:enToDe')
  })

  it('repeats a word only when it is the only one left', () => {
    expect(pickNextReview(session([], [{ id: 'a:enToDe', due: now + MINUTE }]), now, cardOf, 'a:enToDe').current).toBe('a:enToDe')
    expect(pickNextReview(session(['a:deToEn']), now, cardOf, 'a:enToDe').current).toBe('a:deToEn')
  })
})
