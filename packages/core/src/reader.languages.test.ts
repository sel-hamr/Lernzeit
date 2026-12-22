/*
 * Reading French and English (docs/languages.md, "Tap-a-word and how much of this story you know"):
 * words split by each language's rules, the same for stories and Sentences, and a text matched with
 * cards by that language's forms. German is in reader.test.ts.
 */
import { describe, expect, it } from 'vitest'
import { annotate, buildLexicon, countWords, lookupKey, tokenize, wordsOf, type LexCard, type Piece } from './reader'
import { sentencePieces, sentenceWords } from './sentences'
import type { LanguageCode } from './languages'

const card = (id: string, german: string, extra: Partial<LexCard> = {}): LexCard => ({ id, type: 'word', german, ...extra })
const words = (text: string, language: LanguageCode) => tokenize(text, language).filter((s) => s.key).map((s) => s.text)
/** Each word of `text` with the cards it opens. */
const read = (text: string, cards: LexCard[], language: LanguageCode) =>
  annotate(text, buildLexicon(cards, language))
    .filter((p: Piece) => p.words)
    .map((p) => [p.text, p.cardIds] as const)
/** The cards a single word of `text` opens. */
const opens = (text: string, word: string, cards: LexCard[], language: LanguageCode) => read(text, cards, language).find(([t]) => t === word)?.[1]

describe('what counts as one word', () => {
  it('in French, splits an elided word off with its apostrophe, but keeps aujourd’hui and quelqu’un', () => {
    expect(words("J'aime l'école aujourd'hui.", 'fr')).toEqual(["J'", 'aime', "l'", 'école', "aujourd'hui"])
    expect(words('Quelqu’un est là.', 'fr')).toEqual(['Quelqu’un', 'est', 'là'])
    expect(words("Qu'est-ce que c'est ?", 'fr')).toEqual(["Qu'", 'est-ce', 'que', "c'", 'est'])
    expect(words('A-t-il un chien ?', 'fr')).toEqual(['A-t-il', 'un', 'chien'])
  })

  it('in English, keeps a contraction or a possessive whole', () => {
    expect(words("Don't touch John's dog, it's mine.", 'en')).toEqual(["Don't", 'touch', "John's", 'dog', "it's", 'mine'])
  })

  it('in German, as before', () => {
    expect(words("Geht's dir gut? Die E-Mail kommt.", 'de')).toEqual(["Geht's", 'dir', 'gut', 'Die', 'E-Mail', 'kommt'])
  })

  it('is the same for stories and Sentences', () => {
    const sentence = "Je n'aime pas l'école."
    expect(sentenceWords(sentence, 'fr').map((w) => w.text)).toEqual(words(sentence, 'fr'))
    expect(wordsOf("l'école", 'fr')).toEqual(["l'", 'école'])
  })

  it('takes the straight and the curly apostrophe as the same', () => {
    expect(lookupKey('l’école')).toBe(lookupKey("l'école"))
    expect(sentencePieces('l’école', [{ word: "l'" }, { word: 'école' }], 'fr').filter((p) => p.word).map((p) => p.note)).toEqual([0, 1])
  })
})

describe('a French text', () => {
  const chien = card('chien', 'le chien', { partOfSpeech: 'noun', nounGender: 'm' })
  const cheval = card('cheval', 'le cheval', { partOfSpeech: 'noun', plural: 'les chevaux' })
  const ecole = card('ecole', "l'école", { partOfSpeech: 'noun', nounGender: 'f' })
  const manger = card('manger', 'manger', { partOfSpeech: 'verb' })
  const finir = card('finir', 'finir', { partOfSpeech: 'verb' })
  const aller = card('aller', 'aller', { partOfSpeech: 'verb', verbForms: 'aller – va – est allé' })
  const lever = card('lever', 'se lever', { partOfSpeech: 'verb' })
  const beau = card('beau', 'beau', { partOfSpeech: 'adjective', feminine: 'belle' })
  const je = card('je', 'je', { partOfSpeech: 'pronoun' })
  const de = card('de', 'de', { partOfSpeech: 'preposition' })

  it('finds a noun with any article, and its plurals', () => {
    expect(opens('Les chiens dorment.', 'chiens', [chien], 'fr')).toEqual(['chien'])
    expect(opens('Un chien dort.', 'chien', [chien], 'fr')).toEqual(['chien'])
    expect(opens('Deux chevaux.', 'chevaux', [cheval], 'fr')).toEqual(['cheval'])
    expect(opens("Je vais à l'école.", "l'école", [ecole], 'fr')).toEqual(['ecole'])
    expect(opens('Une école.', 'école', [ecole], 'fr')).toEqual(['ecole'])
  })

  it('finds regular verb endings and the forms on the card', () => {
    expect(opens('Nous mangeons.', 'mangeons', [manger], 'fr')).toEqual(['manger'])
    expect(opens('Vous mangez.', 'mangez', [manger], 'fr')).toEqual(['manger'])
    expect(opens('Il a mangé.', 'mangé', [manger], 'fr')).toEqual(['manger'])
    expect(opens('Ils finissent.', 'finissent', [finir], 'fr')).toEqual(['finir'])
    expect(opens('Elle est allée.', 'allée', [aller], 'fr')).toEqual(['aller'])
  })

  it('knows irregular verbs from a list', () => {
    expect(opens('Je vais au parc.', 'vais', [aller], 'fr')).toEqual(['aller'])
    expect(opens('Ils vont au parc.', 'vont', [aller], 'fr')).toEqual(['aller'])
    expect(opens("J'irai demain.", 'irai', [aller], 'fr')).toEqual(['aller'])
  })

  it('finds the feminine of an adjective', () => {
    expect(opens('Une belle maison.', 'belle', [beau], 'fr')).toEqual(['beau'])
    expect(opens('De beaux jours.', 'beaux', [beau], 'fr')).toEqual(['beau'])
  })

  it('opens the main word of a joined word: j’ is je, du is de', () => {
    expect(opens("J'aime.", "J'", [je], 'fr')).toEqual(['je'])
    expect(opens('Le livre du chien.', 'du', [de, chien], 'fr')).toEqual(['de'])
  })

  it('finds se lever in lève, without marking every se', () => {
    expect(opens('Il se lève tôt.', 'lève', [lever], 'fr')).toEqual(['lever'])
    expect(opens('Il se lave.', 'se', [lever], 'fr')).toEqual([])
  })
})

