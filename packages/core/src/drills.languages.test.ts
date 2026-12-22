/*
 * Drills on French and English cards (docs/languages.md, "Drills on your own cards"). German's are in
 * drills.test.ts and do not change.
 */
import { describe, expect, it } from 'vitest'
import { checkDrill, drillOptions, drillQuestions, drillTenseLabel, genderPrompt, personLabel, spokenAnswer, type DrillQuestion } from './drills'
import { buildTopicRound } from './grammar'
import type { Card, GrammarTopic } from './types'

let n = 0
const card = (fields: Partial<Card>): Card => ({ id: `c${++n}`, deckId: 'd', type: 'word', english: '', german: 'mot', tags: [], createdAt: n, updatedAt: n, ...fields })
const right = (question: DrillQuestion, typed: string, language: 'fr' | 'en') => checkDrill(question, typed, language).correct

const chien = card({ german: 'le chien', nounGender: 'm', partOfSpeech: 'noun' })
const ecole = card({ german: "l'école", nounGender: 'f', partOfSpeech: 'noun' })
const eleve = card({ german: "l'élève", partOfSpeech: 'noun' })
const cheval = card({ german: 'le cheval', nounGender: 'm', plural: 'les chevaux', partOfSpeech: 'noun' })
const beau = card({ german: 'beau', feminine: 'belle', partOfSpeech: 'adjective' })
const aller = card({
  german: 'aller',
  partOfSpeech: 'verb',
  conjugation: {
    present: 'vais, vas, va, allons, allez, vont',
    perfect: 'suis allé/suis allée, es allé/es allée, est allé/est allée, sommes allés/sommes allées, êtes allés/êtes allées, sont allés/sont allées',
    past: 'allais, allais, allait, allions, alliez, allaient',
    future: 'irai, iras, ira, irons, irez, iront',
  },
})
const child = card({ german: 'child', plural: 'children', partOfSpeech: 'noun', english: 'طفل' })
const go = card({ german: 'go', verbForms: 'go – went – gone', partOfSpeech: 'verb' })

describe('the gender drill', () => {
  it('asks a French noun le · masculine or la · feminine, shown without its article', () => {
    const [question] = drillQuestions(ecole, 'gender', undefined, 'fr')
    expect(question).toEqual({ kind: 'gender', cardId: ecole.id, answer: 'la · feminine', choices: ['le · masculine', 'la · feminine'] })
    expect(right(question, 'la · feminine', 'fr')).toBe(true)
    expect(right(question, 'le · masculine', 'fr')).toBe(false)
    expect(genderPrompt(ecole, 'fr')).toBe('école')
    expect(genderPrompt(chien, 'fr')).toBe('chien')
    expect(spokenAnswer(question, 'fr')).toBe('la')
  })

  it('does not ask a French noun without nounGender, nor any English one', () => {
    expect(drillQuestions(eleve, 'gender', undefined, 'fr')).toEqual([])
    expect(drillQuestions(child, 'gender', undefined, 'en')).toEqual([])
  })
})

describe('the plural drill', () => {
  it('asks a French irregular plural, les optional', () => {
    const [question] = drillQuestions(cheval, 'plural', undefined, 'fr')
    expect(right(question, 'les chevaux', 'fr')).toBe(true)
    expect(right(question, 'chevaux', 'fr')).toBe(true)
    expect(right(question, 'chevals', 'fr')).toBe(false)
    expect(drillQuestions(chien, 'plural', undefined, 'fr')).toEqual([])
  })

  it('asks an English irregular plural', () => {
    const [question] = drillQuestions(child, 'plural', undefined, 'en')
    expect(right(question, 'children', 'en')).toBe(true)
    expect(right(question, 'childs', 'en')).toBe(false)
  })
})

describe('the feminine drill', () => {
  it('asks a French adjective its feminine: beau → belle', () => {
    const [question] = drillQuestions(beau, 'feminine', undefined, 'fr')
    expect(question).toEqual({ kind: 'feminine', cardId: beau.id, answer: 'belle' })
    expect(right(question, 'belle', 'fr')).toBe(true)
    expect(right(question, 'bele', 'fr')).toBe(false)
  })
})

