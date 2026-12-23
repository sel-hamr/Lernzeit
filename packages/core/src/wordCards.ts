/*
 * What a word card holds in each Learning language, and whether it fits (docs/languages.md, "Cards").
 * The card editors on the web and Android use these rules, and Claude, CSV import and the Starters
 * check cards with the same ones. Nothing is worked out by rules: what the card says is the answer.
 */
import { GENDER_LABEL, splitArticle, stripCloze, wordKind } from './german'
import { learningLanguage, type LanguageCode } from './languages'
import { storeMeaning } from './meaning'
import { lookupKey } from './textWords'
import type { Card, Conjugation, Gender, NounGender, Tense } from './types'

/** What sort of word a word card teaches. Anything but a noun, verb or adjective is Other. */
export type Kind = 'noun' | 'verb' | 'adjective' | 'other'
export const KINDS: Kind[] = ['noun', 'verb', 'adjective', 'other']

/** A field that only some Kinds hold, in some languages. */
export type KindField = 'gender' | 'nounGender' | 'plural' | 'feminine' | 'verbForms' | 'conjugation'

const FIELDS: Record<LanguageCode, Record<Kind, KindField[]>> = {
  de: { noun: ['gender', 'plural'], verb: ['verbForms', 'conjugation'], adjective: [], other: [] },
  fr: { noun: ['nounGender', 'plural'], verb: ['verbForms', 'conjugation'], adjective: ['feminine'], other: [] },
  en: { noun: ['plural'], verb: ['verbForms'], adjective: [], other: [] },
}

/** The fields a card of this Kind holds in a language, besides the meaning, word, examples, picture and tags. */
export function kindFields(language: LanguageCode, kind: Kind | undefined): KindField[] {
  return kind ? FIELDS[language][kind] : []
}

const TENSES: Record<LanguageCode, Tense[]> = {
  de: ['present', 'past', 'perfect'],
  fr: ['present', 'perfect', 'past', 'future'],
  en: [],
}

/** The tenses a verb card conjugates in a language, in the order they are shown. */
export function tensesOf(language: LanguageCode): Tense[] {
  return TENSES[language]
}

const TENSE_NAMES: Record<LanguageCode, Partial<Record<Tense, string>>> = {
  de: { present: 'Present', past: 'Past', perfect: 'Perfect' },
  fr: { present: 'Présent', perfect: 'Passé composé', past: 'Imparfait', future: 'Futur simple' },
  en: {},
}

/** "Present", "Passé composé": the name of a tense of a language. */
export function tenseName(language: LanguageCode, tense: Tense): string {
  return TENSE_NAMES[language][tense] ?? tense
}

const PERSON_NAMES: Record<LanguageCode, string[]> = {
  de: ['ich', 'du', 'er/sie/es', 'wir', 'ihr', 'sie'],
  fr: ['je', 'tu', 'il/elle/on', 'nous', 'vous', 'ils/elles'],
  en: [],
}

/** The six persons of a tense line, in their order. */
export function personNames(language: LanguageCode): string[] {
  return PERSON_NAMES[language]
}

export const NOUN_GENDER_LABEL: Record<NounGender, string> = { m: 'masculine', f: 'feminine' }

type KindSource = Pick<Card, 'type'> & Partial<Pick<Card, 'partOfSpeech' | 'gender' | 'nounGender' | 'plural' | 'verbForms' | 'conjugation' | 'feminine'>>

const hasTenses = (conjugation: Conjugation | undefined) => !!conjugation && Object.values(conjugation).some((line) => !!line?.trim())

/**
 * A word card's Kind, stored in `partOfSpeech`, or else told by what an older card holds. A sentence
 * or cloze has none, and so does a word card that holds nothing to tell it by.
 */
export function kindOf(card: KindSource): Kind | undefined {
  if (card.type !== 'word') return undefined
  const pos = card.partOfSpeech?.trim().toLowerCase()
  if (pos) return pos === 'noun' || pos === 'verb' || pos === 'adjective' ? pos : 'other'
  if (card.gender || card.nounGender) return 'noun'
  if (card.verbForms?.trim() || hasTenses(card.conjugation)) return 'verb'
  if (card.feminine?.trim()) return 'adjective'
  if (card.plural?.trim()) return 'noun'
  return undefined
}

