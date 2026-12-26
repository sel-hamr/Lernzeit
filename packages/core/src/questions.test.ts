import { describe, expect, it } from 'vitest'
import { compareWithAnswer, groupBySet, hintWords, lastAnswered, markDifferences, practiceOrder, questionRound, questionRoundSummary } from './questions'

const q = (id: string, set: string, createdAt: number) => ({ id, set, createdAt })

describe('question sets', () => {
  it('groups by set in the order sets were started, each oldest first', () => {
    const groups = groupBySet([q('c', 'Arbeit', 3), q('a', 'Familie', 1), q('d', 'Familie', 4), q('b', 'Arbeit', 2)])
    expect(groups.map((g) => [g.set, g.questions.map((x) => x.id)])).toEqual([
      ['Familie', ['a', 'd']],
      ['Arbeit', ['b', 'c']],
    ])
  })

  it('practises unanswered questions first, then the ones answered longest ago', () => {
    const questions = [q('a', 'Familie', 1), q('b', 'Arbeit', 2), q('c', 'Familie', 3), q('d', 'Arbeit', 4)]
    const answered = lastAnswered([
      { questionId: 'a', at: 50 },
      { questionId: 'b', at: 10 },
      { questionId: 'a', at: 5 },
    ])
    expect(answered.get('a')).toBe(50)
    expect(practiceOrder(questions, answered).map((x) => x.id)).toEqual(['c', 'd', 'b', 'a'])
    // Nothing answered yet: the list order, set by set.
    expect(practiceOrder(questions, new Map()).map((x) => x.id)).toEqual(['a', 'c', 'b', 'd'])
  })
})

describe('hintWords', () => {
  it('offers the useful words, then the words of your answer shuffled, each once and without punctuation', () => {
    const question = { id: 'question-0006', words: ['Lehrer', 'arbeiten als'], myAnswer: 'Ich bin Softwareentwickler, Lehrer.', suggested: 'Ich bin Arzt.' }
    const words = hintWords(question)
    expect(words.slice(0, 2)).toEqual(['Lehrer', 'arbeiten als'])
    expect([...words.slice(2)].sort()).toEqual(['Ich', 'Softwareentwickler', 'bin'])
    // The same question shuffles the same way every time.
    expect(hintWords(question)).toEqual(words)
  })

  it('falls back to the suggested answer, and offers nothing without any', () => {
    expect([...hintWords({ id: 'a', suggested: 'Ich heiße Anna.' })].sort()).toEqual(['Anna', 'Ich', 'heiße'])
    expect(hintWords({ id: 'a' })).toEqual([])
  })
})

describe('compareWithAnswer', () => {
  const mine = 'Ich bin Softwareentwickler.'

  it('accepts other spacing or punctuation, and names a slip in capitals', () => {
    expect(compareWithAnswer('Ich bin  Softwareentwickler', mine, 'de')).toEqual({ kind: 'same' })
    expect(compareWithAnswer('ich bin Softwareentwickler.', mine, 'de')).toMatchObject({ kind: 'close', notes: ['Check the capital letters'] })
  })

  it('shows small slips letter by letter', () => {
    const result = compareWithAnswer('Ich bin Software Entwickler.', mine, 'de')
    expect(result.kind).toBe('close')
    if (result.kind !== 'close') return
    expect(result.diff.some((p) => p.kind === 'extra')).toBe(true)
    expect(compareWithAnswer('Ich wohne in Munchen.', 'Ich wohne in München.', 'de')).toMatchObject({ kind: 'close', notes: ['Watch the umlauts'] })
  })

  it('treats another sentence as a different answer, not a mistake', () => {
    expect(compareWithAnswer('Ich arbeite als Lehrer an einer Schule.', mine, 'de')).toEqual({ kind: 'different' })
  })
})

describe('markDifferences', () => {
  const differing = (typed: string, answer: string, language: 'de' | 'fr' | 'en' = 'en') => {
    const marks = markDifferences(typed, answer, language)
    return [marks.typed, marks.answer].map((words) => words.filter((w) => w.differs).map((w) => w.text))
  }

  it('marks the words that differ on both sides, and keeps every word', () => {
    expect(differing('My name are Bob', 'My name is Sara.')).toEqual([['are', 'Bob'], ['is', 'Sara.']])
    expect(markDifferences('My name are Bob', 'My name is Sara.', 'en').typed.map((w) => w.text)).toEqual(['My', 'name', 'are', 'Bob'])
  })

  it('marks a word that is missing or too many', () => {
    expect(differing('I work in hospital', 'I work in a hospital.')).toEqual([[], ['a']])
    expect(differing('Ich bin ein Lehrer', 'Ich bin Lehrer.', 'de')).toEqual([['ein'], []])
  })

  it('takes punctuation, a contraction and the capital that starts a sentence as the same', () => {
    expect(differing('i am from Morocco', "I'm from Morocco.")).toEqual([[], []])
    expect(differing('Tu habites où', 'Tu habites où ?', 'fr')).toEqual([[], []])
    expect(differing('Yes, my name is Sara', 'My name is Sara.')).toEqual([['Yes,'], []])
  })

  it('marks a German noun without its capital, and a missing accent', () => {
    expect(differing('Ich bin lehrer', 'Ich bin Lehrer.', 'de')).toEqual([['lehrer'], ['Lehrer.']])
    expect(differing('Je suis medecin', 'Je suis médecin.', 'fr')).toEqual([['medecin'], ['médecin.']])
  })
})

describe('a round of questions', () => {
  const questions = Array.from({ length: 12 }, (_, i) => q(`q${i}`, 'Familie', i))
  const ids = (round: { id: string }[]) => round.map((x) => x.id)

  it('has the 5 questions Today asks for, and the next round goes on after them', () => {
    const first = questionRound(questions, new Map())
    expect(ids(first)).toEqual(['q0', 'q1', 'q2', 'q3', 'q4'])
    // The first two were answered; the skipped ones do not come straight back.
    const answered = new Map([['q0', 10], ['q1', 20]])
    expect(ids(questionRound(questions, answered, new Set(ids(first))))).toEqual(['q5', 'q6', 'q7', 'q8', 'q9'])
    expect(questionRound(questions, answered, new Set(ids(questions)))).toEqual([])
  })

  it('counts only written answers, and keeps the ones that were not right to try again', () => {
    const summary = questionRoundSummary([
      { id: 'a', outcome: 'right' },
      { id: 'b', outcome: 'wrong' },
      { id: 'c', outcome: 'skipped' },
      { id: 'd', outcome: 'shown' },
      { id: 'e', outcome: 'almost' },
    ])
    expect(summary).toMatchObject({ answered: 3, mostAnswered: true, title: '3 of 5 questions answered', detail: '1 right · 1 almost right · 1 not right yet · 1 answer shown · 1 skipped' })
    expect(ids(summary.again)).toEqual(['b', 'c', 'd', 'e'])
  })

  it('does not praise a round that was skipped', () => {
    expect(questionRoundSummary([{ id: 'a', outcome: 'skipped' }, { id: 'b', outcome: 'skipped' }])).toMatchObject({ answered: 0, mostAnswered: false, title: 'No answers this time', detail: '2 skipped' })
    expect(questionRoundSummary([{ id: 'a', outcome: 'right' }])).toMatchObject({ title: '1 question answered', again: [] })
    expect(questionRoundSummary([{ id: 'a', outcome: 'right' }, ...['b', 'c'].map((id) => ({ id, outcome: 'skipped' as const }))]).mostAnswered).toBe(false)
  })
})
