import { describe, expect, it } from 'vitest'
import type { LanguageCode } from './languages'
import { buildLexicon, splitParagraphs, type Knowledge } from './reader'
import { afterRecall, checkRecall, formRows, pickRecallGaps, recallGaps, recallStories, sentenceSpans, type RecallGap } from './storyRecall'
import type { Card, StoryWord } from './types'

function card(german: string, english: string, partOfSpeech: string, extra: Partial<Card> = {}): Card {
  return { id: german, deckId: 'd', type: 'word', german, english, partOfSpeech, tags: [], createdAt: 1, updatedAt: 1, ...extra }
}

const hund = card('Hund', 'dog', 'noun', { gender: 'der', plural: 'die Hunde' })
const gehen = card('gehen', 'to go', 'verb', { verbForms: 'gehen – ging – ist gegangen' })
const sehen = card('sehen', 'to see', 'verb')
const mutter = card('Mutter', 'mother', 'noun', { gender: 'die', plural: 'die Mütter' })

function gapsOf(text: string, cards: Card[], { language = 'de', notes, knowledge = {} }: { language?: LanguageCode; notes?: StoryWord[]; knowledge?: Record<string, Knowledge> } = {}) {
  return recallGaps({
    paragraphs: splitParagraphs(text),
    notes,
    lexicon: buildLexicon(cards, language),
    cards: new Map(cards.map((c) => [c.id, c])),
    knowledge: new Map(Object.entries(knowledge)),
  })
}
const answers = (gaps: RecallGap[]) => gaps.map((g) => g.answer)
const shown = (parts: RecallGap['parts'] | undefined) => parts?.map((p) => (p.blank ? `[${p.blank}]` : p.text)).join('')

describe('sentenceSpans', () => {
  const sentences = (text: string) => sentenceSpans(text).map(({ start, end }) => text.slice(start, end))

  it('splits at the end of a sentence and keeps its quotes', () => {
    expect(sentences('Er lacht. „Komm mit!“ Sie geht.')).toEqual(['Er lacht.', '„Komm mit!“', 'Sie geht.'])
    expect(sentences('Il dit : « Je dors. » Elle rit.')).toEqual(['Il dit : « Je dors. »', 'Elle rit.'])
  })

  it('does not split speech from who said it, a time or a title', () => {
    expect(sentences('„Wo bist du?“, fragt er. Um 10.15 Uhr kommt Dr. Klein.')).toEqual(['„Wo bist du?“, fragt er.', 'Um 10.15 Uhr kommt Dr. Klein.'])
  })
})

describe('recallGaps', () => {
  it('shows the sentence before, and blanks every copy of the word', () => {
    const [, second] = gapsOf('Der Hund ist klein. Anna liebt den Hund und der Hund liebt Anna.', [hund])
    expect(shown(second.before)).toBe('Der [copy] ist klein.')
    expect(shown(second.parts)).toBe('Anna liebt den [asked] und der [copy] liebt Anna.')
    expect(second.sentence).toBe('Anna liebt den Hund und der Hund liebt Anna.')
  })

  it('blanks another form of the same card too', () => {
    const [, second] = gapsOf('Zwei Hunde spielen dort. Anna ruft den Hund.', [hund])
    expect(shown(second.before)).toBe('Zwei [copy] spielen dort.')
  })

  it('skips a word with two cards, and words that are no noun, verb or adjective', () => {
    expect(gapsOf('Anna ruft den Hund heute.', [hund, { ...hund, id: 'other' }, card('heute', 'today', 'adverb')])).toEqual([])
  })

  it('never asks a French elided word or an English contraction', () => {
    const french = gapsOf("Paul aime l'école ici.", [card("l'école", 'school', 'noun', { nounGender: 'f' }), card('le', 'the', 'noun')], { language: 'fr' })
    expect(answers(french)).toEqual(['école'])
    expect(shown(french[0].parts)).toBe("Paul aime l'[asked] ici.")
    expect(gapsOf("They can't swim here.", [card('can', 'يستطيع', 'verb')], { language: 'en' })).toEqual([])
  })

  it('skips a verb that belongs with another word, so its card means something else', () => {
    expect(answers(gapsOf('Anna steht um acht auf. Anna steht im Garten.', [card('stehen', 'to stand', 'verb')]))).toHaveLength(1)
    expect(gapsOf('Jack woke up early today.', [card('wake', 'أيقظ', 'verb')], { language: 'en' })).toEqual([])
    expect(gapsOf('Il a passé la nuit ici.', [card('passer un examen', 'to take an exam', 'verb', { verbForms: 'passer – passe – a passé' })], { language: 'fr' })).toEqual([])
  })

  it('skips helper verbs, names and nouns that look like a verb', () => {
    expect(gapsOf('Er hat ein Buch gekauft.', [card('haben', 'to have', 'verb')])).toEqual([])
    expect(gapsOf('Then Mr. Small came home.', [card('small', 'صغير', 'adjective')], { language: 'en' })).toEqual([])
    expect(gapsOf('In the whole building it was dark.', [card('build', 'بنى', 'verb')], { language: 'en' })).toEqual([])
  })

  it('skips a word whose meaning is spelled like it, and a very short sentence', () => {
    expect(gapsOf('Wir schlafen im Hotel.', [card('Hotel', 'hotel', 'noun', { gender: 'das' })])).toEqual([])
    expect(gapsOf('Ein Hund!', [hund])).toEqual([])
  })

  it('takes the note on this sentence, and trusts it when it names another word than the card', () => {
    const note = (baseForm: string): StoryWord => ({ word: 'ging', sentence: 'Anna ging nach Hause.', baseForm, partOfSpeech: 'verb', translation: 'went' })
    expect(gapsOf('Anna ging nach Hause.', [gehen], { notes: [note('gehen')] })[0].note?.translation).toBe('went')
    expect(gapsOf('Anna ging nach Hause.', [gehen], { notes: [note('ausgehen')] })).toEqual([])
  })
})

