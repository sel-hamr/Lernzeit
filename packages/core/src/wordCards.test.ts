import { describe, expect, it } from 'vitest'
import { cardForms, cardFromNote, cardProblems, colourOf, meaningProblem, noteGenderProblem, noteKindLine, shownBaseForm, cardText, cardTitle, isPluralOnly, kindFields, kindLine, kindOf, normalizeWord, partOfSpeechFor, readWord, tensesOf } from './wordCards'
import type { Card } from './types'

const word = (fields: Partial<Card>): Pick<Card, 'type' | 'german' | 'english'> & Partial<Card> => ({ type: 'word', german: 'x', english: 'x', ...fields })

describe('what a card holds by Learning language and Kind', () => {
  it('follows the table of the spec', () => {
    expect(kindFields('de', 'noun')).toEqual(['gender', 'plural'])
    expect(kindFields('fr', 'noun')).toEqual(['nounGender', 'plural'])
    expect(kindFields('en', 'noun')).toEqual(['plural'])
    expect(kindFields('de', 'verb')).toEqual(['verbForms', 'conjugation'])
    expect(kindFields('fr', 'verb')).toEqual(['verbForms', 'conjugation'])
    expect(kindFields('en', 'verb')).toEqual(['verbForms'])
    expect(kindFields('fr', 'adjective')).toEqual(['feminine'])
    expect(kindFields('de', 'adjective')).toEqual([])
    expect(kindFields('en', 'adjective')).toEqual([])
    expect(kindFields('fr', 'other')).toEqual([])
    expect(kindFields('de', undefined)).toEqual([])
  })

  it('asks German three tenses, French four and English none', () => {
    expect(tensesOf('de')).toEqual(['present', 'past', 'perfect'])
    // Présent, passé composé, imparfait, futur simple.
    expect(tensesOf('fr')).toEqual(['present', 'perfect', 'past', 'future'])
    expect(tensesOf('en')).toEqual([])
  })
})

describe('the Kind of a card', () => {
  it('is its part of speech, an adverb or a pronoun being Other', () => {
    expect(kindOf(word({ partOfSpeech: 'noun' }))).toBe('noun')
    expect(kindOf(word({ partOfSpeech: 'Verb' }))).toBe('verb')
    expect(kindOf(word({ partOfSpeech: 'adjective' }))).toBe('adjective')
    expect(kindOf(word({ partOfSpeech: 'adverb' }))).toBe('other')
  })

  it('comes from what an existing card holds when it has no part of speech', () => {
    expect(kindOf(word({ gender: 'der' }))).toBe('noun')
    expect(kindOf(word({ nounGender: 'f' }))).toBe('noun')
    expect(kindOf(word({ plural: 'children' }))).toBe('noun')
    expect(kindOf(word({ verbForms: 'go – went – gone' }))).toBe('verb')
    expect(kindOf(word({ conjugation: { present: 'a, b, c, d, e, f' } }))).toBe('verb')
    expect(kindOf(word({ feminine: 'belle' }))).toBe('adjective')
    expect(kindOf(word({}))).toBeUndefined()
    expect(kindOf({ ...word({ gender: 'der' }), type: 'sentence' })).toBeUndefined()
  })

  it('is saved as the part of speech, and Other keeps an adverb', () => {
    expect(partOfSpeechFor('noun', 'adverb')).toBe('noun')
    expect(partOfSpeechFor('other', 'adverb')).toBe('adverb')
    expect(partOfSpeechFor('other', 'verb')).toBe('other')
    expect(partOfSpeechFor('other', undefined)).toBe('other')
    expect(partOfSpeechFor(undefined, 'adverb')).toBe('adverb')
  })
})

