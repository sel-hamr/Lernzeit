import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LernzeitDB } from '@/db/db'
import type { Sentence } from '@lernzeit/core/types'
import { MINUTE } from '@lernzeit/core/time'
import { deleteSentence, markSentenceSeen } from './sentences'
import { recordSentenceTime } from './timer'

let database: LernzeitDB
let counter = 0

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min)

const sentence = (id: string): Sentence => ({
  id,
  german: 'Kannst du mir bitte das Salz geben?',
  translation: 'Can you pass me the salt, please?',
  grammar: [{ rule: 'The verb comes first in a yes/no question.', why: 'You ask whether someone can.' }],
  words: [],
  createdAt: 1,
  updatedAt: 1,
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(at(2026, 10, 14, 9))
  database = new LernzeitDB(`sentences-test-${counter++}`)
})

afterEach(async () => {
  vi.useRealTimers()
  await database.delete()
})

describe('markSentenceSeen', () => {
  it('counts a Sentence on screen once per local day', async () => {
    await database.sentences.put(sentence('s1'))
    await markSentenceSeen('s1', database)
    await markSentenceSeen('s1', database)
    expect(await database.sentenceStudy.get('s1')).toMatchObject({ seenCount: 1, seenAt: at(2026, 10, 14, 9).getTime() })

    vi.setSystemTime(at(2026, 10, 15, 8))
    await markSentenceSeen('s1', database)
    expect(await database.sentenceStudy.get('s1')).toMatchObject({ seenCount: 2, seenAt: at(2026, 10, 15, 8).getTime() })
  })

  it('writes nothing for a Sentence that is gone', async () => {
    await markSentenceSeen('gone', database)
    expect(await database.sentenceStudy.count()).toBe(0)
  })
})

describe('deleteSentence', () => {
  it('deletes the Sentence with its study record and leaves the others', async () => {
    await database.sentences.bulkPut([sentence('s1'), sentence('s2')])
    await markSentenceSeen('s1', database)
    await markSentenceSeen('s2', database)
    await deleteSentence('s1', database)
    expect(await database.sentences.toCollection().primaryKeys()).toEqual(['s2'])
    expect(await database.sentenceStudy.toCollection().primaryKeys()).toEqual(['s2'])
  })
})

describe('recordSentenceTime', () => {
  it('saves active time as a Sentences study session', async () => {
    const end = at(2026, 10, 14, 9, 5).getTime()
    await recordSentenceTime({ runId: 'sentences:run', topicId: 't1', start: end - 3 * MINUTE, end, minutes: 3 }, database)
    const sessions = await database.sessions.toArray()
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ minutes: 3, source: 'sentences', note: 'Sentences', topicId: 't1', date: '2026-10-14' })
  })
})
