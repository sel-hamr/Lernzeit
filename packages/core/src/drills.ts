import type { Card, DrillKind, DrillStat, Tense, TopicDrill } from './types'
import { bestCheck, checkAnswer, diffChars, type CheckResult } from './answer'
import { formsOf, isImpersonal, PERSONS, type Person } from './conjugation'
import { splitArticle } from './german'
import type { LanguageCode } from './languages'
import { cardTitle, personNames, tenseName, tensesOf } from './wordCards'
import { wordsOf } from './textWords'

/*
 * Questions about your own cards, for grammar practice: the gender, plural
 * and conjugation written on them. Each card keeps a score per drill, and
 * the words you get wrong come first.
 */

/** How many cards a round asks when a topic has no exercises of its own. */
export const ROUND_SIZE = 15
/** A wrong answer comes back after this many other questions. */
export const RETRY_GAP = 3
/** How often a word comes back in one round. */
export const MAX_RETRIES = 2

export const PERSON_LABEL: Record<Person, string> = {
  ich: 'ich',
  du: 'du',
  er: 'er/sie/es',
  wir: 'wir',
  ihr: 'ihr',
  sie: 'sie (they)',
}

export const TENSE_LABEL: Record<Tense, string> = {
  present: 'Present',
  past: 'Past',
  perfect: 'Perfect',
  future: 'Future',
}

/** Pronouns you may type before a verb form: "du fährst" is as right as "fährst". */
const PRONOUNS: Record<Person, string[]> = {
  ich: ['ich'],
  du: ['du'],
  er: ['er', 'sie', 'es', 'man'],
  wir: ['wir'],
  ihr: ['ihr'],
  sie: ['sie'],
}

export type DrillQuestion =
  /** German answers der, die or das; French picks one of `choices`: "le · masculine", "la · feminine". */
  | { kind: 'gender'; cardId: string; answer: string; choices?: string[] }
  /** answer: "die Hunde", "les chevaux", "children" */
  | { kind: 'plural'; cardId: string; answer: string }
  /** answer: "belle" for "beau" */
  | { kind: 'feminine'; cardId: string; answer: string }
  /** `person` is the place in the tense line (ich … sie, je … ils/elles); English asks no person. */
  | { kind: 'verbs'; cardId: string; infinitive: string; person?: Person; tense: Tense; answers: string[]; impersonal: boolean }

/** The French gender drill's choices, for masculine and feminine. */
const FRENCH_GENDERS = { m: 'le · masculine', f: 'la · feminine' } as const

/** The tenses the verb drill asks in a language: German three, French four, English the past and the participle. */
export function drillTenses(language: LanguageCode): Tense[] {
  return language === 'en' ? ['past', 'perfect'] : tensesOf(language)
}

/** "Present", "Passé composé", "Past simple", "Past participle". */
export function drillTenseLabel(language: LanguageCode, tense: Tense): string {
  if (language === 'en') return tense === 'past' ? 'Past simple' : 'Past participle'
  return language === 'de' ? TENSE_LABEL[tense] : tenseName(language, tense)
}

/** The pronoun a verb question shows: "du", "es" for a weather verb, "nous", "il" for il pleut; none in English. */
export function personLabel(question: DrillQuestion, language: LanguageCode): string {
  if (question.kind !== 'verbs' || !question.person) return ''
  if (language === 'de') return question.impersonal ? 'es' : PERSON_LABEL[question.person]
  if (question.impersonal) return 'il'
  return personNames(language)[PERSONS.indexOf(question.person)] ?? ''
}

/** The word a gender question shows, without its article: "Hund", "école". */
export function genderPrompt(card: Card, language: LanguageCode): string {
  return cardTitle(card, language).word
}

