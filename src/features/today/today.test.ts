// @vitest-environment jsdom
/* Today and the timer for one learner: their own streak, topic and goal, and the end of the day's plan. */
import 'fake-indexeddb/auto'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, updateSettings } from '@/db/db'
import { saveCard } from '@/data/cards'
import { setLearningLanguage } from '@/data/learningLanguage'
import { TimerPage } from '@/features/timer/TimerPage'
import { renderPage, type Screen } from '@/test/screen'
import { addDays, dateKey, parseDateKey } from '@lernzeit/core/time'
import type { PracticeRun, Topic } from '@lernzeit/core/types'
import { TodayPage } from './TodayPage'

const today = dateKey()
const topic = (id: string, name: string, order: number): Topic => ({ id, name, color: 'blue', archived: false, order, createdAt: 1 })
const run = (day: string, language: 'en' | 'de' = 'en'): PracticeRun => {
  const start = parseDateKey(day).getTime() + 1
  return { id: `${day}-${language}`, language, kind: 'due', start, end: start, activeMs: 60_000, reviewed: 12, correct: 12, directions: [], decks: {}, day }
}
const story = { id: 'london', language: 'en' as const, title: 'London', text: 'A day.', tags: [], createdAt: 1, updatedAt: 1 }
const questions = [{ id: 'q', language: 'en' as const, set: 'Me', question: 'Who are you?', tags: [], createdAt: 1, updatedAt: 1 }]

let screen: Screen | undefined
const show = async (page = TodayPage) => (screen = await renderPage(createElement(page), { viewer: 'normal' }))
const text = () => screen!.container.textContent!

beforeEach(async () => {
  await db.open()
  await setLearningLanguage('en')
  await db.topics.bulkPut([topic('ai', 'AI', 0), topic('coding', 'coding', 1), topic('english', 'English', 2)])
  await db.decks.put({ id: 'd', name: 'Basics', language: 'en', topicId: 'english', newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 })
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('Today', () => {
  it('says how many questions the review holds, and how many of them are new words', async () => {
    await saveCard({ deckId: 'd', type: 'word', german: 'dog', english: 'كلب', tags: [] }, { kind: 'keep' })
    const page = await show()
    await page.findText('1 question · 1 new word · about 1 min')
  })

  it('counts the streak of the Learning language, before today is studied too', async () => {
    await db.practiceRuns.bulkPut([run(addDays(today, -1)), run(addDays(today, -2)), run(addDays(today, -3), 'de')])
    const page = await show()
    await page.findText('2 daysEnglish streak')
  })

  it("hides topics nobody here studies, and sets a first goal for the language's own", async () => {
    const page = await show()
    await page.findText('Set a goal')
    await page.click('Set a goal: 10 min a day')
    await page.findText('0 min of 10 min')
    expect(text()).not.toMatch(/AI|coding|No goal/)
    expect((await db.goals.toArray()).map((g) => [g.id, g.goalMinutes.sun])).toEqual([['english', 10]])
  })

  it('says what was studied so far, and offers nothing more while a step waits', async () => {
    await db.practiceRuns.put(run(today))
    await db.questions.bulkPut(questions)
    const page = await show()
    await page.findText('Done so far: 12 cards')
    expect(text()).not.toContain('Still have time?')
  })

  it('is done for today with the plan, and then offers one Train feature that is on', async () => {
    await db.practiceRuns.put(run(today))
    await db.stories.put(story as never)
    await db.storyReading.put({ id: 'london', readCount: 1, openedAt: Date.now(), updatedAt: 1 })
    await db.questions.bulkPut(questions)
    await db.responses.put({ id: 'r', questionId: 'q', text: 'Me', at: Date.now() })
    const page = await show()
    await page.findText('English is done for today')
    await page.findText('You did: 12 cards · 1 story · 1 question')
    // No voice speaks here, the story was read today and English has no genders: Speak is left. Voices get a second to load.
    await vi.waitFor(() => expect(text()).toContain('Still have time? Speak'), { timeout: 3000 })
    await updateSettings({ hiddenFeatures: ['speak'] })
    await vi.waitFor(() => expect(text()).not.toContain('Still have time?'))
  })
})

describe('Focus timer', () => {
  it("starts on the Learning language's topic, not on the first one", async () => {
    await show(TimerPage)
    await vi.waitFor(() => expect(screen!.container.querySelector('select')?.value).toBe('english'))
  })
})
