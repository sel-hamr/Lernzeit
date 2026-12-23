/*
 * The three Learning languages (docs/languages.md), and which records belong to which. The web app,
 * the phone app and the Worker all read them from here.
 */
import { count } from './text'

export type LanguageCode = 'de' | 'fr' | 'en'

/** A language you learn with Lernzeit, and the one language its meanings are written in. */
export interface LearningLanguage {
  code: LanguageCode
  /** "German", as the labels say it. */
  name: string
  /** "de-DE", for the voice and the `lang` attribute. */
  speech: string
  /** Its Meaning language. "Arabic" is Modern Standard Arabic. */
  meaning: { code: 'en' | 'ar'; name: string }
  /** The letters a keyboard may not have, offered as buttons where an answer is typed. */
  letters: readonly string[]
  /** A sentence to try its voice with in Settings. */
  sample: string
}

const ENGLISH = { code: 'en', name: 'English' } as const

/** In the order of the tabs. */
export const LEARNING_LANGUAGES: readonly LearningLanguage[] = [
  { code: 'de', name: 'German', speech: 'de-DE', meaning: ENGLISH, letters: ['ä', 'ö', 'ü', 'ß'], sample: 'Der Hund spielt im Garten.' },
  { code: 'fr', name: 'French', speech: 'fr-FR', meaning: ENGLISH, letters: ['é', 'è', 'ê', 'ë', 'à', 'â', 'ç', 'î', 'ï', 'ô', 'ù', 'û', 'œ'], sample: 'Le chien joue dans le jardin.' },
  { code: 'en', name: 'English', speech: 'en-US', meaning: { code: 'ar', name: 'Arabic' }, letters: [], sample: 'The dog is playing in the garden.' },
]

/** The codes, in the order of the tabs, as a list a schema can take. */
export const LANGUAGE_CODES = LEARNING_LANGUAGES.map((l) => l.code) as [LanguageCode, ...LanguageCode[]]

/** Whether a value, as an app or Claude may send it, is a Learning language's code. */
export function isLanguageCode(value: unknown): value is LanguageCode {
  return LANGUAGE_CODES.some((code) => code === value)
}

/** "de (German), fr (French) or en (English)", for messages that ask for a code. */
export const LANGUAGE_CODE_LIST = LEARNING_LANGUAGES.map((l) => `${l.code} (${l.name})`)
  .join(', ')
  .replace(/, ([^,]*)$/, ' or $1')

/** "a German", "an English": a language's name after the article it takes. */
export function aName(name: string): string {
  return `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`
}

/** How the texts given to Claude ask for Arabic explanations, of English material: never a dialect, such as Darija. */
export const ARABIC_FOR_CLAUDE = 'simple Modern Standard Arabic, not a dialect, with English words in bold'

/** How the texts given to Claude name a language's Meaning language: "English", or the Arabic of ARABIC_FOR_CLAUDE. */
export function meaningForClaude(code: LanguageCode): string {
  const { meaning } = learningLanguage(code)
  return meaning.code === 'ar' ? ARABIC_FOR_CLAUDE : meaning.name
}

/** What records from before there were several languages are, and what a User learns until they switch. */
const DEFAULT_LANGUAGE: LanguageCode = 'de'

export function learningLanguage(code: LanguageCode): LearningLanguage {
  return LEARNING_LANGUAGES.find((l) => l.code === code)!
}

/** The current Learning language from its saved record (`kv/learningLanguage`). */
export function readLanguageCode(value: unknown): LanguageCode {
  return LEARNING_LANGUAGES.find((l) => l.code === value)?.code ?? DEFAULT_LANGUAGE
}

/** A record's Learning language: German when it stores none. Those records are never rewritten. */
export function languageOf(record: { language?: LanguageCode } | undefined): LanguageCode {
  return record?.language ?? DEFAULT_LANGUAGE
}

/** The records of one language. */
export function inLanguage<T extends { language?: LanguageCode }>(records: T[], code: LanguageCode): T[] {
  return records.filter((r) => languageOf(r) === code)
}

/** The cards of one language, or their reviews: a card takes its Deck's, and German once the Deck is gone. */
export function inDecksOf<T extends { deckId: string }>(rows: T[], decks: { id: string; language?: LanguageCode }[], code: LanguageCode): T[] {
  const byId = new Map(decks.map((d) => [d.id, languageOf(d)]))
  return rows.filter((r) => (byId.get(r.deckId) ?? DEFAULT_LANGUAGE) === code)
}

/** Why a card may not move from one Deck to another, or undefined when it may. `from` is undefined once that Deck is gone. */
export function crossLanguageMove(from: { language?: LanguageCode } | undefined, to: { name: string; language?: LanguageCode }): string | undefined {
  const [card, deck] = [languageOf(from), languageOf(to)]
  if (card === deck) return undefined
  return `Cards move only between decks of the same language: "${to.name}" is ${learningLanguage(deck).name}, and the card is ${learningLanguage(card).name}.`
}

type InLanguage = { language?: LanguageCode }

/** The Library's records of each kind that is in a Learning language. */
export interface LibraryMaterial {
  decks: (InLanguage & { id: string })[]
  cards: { deckId: string }[]
  stories?: InLanguage[]
  questions?: InLanguage[]
  grammarTopics?: InLanguage[]
}

/** How much of each kind the Library has in one language, and whether it has any at all. */
export function countMaterial({ decks, cards, stories = [], questions = [], grammarTopics = [] }: LibraryMaterial, code: LanguageCode) {
  const counts = {
    decks: inLanguage(decks, code).length,
    cards: inDecksOf(cards, decks, code).length,
    stories: inLanguage(stories, code).length,
    questions: inLanguage(questions, code).length,
    grammarTopics: inLanguage(grammarTopics, code).length,
  }
  return { ...counts, any: Object.values(counts).some((n) => n > 0) }
}

/**
 * What the Library has in one language, for choosing it: "898 cards, 107 stories". Without either
 * it names what else there is, and "No material yet" for an empty language.
 */
export function materialLine(library: LibraryMaterial, code: LanguageCode): string {
  const { cards, stories, questions, grammarTopics } = countMaterial(library, code)
  const parts = [...(cards ? [count(cards, 'card')] : []), ...(stories ? [count(stories, 'story', 'stories')] : [])]
  if (!parts.length) {
    if (questions) parts.push(count(questions, 'question'))
    if (grammarTopics) parts.push(count(grammarTopics, 'grammar topic'))
  }
  return parts.join(', ') || 'No material yet'
}