/** The drills a grammar topic of a language can add, for the topic editor. */
export function drillOptions(language: LanguageCode): { value: string; label: string; drill?: TopicDrill }[] {
  const kinds: { value: string; label: string; drill: TopicDrill }[] =
    language === 'de'
      ? [
          { value: 'gender', label: 'der / die / das of my nouns', drill: { kind: 'gender' } },
          { value: 'plural', label: 'Plurals of my nouns', drill: { kind: 'plural' } },
        ]
      : language === 'fr'
        ? [
            { value: 'gender', label: 'le / la of my nouns', drill: { kind: 'gender' } },
            { value: 'plural', label: 'Irregular plurals of my nouns', drill: { kind: 'plural' } },
            { value: 'feminine', label: 'Feminines of my adjectives', drill: { kind: 'feminine' } },
          ]
        : [{ value: 'plural', label: 'Irregular plurals of my nouns', drill: { kind: 'plural' } }]
  const verbs = language === 'en' ? 'My verbs, past and participle' : 'My verbs, every tense'
  return [
    { value: '', label: 'No' },
    ...kinds,
    { value: 'verbs', label: verbs, drill: { kind: 'verbs' } },
    ...drillTenses(language).map((tense) => ({ value: `verbs:${tense}`, label: `My verbs, ${drillTenseLabel(language, tense).toLowerCase()}`, drill: { kind: 'verbs' as const, tense } })),
  ]
}


const PLURAL_RE = /^\p{L}+(?:[- ]\p{L}+)*$/u

/** "die Hunde" or "Hunde" → "die Hunde"; a dash or a note is no plural. */
function pluralAnswer(plural: string | undefined): string | undefined {
  const { gender, word } = splitArticle(plural ?? '')
  if ((gender && gender !== 'die') || !PLURAL_RE.test(word)) return undefined
  return `die ${word}`
}

/** "go – went – gone": the past and the participle an English verb card holds, each with its spellings. */
function englishPastForms(verbForms: string | undefined): Partial<Record<Tense, string[]>> {
  const [, past, participle] = (verbForms ?? '').split(/\s*[–—]\s*|\s+-\s+|\s*,\s*/)
  const spellings = (part: string | undefined) => part?.split('/').map((s) => s.trim()).filter(Boolean)
  return { past: spellings(past), perfect: spellings(participle) }
}

/**
 * Every question a drill can ask about a card of a Learning language; none when the card lacks the
 * field. `tense` keeps only that tense's verb forms. A French noun without nounGender is not asked
 * its gender, and French and English plurals are the irregular ones a card holds.
 */
export function drillQuestions(card: Card, kind: DrillKind, only?: Tense, language: LanguageCode = 'de'): DrillQuestion[] {
  if (card.type !== 'word') return []
  if (kind === 'gender') {
    if (language === 'fr') return card.nounGender ? [{ kind, cardId: card.id, answer: FRENCH_GENDERS[card.nounGender], choices: Object.values(FRENCH_GENDERS) }] : []
    return language === 'de' && card.gender ? [{ kind, cardId: card.id, answer: card.gender }] : []
  }
  if (kind === 'plural') {
    const answer = language === 'de' ? (card.gender ? pluralAnswer(card.plural) : undefined) : card.plural?.trim()
    return answer ? [{ kind, cardId: card.id, answer }] : []
  }
  if (kind === 'feminine') return language === 'fr' && card.feminine?.trim() ? [{ kind, cardId: card.id, answer: card.feminine.trim() }] : []
  if (language === 'en') {
    const forms = englishPastForms(card.verbForms)
    return drillTenses('en').flatMap((tense) => {
      const answers = forms[tense]
      return answers?.length && (!only || only === tense) ? [{ kind, cardId: card.id, infinitive: card.german, tense, answers, impersonal: false }] : []
    })
  }
  const { conjugation } = card
  if (!conjugation) return []
  const impersonal = isImpersonal(conjugation)
  const questions: DrillQuestion[] = []
  for (const tense of drillTenses(language)) {
    if (only && only !== tense) continue
    formsOf(conjugation[tense])?.forEach((answers, i) => {
      if (answers) questions.push({ kind, cardId: card.id, infinitive: card.german, person: PERSONS[i], tense, answers, impersonal })
    })
  }
  return questions
}

export function choose<T>(items: T[], random: () => number): T {
  return items[Math.min(items.length - 1, Math.floor(random() * items.length))]
}

/** A question about the card. For verbs a tense is picked first, so each tense comes up as often. */
export function pickQuestion(card: Card, kind: DrillKind, random: () => number = Math.random, only?: Tense, language: LanguageCode = 'de'): DrillQuestion | undefined {
  const questions = drillQuestions(card, kind, only, language)
  if (questions.length <= 1) return questions[0]
  const tenses = [...new Set(questions.map((q) => (q.kind === 'verbs' ? q.tense : undefined)))]
  const tense = choose(tenses, random)
  return choose(questions.filter((q) => q.kind === 'verbs' && q.tense === tense), random)
}