describe('pickRecallGaps', () => {
  it('asks one gap per sentence and per card, in story order', () => {
    const gaps = gapsOf('Anna geht zum Hund. Der Hund geht weg von Anna. Sie sehen einen Hund.', [hund, gehen, sehen])
    const picked = pickRecallGaps(gaps, () => 0)
    expect(new Set(picked.map((g) => g.card.id)).size).toBe(picked.length)
    expect(new Set(picked.map((g) => g.sentenceIndex)).size).toBe(picked.length)
    expect(picked.map((g) => g.sentenceIndex)).toEqual([...picked.map((g) => g.sentenceIndex)].sort())
  })

  it('takes words being learned first, then known, then new', () => {
    const gaps = gapsOf('Anna ruft den Hund. Sie geht nach Hause. Sie sehen einen Film.', [hund, gehen, sehen], { knowledge: { gehen: 'learning', sehen: 'known' } })
    expect(answers(pickRecallGaps(gaps, Math.random, 1))).toEqual(['geht'])
    expect(answers(pickRecallGaps(gaps, Math.random, 2))).toEqual(['geht', 'sehen'])
  })
})

describe('checkRecall', () => {
  const check = (typed: string, accepted: string, card: Card, language: LanguageCode = 'de') => checkRecall(typed, { accepted: [accepted], card }, language).outcome

  it('tells the right word in another form from a wrong word', () => {
    expect(check('ging', 'ging', gehen)).toBe('right')
    expect(check('gehen', 'ging', gehen)).toBe('form')
    expect(check('sehen', 'ging', gehen)).toBe('miss')
    expect(check('', 'ging', gehen)).toBe('miss')
  })

  it('takes a Slip, but an umlaut that makes another form is not one', () => {
    expect(check('hund', 'Hund', hund)).toBe('right')
    expect(check('Muetter', 'Mütter', mutter)).toBe('right')
    expect(check('Mutter', 'Mütter', mutter)).toBe('form')
    expect(check('achete', 'achète', card('acheter', 'to buy', 'verb'), 'fr')).toBe('right')
  })

  it('takes a noun typed with an article', () => {
    expect(check('der Hund', 'Hund', hund)).toBe('right')
    expect(check("l'école", 'école', card("l'école", 'school', 'noun'), 'fr')).toBe('right')
  })

  it('does not ask for a capital that only the start of the sentence gives', () => {
    const [gap] = gapsOf('Gehen wir nach Hause?', [gehen])
    expect(checkRecall('gehen', gap, 'de').check.verdict).toBe('exact')
  })
})

it('formRows shows where the card holds the form, and nothing for the card’s own word', () => {
  expect(formRows({ answer: 'ging', card: gehen }, 'de')).toEqual([['Verb forms', 'gehen – ging – ist gegangen']])
  expect(formRows({ answer: 'Hunde', card: hund }, 'de')).toEqual([['Plural', 'die Hunde']])
  expect(formRows({ answer: 'Hund', card: hund }, 'de')).toEqual([])
})

describe('recallStories', () => {
  it('offers read stories, seen longest ago first and those of today last', () => {
    const stories = [
      { id: 'unread', readCount: 0, openedAt: 1 },
      { id: 'today', readCount: 1, openedAt: 1000 },
      { id: 'recent', readCount: 1, openedAt: 90 },
      { id: 'old', readCount: 2, openedAt: 10 },
      { id: 'recalled today', readCount: 1, openedAt: 5 },
    ]
    const order = recallStories(stories, { 'recalled today': { at: 1100 } }, 1000)
    expect(order.map((s) => s.story.id)).toEqual(['old', 'recent', 'today', 'recalled today'])
    expect(order.map((s) => s.today)).toEqual([false, false, true, true])
  })
})

it('afterRecall sends you back to the story when under half came back', () => {
  expect(afterRecall({ right: 3, form: 1, total: 10 }, true)).toBe('reread')
  expect(afterRecall({ right: 4, form: 1, total: 10 }, true)).toBe('next')
  expect(afterRecall({ right: 9, form: 0, total: 10 }, false)).toBe('read')
})