describe('an English text', () => {
  const go = card('go', 'go', { partOfSpeech: 'verb', verbForms: 'go – went – gone' })
  const walk = card('walk', 'walk', { partOfSpeech: 'verb' })
  const stop = card('stop', 'stop', { partOfSpeech: 'verb' })
  const child = card('child', 'child', { partOfSpeech: 'noun', plural: 'children' })
  const big = card('big', 'big', { partOfSpeech: 'adjective' })
  const getUp = card('getUp', 'get up', { partOfSpeech: 'verb' })
  const get = card('get', 'get', { partOfSpeech: 'verb' })
  const doCard = card('do', 'do', { partOfSpeech: 'verb' })
  const john = card('john', 'John', { partOfSpeech: 'noun' })
  const workNoun = card('workN', 'work', { partOfSpeech: 'noun' })
  const workVerb = card('workV', 'work', { partOfSpeech: 'verb' })

  it('finds -s, -ed, -ing, -er and -est, and the forms on the card', () => {
    expect(opens('She walks.', 'walks', [walk], 'en')).toEqual(['walk'])
    expect(opens('She walked.', 'walked', [walk], 'en')).toEqual(['walk'])
    expect(opens('She is walking.', 'walking', [walk], 'en')).toEqual(['walk'])
    expect(opens('He stopped.', 'stopped', [stop], 'en')).toEqual(['stop'])
    expect(opens('A bigger dog.', 'bigger', [big], 'en')).toEqual(['big'])
    expect(opens('The biggest dog.', 'biggest', [big], 'en')).toEqual(['big'])
    expect(opens('Two children.', 'children', [child], 'en')).toEqual(['child'])
    expect(opens('She went home.', 'went', [go], 'en')).toEqual(['go'])
    expect(opens('She has gone.', 'gone', [go], 'en')).toEqual(['go'])
  })

  it('knows irregular verbs from a list, and does not take get for go', () => {
    expect(opens('She goes home.', 'goes', [go], 'en')).toEqual(['go'])
    expect(opens('Get out.', 'Get', [go], 'en')).toEqual([])
  })

  it('opens the main word of a joined word: don’t is do, John’s is John', () => {
    expect(opens("Don't go.", "Don't", [doCard, go], 'en')).toEqual(['do'])
    expect(opens("John's dog.", "John's", [john], 'en')).toEqual(['john'])
  })

  it('finds get up in got up, but not in get alone', () => {
    expect(read('I got up early.', [getUp], 'en').find(([t]) => t === 'got up')?.[1]).toEqual(['getUp'])
    expect(opens('I get it.', 'get', [getUp], 'en')).toEqual([])
    expect(opens('I get it.', 'get', [getUp, get], 'en')).toEqual(['get'])
  })

  it('shows every card of a word, whatever its capital letter', () => {
    expect(opens('Her work is good.', 'work', [workNoun, workVerb], 'en')).toEqual(['workN', 'workV'])
  })
})

describe('review fixes', () => {
  it('finds a French phrase with an elided word in it', () => {
    const accord = card('accord', "d'accord", { partOfSpeech: 'other' })
    expect(read("Je suis d'accord.", [accord], 'fr')).toContainEqual(["d'accord", ['accord']])
    const pieces = annotate("Je suis d'accord.", buildLexicon([accord], 'fr')).filter((p) => p.words)
    expect(pieces.map((p) => p.words)).toEqual([1, 1, 2])
  })

  it('makes only a participle agree, so vit is not vite', () => {
    const vivre = card('vivre', 'vivre', { partOfSpeech: 'verb', conjugation: { present: 'vis, vis, vit, vivons, vivez, vivent', perfect: 'ai vécu, as vécu, a vécu, avons vécu, avez vécu, ont vécu' } })
    expect(opens('Il court vite.', 'vite', [vivre], 'fr')).toEqual([])
    expect(opens('Elle a vécue.', 'vécue', [vivre], 'fr')).toEqual(['vivre'])
  })

  it('knows a verb built on an irregular one', () => {
    const comprendre = card('comprendre', 'comprendre', { partOfSpeech: 'verb' })
    expect(opens('Nous comprenons.', 'comprenons', [comprendre], 'fr')).toEqual(['comprendre'])
    expect(opens("J'ai compris.", 'compris', [comprendre], 'fr')).toEqual(['comprendre'])
  })

  it('makes English plurals and -ing forms that are words', () => {
    expect(opens('Two photos.', 'photos', [card('photo', 'photo', { partOfSpeech: 'noun' })], 'en')).toEqual(['photo'])
    expect(opens('The beginning.', 'beginning', [card('begin', 'begin', { partOfSpeech: 'verb' })], 'en')).toEqual(['begin'])
    expect(opens('He is willing.', 'willing', [card('will', 'will', { partOfSpeech: 'verb' })], 'en')).toEqual([])
  })

  it('counts words by the rules of the language', () => {
    expect(countWords("J'aime l'école.", 'fr')).toBe(4)
    expect(countWords("Don't go.", 'en')).toBe(2)
  })
})
