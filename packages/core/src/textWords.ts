/*
 * The words of a text in each Learning language, and the forms a card stands for: what reader.ts
 * and readerForms.ts build on.
 */
import type { LanguageCode } from './languages'

/**
 * Letters with their marks (Arabic vowel signs), joined by a hyphen or an apostrophe: "Hund",
 * "E-Mail", "Straße", "geht's", "don't". French splits an elided word off (see `wordMatches`).
 */
export const WORD_RE = /[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*/gu
/** The French words that drop their vowel before another: l'école, j'aime, qu'il. Not aujourd'hui or quelqu'un. */
const FRENCH_ELISION_RE = /^((?:lorsqu|puisqu|quoiqu|jusqu|qu|[cdjlmnst])['’])(?=[\p{L}\p{M}])/iu
/**
 * The lowercase key words are looked up by. Umlauts and ß stay: schon is not schön. The curly
 * apostrophe is the straight one.
 */
export function lookupKey(text: string): string {
  return text.replace(/’/g, "'").toLocaleLowerCase('de-DE')
}

/**
 * The words of a text by the rules of its language, with their offsets: the one place stories and
 * Sentences split words. In French an elided word is its own word, with its apostrophe ("l'" +
 * "école"); in English a contraction or possessive is one word ("don't", "John's"); hyphenated
 * words are one word everywhere.
 */
export function wordMatches(text: string, language: LanguageCode = 'de'): { text: string; start: number }[] {
  const words: { text: string; start: number }[] = []
  for (const match of text.matchAll(WORD_RE)) {
    let [word, start] = [match[0], match.index]
    for (let elided = language === 'fr' ? FRENCH_ELISION_RE.exec(word) : null; elided; elided = FRENCH_ELISION_RE.exec(word)) {
      words.push({ text: elided[1], start })
      start += elided[1].length
      word = word.slice(elided[1].length)
    }
    words.push({ text: word, start })
  }
  return words
}

/** Lookup keys of every word in `text`. */
export function wordsOf(text: string, language: LanguageCode = 'de'): string[] {
  return wordMatches(text, language).map((w) => lookupKey(w.text))
}

/** Written on the card: the word, its plural, its verb forms. */
export const LISTED = 2
/** Built from a regular ending. */
export const INFLECTED = 1

export interface Form {
  /** Lookup keys, one per word: ["zu", "hause"] */
  words: string[]
  strength: number
}

/** "der / die / das (pl.)" -> ["der", "die", "das"] */
export function alternatives(text: string): string[] {
  return text
    .replace(/\([^)]*\)/g, ' ')
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Collects forms, keeping the strongest when one is added twice. */
export class FormSet {
  private readonly forms = new Map<string, Form>()

  add(words: string[], strength: number) {
    if (!words.length || words.some((w) => !w)) return
    const id = words.join(' ')
    const existing = this.forms.get(id)
    if (!existing || existing.strength < strength) this.forms.set(id, { words, strength })
  }

  addWord(word: string, strength: number) {
    this.add([word], strength)
  }

  list(): Form[] {
    return [...this.forms.values()]
  }
}


/**
 * Articles other languages write on the card: "le chien", "l'école", "el perro".
 * The text has the noun with any article, so the noun counts on its own too.
 */
const WRITTEN_ARTICLES = new Set(['le', 'la', 'les', "l'", 'un', 'une', 'el', 'los', 'las', 'unos', 'unas', 'the'])

/** The word without the article written before it: ["le", "chien"] -> ["chien"]. */
export function withoutArticle(words: string[]): string[] {
  return words.length > 1 && WRITTEN_ARTICLES.has(words[0]) ? words.slice(1) : words
}