/** The part of speech saved for a Kind. Other keeps one it had, such as "adverb"; no Kind keeps what there was. */
export function partOfSpeechFor(kind: Kind | undefined, previous: string | undefined): string | undefined {
  if (!kind) return previous
  if (kind !== 'other') return kind
  return previous && kindOf({ type: 'word', partOfSpeech: previous }) === 'other' ? previous : 'other'
}

const FRENCH_ARTICLE_RE = /^(?:(le|la|les)\s+|(l['’])\s*)(\S.*)$/i
const ENGLISH_ARTICLE_RE = /^(?:the|an|a)\s+(\S.*)$/i
const ENGLISH_TO_RE = /^to\s+(\S.*)$/i

/** The article a French noun is written with, and the rest. */
function frenchArticle(text: string): { article: string; word: string } | undefined {
  const match = FRENCH_ARTICLE_RE.exec(text)
  if (!match) return undefined
  return { article: text.slice(0, text.length - match[3].length), word: match[3] }
}

/** The gender a French article shows: le and la do, l' and les do not. */
function genderOfArticle(article: string): NounGender | undefined {
  const bare = article.trim().toLowerCase()
  return bare === 'le' ? 'm' : bare === 'la' ? 'f' : undefined
}

/** What typing a word into a card means, in its language and for its Kind. */
export interface ReadWord {
  german: string
  gender?: Gender
  nounGender?: NounGender
  /** Set when the article shows the word is a noun. */
  kind?: 'noun'
}

/**
 * Reads a typed word. German moves der/die/das to the gender and French fills the gender from le or
 * la (keeping the article); both make the card a Noun, unless it is another Kind. English drops
 * the, a or an from a Noun and to from a Verb; with no Kind, or Other, nothing is dropped.
 */
export function readWord(language: LanguageCode, text: string, kind?: Kind): ReadWord {
  const typed = text.trim()
  const mayBeNoun = !kind || kind === 'noun'
  if (language === 'de' && mayBeNoun) {
    const split = splitArticle(typed)
    if (split.gender) return { german: split.word, gender: split.gender, kind: 'noun' }
  }
  if (language === 'fr' && mayBeNoun) {
    const split = frenchArticle(typed)
    if (split) {
      const nounGender = genderOfArticle(split.article)
      return nounGender ? { german: typed, nounGender, kind: 'noun' } : { german: typed, kind: 'noun' }
    }
  }
  if (language === 'en') {
    const re = kind === 'noun' ? ENGLISH_ARTICLE_RE : kind === 'verb' ? ENGLISH_TO_RE : undefined
    const match = re?.exec(typed)
    if (match) return { german: match[1] }
  }
  return { german: typed }
}

type WordCard = Pick<Card, 'type' | 'german'> & Partial<Pick<Card, 'english' | 'gender' | 'nounGender' | 'partOfSpeech' | 'plural' | 'verbForms' | 'conjugation' | 'feminine'>>

/**
 * A word card as saved: the typed word read for its language (see `readWord`) and a gender that was
 * picked kept. A sentence or cloze loses its gender fields; a word card keeps a gender field its
 * language does not have, for `cardProblems` to refuse with the fix. A word's Arabic meanings are
 * stored with "; " (see `storeMeaning`); a sentence's meaning is a sentence, and keeps its punctuation.
 */
export function normalizeWord<T extends WordCard>(card: T, language: LanguageCode): T {
  if (card.type !== 'word') return { ...card, gender: undefined, nounGender: undefined }
  const kind = kindOf(card)
  const read = readWord(language, card.german, kind)
  const gender = language === 'de' ? (card.gender ?? read.gender) : card.gender
  return {
    ...card,
    ...(card.english !== undefined && { english: storeMeaning(card.english, learningLanguage(language).meaning.code) }),
    german: card.gender && language === 'de' ? card.german.trim() : read.german,
    gender,
    nounGender: card.nounGender ?? read.nounGender,
    partOfSpeech: card.partOfSpeech ?? read.kind,
  }
}

/** Why a card does not fit its Learning language, field by field. */
export interface CardProblem {
  field: 'gender' | 'nounGender' | 'feminine' | 'conjugation'
  message: string
}

type CheckedCard = Pick<Card, 'german'> &
  Partial<Pick<Card, 'feminine' | 'conjugation'>> & {
    /** Any text, as Claude or a file may send it. */
    gender?: string
    nounGender?: string
  }

const ARABIC_LETTER = /[\u0621-\u064a\u0671-\u06d3\u06fa-\u06ff]/
const GERMAN_GENDERS = new Set(['der', 'die', 'das'])

/**
 * What is wrong with the script of a meaning of material Claude, a CSV file or a Starter brings:
 * Arabic letters for an Arabic Meaning language, none for English. The app's own editors leave it
 * to the Admin.
 */
export function meaningProblem(language: LanguageCode, meaningText: string): string | undefined {
  const { name, meaning } = learningLanguage(language)
  const arabic = ARABIC_LETTER.test(meaningText)
  if (meaning.code === 'ar') return arabic ? undefined : `${name} material has its meaning in Arabic.`
  return arabic ? `${name} material has its meaning in ${meaning.name}, with no Arabic letters.` : undefined
}

/**
 * Whether a card's fields fit its Learning language, and why not: the one set of rules the editors,
 * Claude, CSV import and the Starters share. An empty list means it fits.
 */
export function cardProblems(card: CheckedCard, language: LanguageCode): CardProblem[] {
  const problems: CardProblem[] = genderProblems(card.german, card, language, { note: false })
  const add = (field: CardProblem['field'], message: string) => problems.push({ field, message })
  if (language === 'de') {
    if (card.feminine) add('feminine', 'Only French adjectives have a feminine.')
    if (card.conjugation?.future?.trim()) add('conjugation', 'German verbs conjugate present, past and perfect, not future.')
  }
  if (language === 'en') {
    if (card.feminine) add('feminine', 'Only French adjectives have a feminine.')
    if (hasTenses(card.conjugation)) add('conjugation', 'English verbs have verb forms only (go – went – gone), no conjugation.')
  }
  return problems
}

/**
 * What is wrong with the gender of a noun written as `text` (a card's word, a note's baseForm), and
 * how to fix it: German takes der/die/das in `gender`, French m/f in `nounGender` with the article in
 * the text, English neither.
 */
function genderProblems(text: string, { gender, nounGender }: { gender?: string; nounGender?: string }, language: LanguageCode, { note }: { note: boolean }): CardProblem[] {
  const where = note ? 'baseForm' : 'the word'
  const problems: CardProblem[] = []
  const add = (field: CardProblem['field'], message: string) => problems.push({ field, message })
  if (language === 'de') {
    if (gender && !GERMAN_GENDERS.has(gender)) add('gender', 'German nouns take gender der, die or das.')
    if (nounGender) add('nounGender', `German nouns use gender (der, die or das), not nounGender. Leave the article out of ${where}: Apfel.`)
  }
  if (language === 'fr') {
    // A card's article is in its word already; a note's goes in baseForm.
    if (gender) add('gender', `French nouns use nounGender (m or f), not gender.${note ? ' Write the article in baseForm: la pomme.' : ''}`)
    if (nounGender) {
      const article = frenchArticle(text.trim())
      const shown = article && genderOfArticle(article.article)
      if (nounGender !== 'm' && nounGender !== 'f') add('nounGender', 'nounGender is m (masculine) or f (feminine).')
      else if (!article) add('nounGender', `Write the article in ${where}: la pomme, l’école.`)
      else if (shown && shown !== nounGender) add('nounGender', `“${text.trim()}” is ${NOUN_GENDER_LABEL[shown]}: its nounGender is ${shown}.`)
    }
  }
  if (language === 'en') {
    const message = `English nouns have no gender: leave it out, and write ${where} without an article, like dog.`
    if (gender) add('gender', message)
    if (nounGender) add('nounGender', message)
  }
  return problems
}

/**
 * Why a word note's gender does not fit its Learning language, with the fix, or undefined: the
 * rules of a card's gender, with the article in `baseForm` (docs/languages.md, "Word notes").
 */
export function noteGenderProblem(note: { baseForm?: unknown; gender?: unknown; nounGender?: unknown }, language: LanguageCode): string | undefined {
  // Claude could send anything; what is not text is no gender here.
  const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)
  return genderProblems(text(note.baseForm) ?? '', { gender: text(note.gender), nounGender: text(note.nounGender) }, language, { note: true })[0]?.message
}

type ShownCard = Pick<Card, 'type' | 'german'> & Partial<Pick<Card, 'gender' | 'nounGender' | 'plural' | 'partOfSpeech'>>

/** A German plural-only noun such as "die Leute": a noun with a plural and no gender. Other languages have none. */
export function isPluralOnly(card: ShownCard, language: LanguageCode): boolean {
  return language === 'de' && card.type === 'word' && !card.gender && card.partOfSpeech === 'noun' && !!card.plural
}

/**
 * A card's word as a title. `article` is the text before the word, with its space ("der ", "le ",
 * "l'"); `colour` is the gender colour, French masculine taking der's and feminine die's; `gender`
 * is named where the article hides it (l', les).
 */
export interface CardTitle {
  article?: string
  word: string
  colour?: Gender
  gender?: NounGender
}

export function cardTitle(card: ShownCard, language: LanguageCode): CardTitle {
  if (card.type === 'cloze') return { word: stripCloze(card.german) }
  if (card.type !== 'word') return { word: card.german }
  if (language === 'de') {
    if (isPluralOnly(card, language)) return { word: card.plural! }
    return card.gender ? { article: `${card.gender} `, word: card.german, colour: card.gender } : { word: card.german }
  }
  if (language === 'fr' && card.nounGender) {
    const split = frenchArticle(card.german)
    const colour = colourOf(card, language)!
    if (!split) return { word: card.german, colour }
    return genderOfArticle(split.article) ? { ...split, colour } : { ...split, colour, gender: card.nounGender }
  }
  return { word: card.german }
}

/** A card's word or sentence as one text, to show, speak or search: "der Hund", "le chien", "die Leute". */
export function cardText(card: ShownCard, language: LanguageCode): string {
  const { article = '', word } = cardTitle(card, language)
  return article + word
}

type DetailCard = ShownCard & Pick<Card, 'english'> & Partial<Pick<Card, 'verbForms' | 'conjugation' | 'feminine'>>

/** "noun, masculine": what a word card is, with its gender; "verb"; "sentence". */
export function kindLine(card: DetailCard, language: LanguageCode): string {
  const gender = language === 'de' ? card.gender && GENDER_LABEL[card.gender] : language === 'fr' ? card.nounGender && NOUN_GENDER_LABEL[card.nounGender] : undefined
  return [wordKind(card), card.type === 'word' && gender].filter(Boolean).join(', ')
}

/**
 * The forms a card holds, labelled, for its details: plural, feminine, verb forms, and with
 * `tenses` each tense of its language ("Passé composé"). A German plural-only noun shows its plural
 * as its word, so not here.
 */
export function cardForms(card: DetailCard, language: LanguageCode, { tenses }: { tenses: boolean }): [string, string][] {
  if (card.type !== 'word') return []
  const rows: [string, string | undefined][] = [
    ['Plural', isPluralOnly(card, language) ? undefined : card.plural],
    ['Feminine', card.feminine],
    ['Verb forms', card.verbForms],
    ...(tenses ? tensesOf(language).map((t): [string, string | undefined] => [tenseName(language, t), card.conjugation?.[t]]) : []),
  ]
  return rows.filter((row): row is [string, string] => !!row[1]?.trim())
}

/** Examples the card editors show as placeholders and hints, in each Learning language. */
export interface CardExamples {
  meaning: string
  word: string
  sentence: string
  sentenceMeaning: string
  cloze: string
  plural: string
  feminine: string
  verbForms: string
  tenses: Partial<Record<Tense, string>>
  /** What typing an article does, under the word. */
  wordHint: string
}

const EXAMPLES: Record<LanguageCode, CardExamples> = {
  de: {
    meaning: 'dog',
    word: 'Hund',
    sentence: 'Der Hund spielt im Garten.',
    sentenceMeaning: 'The dog is playing in the garden.',
    cloze: 'Der Hund {{spielt}} im Garten.',
    plural: 'die Hunde',
    feminine: '',
    verbForms: 'gehen – ging – gegangen',
    tenses: {
      present: 'gehe, gehst, geht, gehen, geht, gehen',
      past: 'ging, gingst, ging, gingen, gingt, gingen',
      perfect: 'bin gegangen, bist gegangen, ist gegangen, …',
    },
    wordHint: 'Typing “der Hund” sets the gender for you.',
  },
  fr: {
    meaning: 'dog',
    word: 'le chien',
    sentence: 'Le chien joue dans le jardin.',
    sentenceMeaning: 'The dog is playing in the garden.',
    cloze: 'Le chien {{joue}} dans le jardin.',
    plural: 'les chevaux',
    feminine: 'belle',
    verbForms: 'aller – va – est allé',
    tenses: {
      present: 'vais, vas, va, allons, allez, vont',
      perfect: 'suis allé/suis allée, es allé/es allée, …',
      past: 'allais, allais, allait, allions, alliez, allaient',
      future: 'irai, iras, ira, irons, irez, iront',
    },
    wordHint: 'Write a noun with its article: le chien, l’école. Le and la set the gender for you.',
  },
  en: {
    meaning: 'كلب',
    word: 'dog',
    sentence: 'The dog is playing in the garden.',
    sentenceMeaning: 'الكلب يلعب في الحديقة.',
    cloze: 'The dog {{is playing}} in the garden.',
    plural: 'children',
    feminine: '',
    verbForms: 'go – went – gone',
    tenses: {},
    wordHint: 'A noun without the, a verb without to: dog, go.',
  },
}

export function cardExamples(language: LanguageCode): CardExamples {
  return EXAMPLES[language]
}

/* ---------------------------------------------------------- Word notes ---- */

/** The gender colour of a card in a story: der/die/das in German, French masculine in der's and feminine in die's. */
export function colourOf(card: Partial<Pick<Card, 'gender' | 'nounGender'>>, language: LanguageCode): Gender | undefined {
  if (language === 'de') return card.gender
  if (language === 'fr' && card.nounGender) return card.nounGender === 'm' ? 'der' : 'die'
  return undefined
}

/**
 * The colour of a word in a story: the one every card behind it agrees on, from the cards and not
 * the notes; none when they disagree or are not nouns.
 */
export function wordColour(cardIds: string[], cardOf: (id: string) => Partial<Pick<Card, 'gender' | 'nounGender'>> | undefined, language: LanguageCode): Gender | undefined {
  const colours = new Set(cardIds.map((id) => {
    const card = cardOf(id)
    return card && colourOf(card, language)
  }))
  return colours.size === 1 ? [...colours][0] : undefined
}

type NoteFields = { baseForm: string; partOfSpeech: string; gender?: Gender; nounGender?: NounGender }

/** "noun, feminine": a word note's part of speech with its gender written out, never by colour alone. */
export function noteKindLine(note: NoteFields, language: LanguageCode): string {
  const gender = language === 'de' ? note.gender && GENDER_LABEL[note.gender] : language === 'fr' ? note.nounGender && NOUN_GENDER_LABEL[note.nounGender] : undefined
  return [note.partOfSpeech, gender].filter(Boolean).join(', ')
}

/** The Kind a note's part of speech names, by its first word: "verb (passé composé)" is a Verb, "adverb" Other. */
export function kindOfNote(partOfSpeech: string): Kind {
  const first = partOfSpeech.trim().toLowerCase().split(/[^a-z]+/)[0]
  return first === 'noun' || first === 'verb' || first === 'adjective' ? first : 'other'
}

/** A note's dictionary form as shown: with its article in German ("der Apfel"); French writes it in baseForm already. */
export function noteBaseForm({ baseForm, gender }: Pick<NoteFields, 'baseForm' | 'gender'>): string {
  return gender ? `${gender} ${baseForm}` : baseForm
}

/**
 * The base form to show beside a note's word, or undefined when the word is it: "verb · go" on
 * "went". A French noun always shows it, because it holds the article.
 */
export function shownBaseForm(note: NoteFields, word: string, language: LanguageCode): string | undefined {
  const frenchNoun = language === 'fr' && (!!note.nounGender || kindOfNote(note.partOfSpeech) === 'noun')
  return frenchNoun || lookupKey(note.baseForm) !== lookupKey(word) ? noteBaseForm(note) : undefined
}

/**
 * What Add to a deck fills in from a note, once the word to save is `german` (the base form as shown,
 * maybe edited): the gender of a French noun when the word is still its base form, and the Kind.
 * German moves "der Apfel" to its gender when the card is saved.
 */
export function cardFromNote(note: NoteFields, german: string): Pick<Card, 'german'> & Partial<Pick<Card, 'nounGender' | 'partOfSpeech'>> {
  const kind = kindOfNote(note.partOfSpeech)
  return {
    german,
    nounGender: german.trim() === note.baseForm.trim() ? note.nounGender : undefined,
    partOfSpeech: kind === 'other' ? note.partOfSpeech : kind,
  }
}
