/**
 * Typed-answer checking, by the rules of the answer's language (docs/languages.md, "Checking
 * answers"). An answer is right (`exact`), a Slip (`close`: counts as right, with a note) or
 * wrong. Slips are small things such as case, ue for ü or a missing accent; the exact spelling is
 * always reported.
 */
import { parseCloze, stripCloze } from './german'
import { learningLanguage, type LanguageCode } from './languages'
import type { Card, Direction } from './types'
import { cardText } from './wordCards'

export type Verdict = 'exact' | 'close' | 'wrong'

export interface CheckResult {
  verdict: Verdict
  /** Why a "close" answer was not exact, for a short hint. */
  notes: string[]
  /** Letter-by-letter comparison of what was typed against the answer. */
  diff: DiffPart[]
}

export type DiffPart = { text: string; kind: 'ok' | 'wrong' | 'missing' | 'extra' }

/** The language an answer is written in: a Learning language, or `ar` for an Arabic meaning. */
export type AnswerLanguage = LanguageCode | 'ar'

/** Articles a wrong one of is a mistake and a missing one a Slip. English articles are never a Slip. */
const ARTICLES: Record<AnswerLanguage, Set<string>> = {
  de: new Set(['der', 'die', 'das']),
  fr: new Set(['le', 'la', 'les', "l'", 'un', 'une', 'des']),
  en: new Set(),
  ar: new Set(),
}

