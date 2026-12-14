/*
 * The rules a Sentence's words follow, for the tools that save Sentences and the apps that show
 * them (docs/sentences.md): which words a Sentence has, and how its word notes cover them.
 */
import { lookupKey } from './reader'
import type { SentenceWord } from './types'

/**
 * Letters with their marks, joined by a hyphen or an apostrophe: "E-Mail" and "geht's" are one
 * word each. Punctuation and numbers written in digits are not words.
 */
const WORD_RE = /[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*/gu

/**
 * What two Sentences with the same German share: the text trimmed, its spaces collapsed, in lower
 * case and without the final punctuation. A User has at most one Sentence per key.
 */
export function sentenceKey(german: string): string {
  return lookupKey(german.trim().replace(/\s+/g, ' ')).replace(/[\s.!?…]+$/u, '')
}

/** A word of a Sentence: as written, where it starts, and the key it is compared by. */
export interface SentenceToken {
  text: string
  start: number
  key: string
}

/** The words of a Sentence, in order, one per occurrence. */
export function sentenceWords(german: string): SentenceToken[] {
  return [...german.matchAll(WORD_RE)].map((match) => ({ text: match[0], start: match.index, key: lookupKey(match[0]) }))
}

/**
 * Lays the notes over the words in order. Each note takes the next word no earlier note covered,
 * when its `word` is that word (ignoring case), and then the first later free word for each of its
 * `alsoTap`. Stops at the first note that does not fit.
 */
function placeNotes<W extends Pick<SentenceWord, 'word' | 'alsoTap'>>(german: string, words: W[]) {
  const tokens = sentenceWords(german)
  const covered: (W | undefined)[] = tokens.map(() => undefined)
  let next = 0
  for (const [n, note] of words.entries()) {
    while (next < tokens.length && covered[next]) next++
    if (next >= tokens.length || tokens[next].key !== lookupKey(note.word.trim())) return { tokens, covered, stuck: { note: n, word: next } }
    covered[next] = note
    for (const extra of note.alsoTap ?? []) {
      const at = tokens.findIndex((token, i) => i > next && !covered[i] && token.key === lookupKey(extra.trim()))
      if (at === -1) return { tokens, covered, stuck: { note: n, word: next, alsoTap: extra } }
      covered[at] = note
    }
  }
  return { tokens, covered, stuck: undefined }
}

/**
 * What is wrong with how the notes cover the Sentence's words, in words Claude can act on, or
 * undefined when every word has exactly its note: one per word, in sentence order, one per
 * occurrence, a separable verb's other part taken by `alsoTap`.
 */
export function wordNotesProblem(german: string, words: Pick<SentenceWord, 'word' | 'alsoTap'>[]): string | undefined {
  const { tokens, covered, stuck } = placeNotes(german, words)
  const order = 'Write one note per word, in sentence order, one per occurrence.'
  if (stuck) {
    const note = words[stuck.note]
    if (stuck.alsoTap !== undefined) return `the alsoTap "${stuck.alsoTap}" of the note on "${note.word}" is not a later word of the sentence.`
    const word = tokens[stuck.word]
    if (!word) return `the note on "${note.word}" (note ${stuck.note + 1}) has no word of the sentence left to go to. ${order}`
    return `the word "${word.text}" (word ${stuck.word + 1}) has no note: note ${stuck.note + 1} is on "${note.word}". ${order}`
  }
  const missing = covered.findIndex((note) => !note)
  if (missing !== -1) return `the word "${tokens[missing].text}" (word ${missing + 1}) has no note. ${order}`
  return undefined
}