describe('the word as typed', () => {
  it('in German moves der/die/das to the gender and makes it a Noun', () => {
    expect(readWord('de', 'der Hund')).toEqual({ german: 'Hund', gender: 'der', kind: 'noun' })
    expect(readWord('de', 'gehen')).toEqual({ german: 'gehen' })
  })

  it('in French keeps the article, fills the gender from le and la, and makes it a Noun', () => {
    expect(readWord('fr', 'le chien')).toEqual({ german: 'le chien', nounGender: 'm', kind: 'noun' })
    expect(readWord('fr', 'La pomme')).toEqual({ german: 'La pomme', nounGender: 'f', kind: 'noun' })
    expect(readWord('fr', "l'école")).toEqual({ german: "l'école", kind: 'noun' })
    expect(readWord('fr', 'l’élève')).toEqual({ german: 'l’élève', kind: 'noun' })
    expect(readWord('fr', 'les vacances')).toEqual({ german: 'les vacances', kind: 'noun' })
    expect(readWord('fr', 'manger')).toEqual({ german: 'manger' })
  })

  it('in English drops the article from a Noun and to from a Verb, and nothing without a Kind', () => {
    expect(readWord('en', 'the dog', 'noun')).toEqual({ german: 'dog' })
    expect(readWord('en', 'an apple', 'noun')).toEqual({ german: 'apple' })
    expect(readWord('en', 'A cat', 'noun')).toEqual({ german: 'cat' })
    expect(readWord('en', 'to go', 'verb')).toEqual({ german: 'go' })
    expect(readWord('en', 'to go')).toEqual({ german: 'to go' })
    expect(readWord('en', 'the end', 'other')).toEqual({ german: 'the end' })
    // "die out" is not a German article.
    expect(readWord('en', 'die out', 'verb')).toEqual({ german: 'die out' })
  })

  it('does not take an article for a Noun when the card is another Kind', () => {
    expect(readWord('de', 'der Hund', 'verb')).toEqual({ german: 'der Hund' })
    expect(readWord('fr', 'le chien', 'other')).toEqual({ german: 'le chien' })
  })
})

describe('a card as saved', () => {
  it('in German splits the article only when no gender is picked', () => {
    expect(normalizeWord(word({ german: 'die Katze' }), 'de')).toMatchObject({ german: 'Katze', gender: 'die', partOfSpeech: 'noun' })
    expect(normalizeWord(word({ german: 'die Katze', gender: 'das' }), 'de')).toMatchObject({ german: 'die Katze', gender: 'das' })
  })

  it('in French fills an empty gender from le or la, and keeps one that was picked', () => {
    expect(normalizeWord(word({ german: 'la pomme' }), 'fr')).toMatchObject({ german: 'la pomme', nounGender: 'f', partOfSpeech: 'noun' })
    expect(normalizeWord(word({ german: "l'école", nounGender: 'f' }), 'fr')).toMatchObject({ nounGender: 'f' })
  })

  it('in English drops the article of a Noun and keeps a German-looking start', () => {
    expect(normalizeWord(word({ german: 'the dog', partOfSpeech: 'noun' }), 'en')).toMatchObject({ german: 'dog' })
    expect(normalizeWord(word({ german: 'die out' }), 'en')).toMatchObject({ german: 'die out', gender: undefined })
  })

  it('in English stores an Arabic semicolon between meanings as "; "', () => {
    expect(normalizeWord(word({ german: 'journey', english: 'رحلة؛ سفر' }), 'en')).toMatchObject({ english: 'رحلة; سفر' })
    expect(normalizeWord(word({ german: 'Reise', english: 'trip؛' }), 'de')).toMatchObject({ english: 'trip؛' })
  })

  it('leaves a sentence alone', () => {
    expect(normalizeWord({ ...word({ german: 'Der Hund spielt.' }), type: 'sentence' }, 'de')).toMatchObject({ german: 'Der Hund spielt.', gender: undefined })
  })
})