describe('the verb drill', () => {
  it('asks French verbs in four tenses, the pronoun optional', () => {
    const questions = drillQuestions(aller, 'verbs', undefined, 'fr')
    expect(new Set(questions.map((q) => q.kind === 'verbs' && q.tense))).toEqual(new Set(['present', 'perfect', 'past', 'future']))
    const futureJe = questions.find((q) => q.kind === 'verbs' && q.tense === 'future' && q.person === 'ich')!
    expect(personLabel(futureJe, 'fr')).toBe('je')
    expect(right(futureJe, 'irai', 'fr')).toBe(true)
    expect(right(futureJe, "j'irai", 'fr')).toBe(true)
    const presentNous = questions.find((q) => q.kind === 'verbs' && q.tense === 'present' && q.person === 'wir')!
    expect(right(presentNous, 'nous allons', 'fr')).toBe(true)
    expect(drillTenseLabel('fr', 'perfect')).toBe('Passé composé')
  })

  it('takes both suis allé and suis allée', () => {
    const perfectJe = drillQuestions(aller, 'verbs', 'perfect', 'fr').find((q) => q.kind === 'verbs' && q.person === 'ich')!
    expect(right(perfectJe, 'suis allé', 'fr')).toBe(true)
    expect(right(perfectJe, 'suis allée', 'fr')).toBe(true)
    expect(right(perfectJe, 'je suis allée', 'fr')).toBe(true)
  })

  it('asks an English verb its past and participle: go → went, gone', () => {
    const questions = drillQuestions(go, 'verbs', undefined, 'en')
    expect(questions).toEqual([
      { kind: 'verbs', cardId: go.id, infinitive: 'go', tense: 'past', answers: ['went'], impersonal: false },
      { kind: 'verbs', cardId: go.id, infinitive: 'go', tense: 'perfect', answers: ['gone'], impersonal: false },
    ])
    expect(right(questions[0], 'went', 'en')).toBe(true)
    expect(right(questions[1], 'went', 'en')).toBe(false)
    expect(personLabel(questions[0], 'en')).toBe('')
    expect(drillTenseLabel('en', 'past')).toBe('Past simple')
    expect(drillTenseLabel('en', 'perfect')).toBe('Past participle')
  })
})

describe('the topic editor', () => {
  const kinds = (language: 'de' | 'fr' | 'en') => drillOptions(language).map((o) => o.value)

  it('offers only the drills of the topic’s language', () => {
    expect(kinds('de')).toEqual(['', 'gender', 'plural', 'verbs', 'verbs:present', 'verbs:past', 'verbs:perfect'])
    expect(kinds('fr')).toEqual(['', 'gender', 'plural', 'feminine', 'verbs', 'verbs:present', 'verbs:perfect', 'verbs:past', 'verbs:future'])
    expect(kinds('en')).toEqual(['', 'plural', 'verbs', 'verbs:past', 'verbs:perfect'])
    expect(drillOptions('fr').find((o) => o.value === 'gender')?.label).toBe('le / la of my nouns')
  })
})

describe('a French topic round', () => {
  it('asks its drill on the French cards', () => {
    const topic: GrammarTopic = { id: 't', language: 'fr', title: 'Le genre', group: 'Nouns', rule: '', examples: [], exercises: [], drill: { kind: 'gender' }, createdAt: 1, updatedAt: 1 }
    const items = buildTopicRound({ topic, exerciseStats: new Map(), cards: [chien, eleve, ecole], drillStats: [] })
    expect(items.map((i) => i.question.kind === 'gender' && i.question.cardId).sort()).toEqual([chien.id, ecole.id].sort())
  })
})

describe('review fixes', () => {
  it('takes a verb form that starts with its pronoun, typed whole', () => {
    const laver = card({ german: 'se laver', partOfSpeech: 'verb', conjugation: { present: 'me lave, te laves, se lave, nous lavons, vous lavez, se lavent' } })
    const nous = drillQuestions(laver, 'verbs', undefined, 'fr').find((q) => q.kind === 'verbs' && q.person === 'wir')!
    expect(right(nous, 'nous lavons', 'fr')).toBe(true)
    expect(right(nous, 'nous nous lavons', 'fr')).toBe(true)
  })
})