function tidy(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/** Drops punctuation that never changes meaning for this purpose. */
function stripPunct(s: string): string {
  return s.replace(/[.,!?;:"„“”«»()¿¡،؟؛]/g, '').replace(/\s+/g, ' ').trim()
}

function transliterate(s: string): string {
  return s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
}

function dropUmlauts(s: string): string {
  return s.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss')
}

/** Letters without their accents and marks: é -> e, ñ -> n. */
function dropMarks(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC')
}

/** ae/oe/ue typed for an umlaut, folded down to plain vowels. German only: "blu" is not "blue". */
function foldTyped(s: string): string {
  return dropUmlauts(s).replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u')
}

/** The French ligatures written out: sœur -> soeur. */
const unligature = (s: string) => s.replace(/œ/g, 'oe').replace(/æ/g, 'ae')

function splitLeadingArticle(s: string, language: AnswerLanguage): { article?: string; rest: string } {
  const articles = ARTICLES[language]
  const elided = /^(l')\s*(\S.*)$/i.exec(s)
  if (elided && articles.has("l'")) return { article: "l'", rest: elided[2] }
  const [first, ...rest] = s.split(' ')
  if (rest.length && articles.has(first.toLowerCase())) return { article: first.toLowerCase(), rest: rest.join(' ') }
  return { rest: s }
}

/* ------------------------------------------------------------- English ---- */

/** Contractions and what they stand for: "don't" and "do not" are the same answer. */
const CONTRACTIONS: Record<string, string> = {
  "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are',
  "he's": 'he is', "she's": 'she is', "it's": 'it is', "that's": 'that is', "there's": 'there is',
  "what's": 'what is', "where's": 'where is', "who's": 'who is', "here's": 'here is', "let's": 'let us',
  "i've": 'i have', "you've": 'you have', "we've": 'we have', "they've": 'they have',
  "i'll": 'i will', "you'll": 'you will', "he'll": 'he will', "she'll": 'she will', "it'll": 'it will', "we'll": 'we will', "they'll": 'they will',
  "i'd": 'i would', "you'd": 'you would', "he'd": 'he would', "she'd": 'she would', "we'd": 'we would', "they'd": 'they would',
  "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "isn't": 'is not', "aren't": 'are not',
  "wasn't": 'was not', "weren't": 'were not', "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not',
  "won't": 'will not', "can't": 'cannot', "couldn't": 'could not', "shouldn't": 'should not', "wouldn't": 'would not',
  "mustn't": 'must not', "needn't": 'need not',
}

/**
 * British spellings and their American ones, as the start of a word, so that their forms follow:
 * "organis" covers organise, organised and organisation. Spelling only: "flat" is not "apartment".
 */
const BRITISH_STEMS: [string, string][] = [
  ['colour', 'color'], ['favour', 'favor'], ['flavour', 'flavor'], ['neighbour', 'neighbor'], ['honour', 'honor'],
  ['behaviour', 'behavior'], ['labour', 'labor'], ['harbour', 'harbor'], ['humour', 'humor'], ['rumour', 'rumor'],
  ['organis', 'organiz'], ['realis', 'realiz'], ['recognis', 'recogniz'], ['apologis', 'apologiz'], ['memoris', 'memoriz'],
  ['finalis', 'finaliz'], ['criticis', 'criticiz'], ['summaris', 'summariz'], ['analys', 'analyz'], ['paralys', 'paralyz'],
  ['centre', 'center'], ['theatre', 'theater'], ['metre', 'meter'], ['litre', 'liter'], ['fibre', 'fiber'],
  ['travell', 'travel'], ['cancell', 'cancel'], ['modell', 'model'], ['labell', 'label'], ['jewellery', 'jewelry'],
  ['defence', 'defense'], ['offence', 'offense'], ['licence', 'license'], ['catalogue', 'catalog'], ['dialogue', 'dialog'],
  ['grey', 'gray'], ['programme', 'program'], ['cheque', 'check'], ['pyjamas', 'pajamas'], ['aluminium', 'aluminum'],
  ['mum', 'mom'], ['cosy', 'cozy'], ['plough', 'plow'], ['sceptic', 'skeptic'], ['enrol', 'enroll'], ['fulfil', 'fulfill'],
]

/** One English word as the other spelling of it: contractions written out, American spelling. */
function englishWord(word: string): string {
  const lower = word.toLowerCase()
  const capital = word !== lower
  const fix = (text: string) => (capital ? text[0].toUpperCase() + text.slice(1) : text)
  if (CONTRACTIONS[lower]) return fix(CONTRACTIONS[lower])
  // "enroll" starts with "enrol" but is already American.
  const stem = BRITISH_STEMS.find(([british, american]) => lower.startsWith(british) && !(american.startsWith(british) && lower.startsWith(american)))
  if (stem) return fix(stem[1] + lower.slice(stem[0].length))
  return word
}

/** An English answer as one spelling: "It's my favourite colour" -> "It is my favorite color". */
const englishForm = (s: string) => s.split(' ').map(englishWord).join(' ')

/** What may come before an English word and still be the same answer: the dog, to go. */
const ENGLISH_LEAD = /^(?:the|an|a|to)\s+/i

/** Drops "the", "a", "an" or "to" from what was typed, unless the answer starts with it too: "few" is not "a few". */
function dropEnglishLead(typed: string, answer: string): string {
  const lead = ENGLISH_LEAD.exec(typed)?.[0]
  return lead && !answer.toLowerCase().startsWith(lead.toLowerCase()) ? typed.slice(lead.length) : typed
}

/* -------------------------------------------------------------- Arabic ---- */

/** An Arabic meaning without what its spelling may leave out: vowel marks, hamza, ال. */
function arabicForm(s: string): string {
  return s
    .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .split(' ')
    .map((word) => (word.startsWith('ال') && word.length > 3 ? word.slice(2) : word))
    .join(' ')
}

/* ------------------------------------------------------------ Checking ---- */

export interface CheckOptions {
  /** The language of the answer. German when none is given. */
  language?: AnswerLanguage
  /**
   * A grammar exercise or drill: what it tests must be exact. A missing umlaut, accent or English
   * apostrophe is wrong, and so is an English article too many or missing. Flashcards take them.
   */
  exercise?: boolean
}

export function checkAnswer(typed: string, expected: string, { language = 'de', exercise = false }: CheckOptions = {}): CheckResult {
  const input = tidy(typed)
  const target = tidy(expected)
  const diff = diffChars(input, target)

  if (!input) return { verdict: 'wrong', notes: [], diff }
  if (stripPunct(input) === stripPunct(target)) return { verdict: 'exact', notes: [], diff }

  const notes: string[] = []
  let a = stripPunct(input)
  let b = stripPunct(target)

  // As typed, before English contractions are written out: "dont" is a Slip for "don't".
  const [typedText, answerText] = [a.toLowerCase(), b.toLowerCase()]
  if (language === 'en') {
    // "do not" for "don't", "color" for "colour", and on a card "the dog" for "dog", are right.
    a = englishForm(exercise ? a : dropEnglishLead(a, b))
    b = englishForm(b)
    if (a === b) return { verdict: 'exact', notes: [], diff }
  }
  if (language === 'ar' && arabicForm(a) === arabicForm(b)) return { verdict: 'exact', notes: [], diff }

  // Articles: a wrong article is a real mistake, a missing one is a slip.
  const ia = splitLeadingArticle(a, language)
  const ib = splitLeadingArticle(b, language)
  if (ib.article) {
    if (ia.article && ia.article !== ib.article) {
      return { verdict: 'wrong', notes: [`The article is "${ib.article}"`], diff }
    }
    if (!ia.article) notes.push(`Remember the article: ${ib.article}`)
    a = ia.rest
    b = ib.rest
  }

  if (a === b) return { verdict: 'close', notes, diff }

  const al = a.toLowerCase()
  const bl = b.toLowerCase()
  if (al === bl) return { verdict: 'close', notes: [...notes, 'Check the capital letters'], diff }

  if (language === 'de') {
    if (transliterate(al) === transliterate(bl)) {
      return { verdict: 'close', notes: [...notes, 'Write umlauts as ä, ö, ü and ß'], diff }
    }
    if (foldTyped(al) === foldTyped(bl)) {
      return { verdict: exercise ? 'wrong' : 'close', notes: [...notes, 'Watch the umlauts'], diff }
    }
  }
  if (language === 'fr' && bl.includes('œ') && unligature(al) === unligature(bl)) {
    return { verdict: 'close', notes: [...notes, `Write œ: ${b}`], diff }
  }
  if (language === 'en' && answerText.includes("'") && typedText.replace(/'/g, '') === answerText.replace(/'/g, '')) {
    return { verdict: exercise ? 'wrong' : 'close', notes: [...notes, 'Watch the apostrophe'], diff }
  }
  if (language !== 'ar' && dropMarks(unligature(al)) === dropMarks(unligature(bl))) {
    return { verdict: exercise ? 'wrong' : 'close', notes: [...notes, 'Watch the accents'], diff }
  }

  return { verdict: 'wrong', notes: [], diff }
}

const RANK: Record<Verdict, number> = { exact: 0, close: 1, wrong: 2 }

/** The best of several checks of one answer against each right one. */
export function bestCheck(checks: CheckResult[]): CheckResult {
  return checks.reduce((x, y) => (RANK[y.verdict] < RANK[x.verdict] ? y : x))
}

/** What separates two meanings of one card: "to go, to walk", "دكان؛ متجر". */
const MEANING_SEPARATOR = /[,;/،؛]/

/**
 * A meaning typed for a card: any one of its meanings counts, by the rules of the Meaning language.
 * An English meaning may be typed with or without "to" or "the" ("go" for "to go"). The letters are
 * shown against the whole meaning.
 */
export function checkMeaning(typed: string, meaning: string, language: AnswerLanguage): CheckResult {
  const bare = (s: string) => (language === 'en' ? s.trim().replace(ENGLISH_LEAD, '') : s)
  // A hint in brackets helps to tell two cards apart, so it may be left out: "you" for "you (informal)".
  const plain = meaning.replace(/\s*\([^()]*\)/g, '')
  const options = [...meaning.split(MEANING_SEPARATOR), plain, ...plain.split(MEANING_SEPARATOR)].map((s) => s.trim()).filter(Boolean)
  const best = bestCheck([meaning, ...options].map((o) => checkAnswer(bare(typed), bare(o), { language })))
  return { ...best, diff: diffChars(tidy(typed), tidy(meaning)) }
}

/**
 * Levenshtein alignment of typed text against the answer, merged into runs.
 * "wrong" = typed letter that should be another, "missing" = a letter of the
 * answer that was not typed, "extra" = typed letter that should not be there.
 */
export function diffChars(typed: string, expected: string): DiffPart[] {
  const a = [...typed]
  const b = [...expected]
  const n = a.length
  const m = b.length
  const eq = (x: string, y: string) => x.toLowerCase() === y.toLowerCase()
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = 0; i <= n; i++) dp[i][0] = i
  for (let j = 0; j <= m; j++) dp[0][j] = j
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j - 1] + (eq(a[i - 1], b[j - 1]) ? 0 : 1),
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
      )
    }
  }

  const parts: DiffPart[] = []
  const push = (text: string, kind: DiffPart['kind']) => {
    const last = parts[parts.length - 1]
    if (last && last.kind === kind) last.text = text + last.text
    else parts.push({ text, kind })
  }

  let i = n
  let j = m
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + (eq(a[i - 1], b[j - 1]) ? 0 : 1)) {
      push(a[i - 1], eq(a[i - 1], b[j - 1]) ? 'ok' : 'wrong')
      i--
      j--
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      push(a[i - 1], 'extra')
      i--
    } else {
      push(b[j - 1], 'missing')
      j--
    }
  }
  return parts.reverse()
}

