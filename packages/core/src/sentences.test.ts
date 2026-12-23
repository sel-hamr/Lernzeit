import { describe, expect, it } from 'vitest'
import { matchesSentenceSearch, noSentencesText, saveSentencePrompt, seenLabel, sentenceOrder, sentencePieces, sentenceSeen, withArrivals } from './sentences'
import type { Sentence, SentenceStudy } from './types'
import { DAY } from './time'
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime()

const sentence = (id: string, createdAt: number, extra: Partial<Sentence> = {}): Sentence => ({
  id,
  german: `Satz ${id}.`,
  translation: `Sentence ${id}.`,
  grammar: [],
  words: [],
  createdAt,
  updatedAt: createdAt,
  ...extra,
})

const study = (id: string, seenAt: number, seenCount = 1): SentenceStudy => ({ id, seenCount, seenAt, updatedAt: seenAt })

describe('sentenceOrder', () => {
  it('puts never-seen Sentences first, newest first, then the ones seen longest ago', () => {
    const now = at(2026, 10, 14)
    const sentences = [sentence('old-new', now - 5 * DAY), sentence('seen-recently', now - 9 * DAY), sentence('new-new', now - DAY), sentence('seen-long-ago', now - 2 * DAY)]
    const studies = [study('seen-recently', now - DAY), study('seen-long-ago', now - 4 * DAY, 3)]
    expect(sentenceOrder(sentences, studies).map((s) => s.id)).toEqual(['new-new', 'old-new', 'seen-long-ago', 'seen-recently'])
  })

  it('ignores study records left without their Sentence', () => {
    const sentences = [sentence('a', 1), sentence('b', 2)]
    expect(sentenceOrder(sentences, [study('gone', 5), study('a', 3)]).map((s) => s.id)).toEqual(['b', 'a'])
  })
})

describe('sentencePieces', () => {
  it('splits the German into words and the text between them, each word with its note', () => {
    const pieces = sentencePieces("Geht's dir gut?", [{ word: "Geht's" }, { word: 'dir' }, { word: 'gut' }])
    expect(pieces).toEqual([
      { text: "Geht's", start: 0, word: true, note: 0 },
      { text: ' ', start: 6, word: false },
      { text: 'dir', start: 7, word: true, note: 1 },
      { text: ' ', start: 10, word: false },
      { text: 'gut', start: 11, word: true, note: 2 },
      { text: '?', start: 14, word: false },
    ])
  })

  it("gives a separable verb's other part the verb's note", () => {
    const pieces = sentencePieces('Steigst du hier ein?', [{ word: 'Steigst', alsoTap: ['ein'] }, { word: 'du' }, { word: 'hier' }])
    expect(pieces.filter((p) => p.note !== undefined).map((p) => [p.text, p.note])).toEqual([
      ['Steigst', 0],
      ['du', 1],
      ['hier', 2],
      ['ein', 0],
    ])
  })

  it('leaves a word without a note when the notes stop fitting', () => {
    const pieces = sentencePieces('Das ist gut.', [{ word: 'Das' }, { word: 'war' }])
    expect(pieces.filter((p) => p.word).map((p) => [p.text, p.note])).toEqual([
      ['Das', 0],
      ['ist', undefined],
      ['gut', undefined],
    ])
  })
})

describe('withArrivals', () => {
  it('puts Sentences saved while the page is open right after the current one, newest first', () => {
    const sentences = [sentence('a', 1), sentence('b', 2), sentence('c', 3), sentence('new-1', 10), sentence('new-2', 20)]
    expect(withArrivals(['a', 'b', 'c'], sentences, 'b')).toEqual(['a', 'b', 'new-2', 'new-1', 'c'])
  })

  it('keeps the same order when nothing arrived', () => {
    const order = ['a', 'b']
    expect(withArrivals(order, [sentence('a', 1), sentence('b', 2)], 'a')).toBe(order)
  })
})

describe('matchesSentenceSearch', () => {
  const salt = sentence('s', 1, { german: 'Kannst du mir bitte das Salz geben?', translation: 'Can you pass me the salt, please?', source: "Dinner at Anna's" })

  it('matches the German and the translation, ignoring case and accents', () => {
    expect(matchesSentenceSearch(salt, 'SALZ')).toBe(true)
    expect(matchesSentenceSearch(salt, 'pass me')).toBe(true)
    expect(matchesSentenceSearch(sentence('t', 1, { german: 'Wir gehen über die Brücke.' }), 'brucke')).toBe(true)
  })

  it('does not match the source, and a blank search matches every Sentence', () => {
    expect(matchesSentenceSearch(salt, 'Anna')).toBe(false)
    expect(matchesSentenceSearch(salt, '  ')).toBe(true)
  })
})

describe('sentenceSeen', () => {
  const now = at(2026, 10, 14, 9)

  it('starts the count the first time a Sentence is shown', () => {
    expect(sentenceSeen('s1', undefined, now)).toEqual({ id: 's1', seenCount: 1, seenAt: now, updatedAt: now })
  })

  it('counts it again on a later local day', () => {
    const late = at(2026, 10, 13, 23)
    expect(sentenceSeen('s1', study('s1', late, 4), now)).toEqual({ id: 's1', seenCount: 5, seenAt: now, updatedAt: now })
  })

  it('counts it at most once per local day', () => {
    const early = at(2026, 10, 14, 0)
    expect(sentenceSeen('s1', study('s1', early, 4), now)).toBeNull()
  })
})

describe('seenLabel', () => {
  const now = at(2026, 10, 14, 9)

  it('is New for a Sentence never seen', () => {
    expect(seenLabel(undefined, now)).toBe('New')
  })

  it('says how often and how many local days ago', () => {
    expect(seenLabel(study('s', at(2026, 10, 11, 23), 4), now)).toBe('Seen 4 times · last 3 days ago')
    expect(seenLabel(study('s', at(2026, 10, 13, 8), 1), now)).toBe('Seen once · last yesterday')
    expect(seenLabel(study('s', at(2026, 10, 14, 1), 2), now)).toBe('Seen 2 times · last today')
  })
})

describe('saveSentencePrompt', () => {
  it('names the current Learning language', () => {
    expect(saveSentencePrompt('de')).toBe('Save this German sentence to Lernzeit: ')
    expect(saveSentencePrompt('fr')).toBe('Save this French sentence to Lernzeit: ')
    expect(saveSentencePrompt('en')).toBe('Save this English sentence to Lernzeit: ')
  })

  it('names it on the empty page too', () => {
    expect(noSentencesText('de')).toBe('Give Claude a German sentence and it saves it here, corrected, with a note on every word.')
    expect(noSentencesText('en')).toBe('Give Claude an English sentence and it saves it here, corrected, with a note on every word.')
  })
})
