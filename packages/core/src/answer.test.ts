/*
 * Typed answers in each Learning language (docs/languages.md, "Checking answers"): right, a Slip
 * (counts as right, with a note) or wrong. Each row of the spec's table is checked for flashcards
 * and for grammar exercises. German does not change; its rules are in core.test.ts.
 */
import { describe, expect, it } from 'vitest'
import { checkAnswer, checkMeaning, type AnswerLanguage } from './answer'
import { checkQuestion, type ExerciseQuestion } from './grammar'
import type { LanguageCode } from './languages'

/** Right, Slip or wrong, as the spec names them. */
const NAMES = { exact: 'right', close: 'Slip', wrong: 'wrong' } as const

/** A flashcard answer in the card's Learning language. */
const card = (typed: string, expected: string, language: AnswerLanguage) => NAMES[checkAnswer(typed, expected, { language }).verdict]

/** A typed grammar exercise in a topic of that language. */
const exercise = (typed: string, expected: string, language: LanguageCode) => {
  const question: ExerciseQuestion = { kind: 'exercise', topicId: 't', exerciseId: 'e', form: { type: 'write', prompt: '', answers: [expected] }, english: '', why: '' }
  const result = checkQuestion(question, typed, language)
  return result.check ? NAMES[result.check.verdict] : result.correct ? 'right' : 'wrong'
}

describe('the checking table', () => {
  it('a missing French accent: Slip on a card, wrong in grammar', () => {
    expect(card('ecole', 'école', 'fr')).toBe('Slip')
    expect(card('ou', 'où', 'fr')).toBe('Slip')
    expect(exercise('ecole', 'école', 'fr')).toBe('wrong')
    expect(exercise('ou', 'où', 'fr')).toBe('wrong')
  })

  it('oe for œ: Slip on both', () => {
    expect(card('soeur', 'sœur', 'fr')).toBe('Slip')
    expect(checkAnswer('soeur', 'sœur', { language: 'fr' }).notes).toEqual(['Write œ: sœur'])
    expect(exercise('ma soeur', 'ma sœur', 'fr')).toBe('Slip')
  })

  it('dont for don’t: Slip on a card, wrong in grammar', () => {
    expect(card('dont', "don't", 'en')).toBe('Slip')
    expect(checkAnswer('dont', "don't", { language: 'en' }).notes).toEqual(['Watch the apostrophe'])
    expect(exercise('I dont know', "I don't know", 'en')).toBe('wrong')
  })

  it('do not for don’t, it is for it’s, and the other way round: right on both', () => {
    expect(card('do not', "don't", 'en')).toBe('right')
    expect(card("don't", 'do not', 'en')).toBe('right')
    expect(card('it is late', "it's late", 'en')).toBe('right')
    expect(card("It's late", 'It is late', 'en')).toBe('right')
    expect(exercise('I do not know', "I don't know", 'en')).toBe('right')
    expect(exercise("She isn't here", 'She is not here', 'en')).toBe('right')
    // The curly apostrophe is the straight one.
    expect(card('don’t', "don't", 'en')).toBe('right')
  })

  it('British and American spelling: right on both', () => {
    expect(card('color', 'colour', 'en')).toBe('right')
    expect(card('colour', 'color', 'en')).toBe('right')
    expect(card('organise', 'organize', 'en')).toBe('right')
    expect(card('organised', 'organized', 'en')).toBe('right')
    expect(exercise('my favourite colour', 'my favorite color', 'en')).toBe('right')
    expect(exercise('the theatre', 'the theater', 'en')).toBe('right')
    // Spelling only: another word is wrong.
    expect(card('flat', 'apartment', 'en')).toBe('wrong')
  })

  it('the, a, an before an English noun and to before a verb: right on a card, wrong in grammar', () => {
    expect(card('the dog', 'dog', 'en')).toBe('right')
    expect(checkAnswer('a dog', 'dog', { language: 'en' }).notes).toEqual([])
    expect(card('an apple', 'apple', 'en')).toBe('right')
    expect(card('to go', 'go', 'en')).toBe('right')
    expect(exercise('I have a dog', 'I have dog', 'en')).toBe('wrong')
    expect(exercise('I have dog', 'I have a dog', 'en')).toBe('wrong')
  })
})