/* ---------------------------------------------------------- Flashcards ---- */

/** What a flashcard asks to be typed, and whether it is in the Learning language or the meaning. */
export interface CardAnswer {
  text: string
  /** False for the Meaning language. */
  inLearningLanguage: boolean
}

/** The answer a card's review asks for: its word (listening and pictures too), its meaning, or its cloze gap. */
export function expectedAnswer(card: Pick<Card, 'type' | 'german' | 'english' | 'gender' | 'nounGender' | 'plural' | 'partOfSpeech'>, direction: Direction, listening: boolean, language: LanguageCode): CardAnswer {
  if (listening) return { text: cardText(card, language), inLearningLanguage: true }
  if (direction === 'deToEn') return { text: card.english, inLearningLanguage: false }
  if (direction === 'cloze') return { text: parseCloze(card.german)?.answer ?? stripCloze(card.german), inLearningLanguage: true }
  return { text: cardText(card, language), inLearningLanguage: true }
}

/** Checks what was typed on a flashcard, by the rules of the language it is in. */
export function checkCardAnswer(typed: string, expected: CardAnswer, language: LanguageCode): CheckResult {
  if (expected.inLearningLanguage) return checkAnswer(typed, expected.text, { language })
  return checkMeaning(typed, expected.text, learningLanguage(language).meaning.code)
}
