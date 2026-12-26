// @vitest-environment jsdom
/*
 * A round of Questions: the 5 Today asks for, what differs from the example, the User's own
 * judgement of their answer, and an honest end with the way on.
 */
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/db'
import { setLearningLanguage } from '@/data/learningLanguage'
import { renderPage, type Screen } from '@/test/screen'
import type { Question } from '@lernzeit/core/types'
import PracticePage from './PracticePage'

let screen: Screen

const question = (i: number): Question => ({
  id: `q${i}`,
  language: 'en',
  set: 'Introducing yourself',
  question: `What's your name? (${i})`,
  suggested: 'My name is Sara.',
  tags: [],
  createdAt: i,
  updatedAt: i,
})

const text = () => screen.container.textContent ?? ''
const press = (key: string) => act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })))
const write = async (answer: string) => {
  await screen.fill('textarea', answer)
  await screen.click('Answer')
}

beforeEach(async () => {
  await db.open()
  await setLearningLanguage('en')
  await db.questions.bulkPut([1, 2, 3, 4, 5, 6, 7].map(question))
  screen = await renderPage(createElement(PracticePage), { viewer: 'normal', path: '/questions/practice' })
  await screen.findText('1 of 5')
})

afterEach(async () => {
  screen.unmount()
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('a round of Questions', () => {
  it('marks what differs from the example, asks how it went and goes on', async () => {
    await write('My name are Bob')
    await screen.findText('Was your answer right?')
    expect([...screen.container.querySelectorAll('mark')].map((m) => m.firstChild!.textContent)).toEqual(['are', 'Bob', 'is', 'Sara.'])
    expect(text()).toContain('You wrote')
    expect(text()).toContain('Your saved answer')
    // Enter again does not judge the answer.
    await press('Enter')
    expect(text()).toContain('1 of 5')
    await press('3')
    await screen.findText('2 of 5')
  })

  it('does not ask about an answer that is the same as the example', async () => {
    await write('My name is Sara')
    await screen.findText('Same as the example')
    expect(text()).not.toContain('Was your answer right?')
    await screen.click('Next')
    await screen.findText('2 of 5')
  })

  it('ends after 5, says what was answered, and offers those again or the ones left', async () => {
    await write('My name are Bob')
    await screen.findText('Was your answer right?')
    await screen.click('Not yet')
    for (let i = 0; i < 4; i++) await screen.click('Skip')
    await screen.findText('1 of 5 questions answered')
    expect(text()).toContain('1 not right yet · 4 skipped')
    expect(await db.responses.count()).toBe(1)
    expect(screen.controls()).toEqual(expect.arrayContaining(['Try these 5 again', '2 more', 'Back to Today']))

    await screen.click('2 more')
    await screen.findText("What's your name? (6)")
    expect(text()).toContain('1 of 2')
  })

  it('does not call a skipped round complete', async () => {
    for (let i = 0; i < 5; i++) await screen.click('Skip')
    await screen.findText('No answers this time')
    expect(text()).not.toContain('complete')
    await screen.click('Try these 5 again')
    await vi.waitFor(() => expect(text()).toContain('1 of 5'))
  })
})