describe('umlauts typed as ae, oe, ue', () => {
  it('count only in German', () => {
    expect(card('Schluessel', 'Schlüssel', 'de')).toBe('Slip')
    expect(card('blu', 'blue', 'en')).toBe('wrong')
    expect(card('sho', 'shoe', 'en')).toBe('wrong')
    expect(card('jou', 'joue', 'fr')).toBe('wrong')
  })
})

describe('French articles', () => {
  it('a missing one is a Slip', () => {
    expect(card('chien', 'le chien', 'fr')).toBe('Slip')
    expect(checkAnswer('chien', 'le chien', { language: 'fr' }).notes).toEqual(['Remember the article: le'])
    expect(card('école', "l'école", 'fr')).toBe('Slip')
    expect(card('vacances', 'les vacances', 'fr')).toBe('Slip')
  })

  it('another one is wrong', () => {
    expect(card('la chien', 'le chien', 'fr')).toBe('wrong')
    expect(card('la école', "l'école", 'fr')).toBe('wrong')
    expect(card('un chien', 'le chien', 'fr')).toBe('wrong')
    expect(checkAnswer('la chien', 'le chien', { language: 'fr' }).notes).toEqual(['The article is "le"'])
  })

  it('the right one is right, with either apostrophe', () => {
    expect(card("l'école", "l'école", 'fr')).toBe('right')
    expect(card('l’école', "l'école", 'fr')).toBe('right')
    expect(card("l'ecole", "l'école", 'fr')).toBe('Slip')
  })
})

describe('Arabic meanings', () => {
  it('are right with ال added or missing, without vowel marks, and with ا ه ى for أ ة ي', () => {
    expect(card('الكلب', 'كلب', 'ar')).toBe('right')
    expect(card('كلب', 'الكلب', 'ar')).toBe('right')
    expect(card('كلب', 'كَلْبٌ', 'ar')).toBe('right')
    expect(card('اخ', 'أخ', 'ar')).toBe('right')
    expect(card('اسرة', 'أسرة', 'ar')).toBe('right')
    expect(card('مدرسه', 'مدرسة', 'ar')).toBe('right')
    expect(card('مستشفى', 'مستشفي', 'ar')).toBe('right')
    expect(card('مستشفي', 'مستشفى', 'ar')).toBe('right')
  })

  it('are wrong in another form of the word', () => {
    expect(card('يذهب', 'ذهب', 'ar')).toBe('wrong')
  })

  it('are separated by ، and ؛ like , ; /', () => {
    expect(NAMES[checkMeaning('متجر', 'دكان، متجر', 'ar').verdict]).toBe('right')
    expect(NAMES[checkMeaning('دكان', 'دكان؛ متجر', 'ar').verdict]).toBe('right')
    expect(NAMES[checkMeaning('سوق', 'دكان؛ متجر', 'ar').verdict]).toBe('wrong')
  })
})

describe('English meanings', () => {
  it('take any one of the meanings, without to or the', () => {
    expect(NAMES[checkMeaning('walk', 'to go, to walk', 'en').verdict]).toBe('right')
    expect(NAMES[checkMeaning('the shop', 'shop; store', 'en').verdict]).toBe('right')
    expect(NAMES[checkMeaning('store', 'shop / store', 'en').verdict]).toBe('right')
    expect(NAMES[checkMeaning('colour', 'color', 'en').verdict]).toBe('right')
    expect(NAMES[checkMeaning('cat', 'dog', 'en').verdict]).toBe('wrong')
  })

  it('show the letters against the whole meaning', () => {
    expect(checkMeaning('walk', 'to go, to walk', 'en').diff.map((p) => p.text).join('')).not.toBe('walk')
  })
})

describe('review fixes', () => {
  it('match a British spelling whose American one starts with it', () => {
    expect(card('enroll', 'enrol', 'en')).toBe('right')
    expect(card('enrolment', 'enrollment', 'en')).toBe('right')
    expect(card('fulfil', 'fulfill', 'en')).toBe('right')
    expect(card('travelling', 'traveling', 'en')).toBe('right')
  })

  it('drop an article only when the answer does not start with it', () => {
    expect(card('few', 'a few', 'en')).toBe('wrong')
    expect(card('same', 'the same', 'en')).toBe('wrong')
    expect(card('a few', 'a few', 'en')).toBe('right')
  })
})