describe('whether a card fits its Learning language', () => {
  const problems = (language: 'de' | 'fr' | 'en', fields: Parameters<typeof cardProblems>[0]) => cardProblems(fields, language).map((p) => p.field)

  it('passes the cards of the spec', () => {
    expect(cardProblems(word({ german: 'Hund', gender: 'der', plural: 'die Hunde', english: 'dog' }), 'de')).toEqual([])
    expect(cardProblems(word({ german: 'le chien', nounGender: 'm', english: 'dog' }), 'fr')).toEqual([])
    expect(cardProblems(word({ german: "l'élève", english: 'pupil' }), 'fr')).toEqual([])
    expect(cardProblems(word({ german: 'beau', feminine: 'belle', english: 'beautiful' }), 'fr')).toEqual([])
    expect(cardProblems(word({ german: 'aller', conjugation: { future: 'irai, iras, ira, irons, irez, iront' }, english: 'to go' }), 'fr')).toEqual([])
    expect(cardProblems(word({ german: 'child', plural: 'children', english: 'طفل' }), 'en')).toEqual([])
  })

  it('refuses in German a gender that is not der/die/das, and the fields of French', () => {
    expect(problems('de', word({ gender: 'le' as never }))).toEqual(['gender'])
    expect(problems('de', word({ nounGender: 'm' }))).toEqual(['nounGender'])
    expect(problems('de', word({ feminine: 'x' }))).toEqual(['feminine'])
    expect(problems('de', word({ conjugation: { future: 'x' } }))).toEqual(['conjugation'])
  })

  it('refuses in French any gender, and a nounGender that is not m/f, has no article or contradicts it', () => {
    const [problem] = cardProblems(word({ german: 'le chien', gender: 'der' }), 'fr')
    expect(problem.message).toBe('French nouns use nounGender (m or f), not gender.')
    expect(problems('fr', word({ german: 'le chien', nounGender: 'n' as never }))).toEqual(['nounGender'])
    expect(cardProblems(word({ german: 'pomme', nounGender: 'f' }), 'fr')[0].message).toBe('Write the article in the word: la pomme, l’école.')
    expect(cardProblems(word({ german: 'le chien', nounGender: 'f' }), 'fr')[0].message).toBe('“le chien” is masculine: its nounGender is m.')
    expect(problems('fr', word({ german: 'les vacances', nounGender: 'f' }))).toEqual([])
  })

  it('refuses in English any gender, a feminine and a conjugation', () => {
    expect(problems('en', word({ gender: 'der', english: 'كلب' }))).toEqual(['gender'])
    expect(problems('en', word({ nounGender: 'm', english: 'كلب' }))).toEqual(['nounGender'])
    expect(problems('en', word({ feminine: 'x', english: 'كلب' }))).toEqual(['feminine'])
    expect(problems('en', word({ conjugation: { present: 'x' }, english: 'ذهب' }))).toEqual(['conjugation'])
  })

  it('wants Arabic letters in the meaning of English material, and none in German or French', () => {
    expect(meaningProblem('en', 'dog')).toBe('English material has its meaning in Arabic.')
    expect(meaningProblem('en', 'كلب')).toBeUndefined()
    expect(meaningProblem('fr', 'كلب')).toBe('French material has its meaning in English, with no Arabic letters.')
    expect(meaningProblem('de', 'dog')).toBeUndefined()
  })
})

describe('how a card shows its word', () => {
  it('puts the article before a German noun, coloured', () => {
    expect(cardTitle(word({ german: 'Hund', gender: 'der' }), 'de')).toEqual({ article: 'der ', word: 'Hund', colour: 'der' })
    expect(cardText(word({ german: 'Hund', gender: 'der' }), 'de')).toBe('der Hund')
  })

  it('shows the plural of a German noun without a gender, and only in German', () => {
    const leute = word({ german: 'Leute', plural: 'die Leute', partOfSpeech: 'noun' })
    expect(isPluralOnly(leute, 'de')).toBe(true)
    expect(cardText(leute, 'de')).toBe('die Leute')
    const child = word({ german: 'child', plural: 'children', partOfSpeech: 'noun' })
    expect(isPluralOnly(child, 'en')).toBe(false)
    expect(cardText(child, 'en')).toBe('child')
    expect(cardText(word({ german: 'cheval', plural: 'les chevaux', partOfSpeech: 'noun' }), 'fr')).toBe('cheval')
  })

  it('colours a French noun by its gender, and names it where the article hides it', () => {
    expect(cardTitle(word({ german: 'le chien', nounGender: 'm' }), 'fr')).toEqual({ article: 'le ', word: 'chien', colour: 'der' })
    expect(cardTitle(word({ german: "l'école", nounGender: 'f' }), 'fr')).toEqual({ article: "l'", word: 'école', colour: 'die', gender: 'f' })
    expect(cardTitle(word({ german: 'les vacances', nounGender: 'f' }), 'fr')).toEqual({ article: 'les ', word: 'vacances', colour: 'die', gender: 'f' })
    expect(cardTitle(word({ german: "l'élève" }), 'fr')).toEqual({ word: "l'élève" })
    expect(cardText(word({ german: 'le chien', nounGender: 'm' }), 'fr')).toBe('le chien')
  })

  it('gives English no colour', () => {
    expect(cardTitle(word({ german: 'dog', partOfSpeech: 'noun' }), 'en')).toEqual({ word: 'dog' })
  })

  it('shows a cloze without its marks', () => {
    expect(cardText({ type: 'cloze', german: 'Der Hund {{spielt}}.' }, 'de')).toBe('Der Hund spielt.')
  })
})