export function shuffle<T>(items: T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** How a word or an exercise has gone so far. */
export interface Progress {
  score: number
  lastAt: number
}

/**
 * Orders things to practise: the ones you get wrong first (highest score),
 * then ones not practised yet, in random order, then the rest, longest ago first.
 */
export function orderByNeed<T>(items: T[], progressOf: (item: T) => Progress | undefined, random: () => number = Math.random): T[] {
  const weak: T[] = []
  const fresh: T[] = []
  const known: T[] = []
  for (const item of items) {
    const progress = progressOf(item)
    if (!progress) fresh.push(item)
    else if (progress.score > 0) weak.push(item)
    else known.push(item)
  }
  const score = (item: T) => progressOf(item)?.score ?? 0
  const lastAt = (item: T) => progressOf(item)?.lastAt ?? 0
  weak.sort((a, b) => score(b) - score(a) || lastAt(a) - lastAt(b))
  known.sort((a, b) => lastAt(a) - lastAt(b))
  return [...weak, ...shuffle(fresh, random), ...known]
}

/** The cards for a round of a drill, ordered by need. `only` keeps verbs that have that tense. */
export function pickRound(
  cards: Card[],
  kind: DrillKind,
  stats: Map<string, DrillStat>,
  random: () => number = Math.random,
  size = ROUND_SIZE,
  only?: Tense,
  language: LanguageCode = 'de',
): Card[] {
  const fitting = cards.filter((card) => drillQuestions(card, kind, only, language).length)
  return orderByNeed(fitting, (card) => stats.get(card.id), random).slice(0, size)
}

/** Brings the question at `index` back RETRY_GAP questions later, or last when fewer are left. */
export function requeue<T extends { attempt: number }>(items: T[], index: number): T[] {
  const item = items[index]
  if (!item || item.attempt >= MAX_RETRIES) return items
  const at = Math.min(index + 1 + RETRY_GAP, items.length)
  return [...items.slice(0, at), { ...item, attempt: item.attempt + 1 }, ...items.slice(at)]
}

export interface DrillResult {
  correct: boolean
  /** For typed answers: the verdict and the letters that differ. */
  check?: CheckResult
}

/** A question asking a form of the word itself, its plural or its feminine, which the round shows after answering. */
export function asksWordForm(question: DrillQuestion | { kind: 'exercise' }): question is Extract<DrillQuestion, { kind: 'plural' | 'feminine' }> {
  return question.kind === 'plural' || question.kind === 'feminine'
}

/** "Plural?", "Feminine?": what a word-form question asks. */
export const WORD_FORM_ASK = { plural: 'Plural?', feminine: 'Feminine?' } as const

/** What may come before a French verb form: its pronoun, elided before a vowel. */
const FRENCH_PRONOUNS: Record<Person, string[]> = {
  ich: ['je', "j'"],
  du: ['tu'],
  er: ['il', 'elle', 'on'],
  wir: ['nous'],
  ihr: ['vous'],
  sie: ['ils', 'elles'],
}

/** A verb form typed with its pronoun, without it: "du fährst" → "fährst", "j'irai" → "irai". */
function withoutPronoun(answer: string, person: Person | undefined, language: LanguageCode): string {
  if (!person || language === 'en') return answer
  const pronouns = (language === 'fr' ? FRENCH_PRONOUNS : PRONOUNS)[person]
  const [first] = wordsOf(answer, language)
  if (!first || !pronouns.includes(first)) return answer
  const rest = answer.trim().slice(first.length).trim()
  return rest || answer
}

/** Checks an answer. ue for ü and lowercase are fine; a missing umlaut or accent is not, because that is what is drilled. */
export function checkDrill(question: DrillQuestion, answer: string, language: LanguageCode): DrillResult {
  if (question.kind === 'gender') return { correct: answer === question.answer }

  if (question.kind === 'feminine' || (question.kind === 'plural' && language !== 'de')) {
    // "les" is optional before a French plural (and is never a feminine).
    const bare = (text: string) => (language === 'fr' ? text.trim().replace(/^les\s+/i, '') : text)
    const check = checkAnswer(bare(answer), bare(question.answer), { language, exercise: true })
    return { correct: check.verdict !== 'wrong', check }
  }

  if (question.kind === 'plural') {
    const expected = splitArticle(question.answer).word
    const typed = splitArticle(answer)
    if (typed.gender && typed.gender !== 'die') {
      return { correct: false, check: { verdict: 'wrong', notes: ['The plural article is always die'], diff: diffChars(typed.word, expected) } }
    }
    const check = checkAnswer(typed.word, expected, { language, exercise: true })
    return { correct: check.verdict !== 'wrong', check }
  }

  // As typed, and without the pronoun before it: "nous allons" and "allons" are both right.
  const typed = [...new Set([answer, withoutPronoun(answer, question.person, language)])]
  const checks = question.answers.map((a) => bestCheck(typed.map((t) => checkAnswer(t, a, { language, exercise: true }))))
  const best = bestCheck(checks)
  // A wrong answer is shown against the spelling the drill shows.
  const check = best.verdict === 'wrong' ? checks[0] : best
  return { correct: check.verdict !== 'wrong', check }
}

/** The answer as said aloud: "die Hunde", "du fährst", "es regnet", "la", "nous allons", "went". */
export function spokenAnswer(question: DrillQuestion, language: LanguageCode = 'de'): string {
  if (question.kind === 'gender') return question.answer.split(' · ')[0]
  if (question.kind !== 'verbs') return question.answer
  if (language === 'de') {
    const pronoun = question.person === 'er' ? (question.impersonal ? 'es' : 'er') : question.person
    return `${pronoun} ${question.answers[0]}`
  }
  const pronoun = personLabel(question, language).split('/')[0]
  return pronoun ? `${pronoun} ${question.answers[0]}` : question.answers[0]
}

/** The score after one answer: wrong raises it by 2, right lowers it by 1, never below 0. */
export function scoreAfter(score: number, correct: boolean): number {
  return correct ? Math.max(0, score - 1) : score + 2
}

/** A card's stat after one answer. */
export function nextStat(previous: DrillStat | undefined, cardId: string, drill: DrillKind, correct: boolean, now: number): DrillStat {
  const score = previous?.score ?? 0
  return {
    id: `${cardId}:${drill}`,
    cardId,
    drill,
    right: (previous?.right ?? 0) + (correct ? 1 : 0),
    wrong: (previous?.wrong ?? 0) + (correct ? 0 : 1),
    score: scoreAfter(score, correct),
    lastAt: now,
  }
}

/** What a drill asks about in a topic's "From your cards", and what to add when no card fits. */
export function drillAbout(kind: DrillKind, language: LanguageCode): { unit: string; none: string } {
  if (kind === 'gender') {
    return language === 'fr'
      ? { unit: 'noun', none: 'None of your nouns has its gender yet. Pick masculine or feminine in the card editor.' }
      : { unit: 'noun', none: 'None of your cards has a gender yet. Add nouns with der, die or das.' }
  }
  if (kind === 'plural') {
    const example = language === 'de' ? '"die Hunde"' : language === 'fr' ? '"les chevaux"' : '"children"'
    return { unit: 'noun', none: `None of your nouns has ${language === 'de' ? 'a' : 'an irregular'} plural yet. Add it in the card editor, such as ${example}.` }
  }
  if (kind === 'feminine') return { unit: 'adjective', none: 'None of your adjectives has its feminine yet. Add it in the card editor, such as "belle" for "beau".' }
  return language === 'en'
    ? { unit: 'verb', none: 'None of your verbs has its forms yet. Add them in the card editor, such as "go – went – gone".' }
    : { unit: 'verb', none: 'None of your verbs has its conjugation yet. Add it in the card editor.' }
}

/** The hint in the answer field of a typed drill question. */
export function drillPlaceholder(question: DrillQuestion, language: LanguageCode): string {
  if (question.kind === 'plural') return language === 'de' ? 'die …' : language === 'fr' ? 'les …' : 'Type the plural…'
  if (question.kind === 'feminine') return 'Type the feminine…'
  return 'Type the verb form…'
}