describe('the details of a card', () => {
  it('name its Kind with the gender of its language', () => {
    expect(kindLine(word({ gender: 'der', partOfSpeech: 'noun' }), 'de')).toBe('noun, masculine')
    expect(kindLine(word({ german: "l'école", nounGender: 'f', partOfSpeech: 'noun' }), 'fr')).toBe('noun, feminine')
    expect(kindLine(word({ partOfSpeech: 'noun' }), 'en')).toBe('noun')
  })

  it('list the forms, with the tenses of the language by their names', () => {
    const aller = word({ german: 'aller', verbForms: 'aller – va – est allé', conjugation: { present: 'vais, vas, va, allons, allez, vont', perfect: 'suis allé/suis allée, …', future: 'irai, …' } })
    expect(cardForms(aller, 'fr', { tenses: true })).toEqual([
      ['Verb forms', 'aller – va – est allé'],
      ['Présent', 'vais, vas, va, allons, allez, vont'],
      ['Passé composé', 'suis allé/suis allée, …'],
      ['Futur simple', 'irai, …'],
    ])
    expect(cardForms(aller, 'fr', { tenses: false })).toEqual([['Verb forms', 'aller – va – est allé']])
    expect(cardForms(word({ german: 'beau', feminine: 'belle' }), 'fr', { tenses: true })).toEqual([['Feminine', 'belle']])
    expect(cardForms(word({ german: 'Leute', plural: 'die Leute', partOfSpeech: 'noun' }), 'de', { tenses: true })).toEqual([])
    expect(cardForms(word({ german: 'child', plural: 'children', partOfSpeech: 'noun' }), 'en', { tenses: true })).toEqual([['Plural', 'children']])
  })
})

describe('word notes', () => {
  const note = (fields: Partial<Parameters<typeof noteKindLine>[0]> = {}) => ({ baseForm: 'x', partOfSpeech: 'noun', ...fields })

  it('refuse what their language does not have, saying how to fix it', () => {
    expect(noteGenderProblem({ baseForm: 'Apfel', gender: 'der' }, 'de')).toBeUndefined()
    expect(noteGenderProblem({ baseForm: 'Apfel', nounGender: 'm' }, 'de')).toBe('German nouns use gender (der, die or das), not nounGender. Leave the article out of baseForm: Apfel.')
    expect(noteGenderProblem({ baseForm: 'la pomme', gender: 'die' }, 'fr')).toBe('French nouns use nounGender (m or f), not gender. Write the article in baseForm: la pomme.')
    expect(noteGenderProblem({ baseForm: 'pomme', nounGender: 'f' }, 'fr')).toBe('Write the article in baseForm: la pomme, l’école.')
    expect(noteGenderProblem({ baseForm: "l'école", nounGender: 'f' }, 'fr')).toBeUndefined()
    expect(noteGenderProblem({ baseForm: 'apple', nounGender: 'f' }, 'en')).toBe('English nouns have no gender: leave it out, and write baseForm without an article, like dog.')
  })

  it('write the gender out, and show a French noun’s base form always', () => {
    expect(noteKindLine(note({ nounGender: 'f' }), 'fr')).toBe('noun, feminine')
    expect(noteKindLine(note({ gender: 'der' }), 'de')).toBe('noun, masculine')
    expect(shownBaseForm(note({ baseForm: 'la pomme', nounGender: 'f' }), 'pomme', 'fr')).toBe('la pomme')
    expect(shownBaseForm(note({ baseForm: 'go', partOfSpeech: 'verb' }), 'went', 'en')).toBe('go')
    expect(shownBaseForm(note({ baseForm: 'apple' }), 'Apple', 'en')).toBeUndefined()
    expect(shownBaseForm(note({ baseForm: 'Apfel', gender: 'der' }), 'Apfel', 'de')).toBeUndefined()
  })

  it('fill a card from a note: the word, the gender of a French noun, and the Kind', () => {
    expect(cardFromNote(note({ baseForm: 'la pomme', nounGender: 'f' }), 'la pomme')).toEqual({ german: 'la pomme', nounGender: 'f', partOfSpeech: 'noun' })
    expect(cardFromNote(note({ baseForm: 'aller', partOfSpeech: 'verb (passé composé)' }), 'aller')).toEqual({ german: 'aller', nounGender: undefined, partOfSpeech: 'verb' })
    expect(cardFromNote(note({ baseForm: 'souvent', partOfSpeech: 'adverb' }), 'souvent').partOfSpeech).toBe('adverb')
  })

  it('colour a French noun in a story by its card', () => {
    expect(colourOf({ nounGender: 'f' }, 'fr')).toBe('die')
    expect(colourOf({ gender: 'das' }, 'de')).toBe('das')
    expect(colourOf({ nounGender: 'f' }, 'en')).toBeUndefined()
  })
})
