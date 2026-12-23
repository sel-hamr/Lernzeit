/*
 * The rules a Sentence's words follow, for the tools that save Sentences and the apps that show
 * them (docs/sentences.md): which words a Sentence has, and how its word notes cover them.
 */
import { learningLanguage, type LanguageCode } from './languages'
import { lookupKey, wordMatches } from './reader'
import { foldText } from './text'
import { dateKey, daysBetween } from './time'
import type { Sentence, SentenceStudy, SentenceWord } from './types'

/**
 * What "Add with Claude" opens Claude with, in the current Learning language. The User finishes it
 * with their sentence. A sentence in another of the languages is saved in its own, and Claude says so.
 */
export function saveSentencePrompt(code: LanguageCode): string {
  return `Save this ${learningLanguage(code).name} sentence to Lernzeit: `
}

/** What the Sentences page says while the current Learning language has none. */
export function noSentencesText(code: LanguageCode): string {
  const { name } = learningLanguage(code)
  return `Give Claude ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name} sentence and it saves it here, corrected, with a note on every word.`
}

/**
 * What two Sentences with the same German share: the text trimmed, its spaces collapsed, in lower
 * case and without the final punctuation. A User has at most one Sentence per key.
 */
export function sentenceKey(german: string): string {
  return lookupKey(german.trim().replace(/\s+/g, ' ')).replace(/[\s.!?…]+$/u, '')
}

/**
 * The order the apps show Sentences in: never-seen ones first, newest of those first, then the ones
 * seen longest ago, so every Sentence comes back in turn. A study record without its Sentence is
 * ignored.
 */
export function sentenceOrder<S extends Pick<Sentence, 'id' | 'createdAt'>>(sentences: S[], studies: Pick<SentenceStudy, 'id' | 'seenAt'>[]): S[] {
  const seenAt = new Map(studies.map((s) => [s.id, s.seenAt]))
  const unseen = sentences.filter((s) => !seenAt.has(s.id)).sort((a, b) => b.createdAt - a.createdAt)
  const seen = sentences.filter((s) => seenAt.has(s.id)).sort((a, b) => seenAt.get(a.id)! - seenAt.get(b.id)!)
  return [...unseen, ...seen]
}

/**
 * The order a page keeps while it is open, by id, with the Sentences saved since it opened put right
 * after `current`, newest first, so Next shows them. Seeing a Sentence does not move it until the
 * page opens again. The same array when nothing arrived.
 */
export function withArrivals(order: string[], sentences: Pick<Sentence, 'id' | 'createdAt'>[], current: string | undefined): string[] {
  const known = new Set(order)
  const arrived = sentences
    .filter((s) => !known.has(s.id))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((s) => s.id)
  if (!arrived.length) return order
  const at = current ? order.indexOf(current) + 1 : 0
  return [...order.slice(0, at), ...arrived, ...order.slice(at)]
}

/**
 * Whether a Sentence matches the search box of the apps: its German or its translation, ignoring
 * case and accents. Claude's `list_sentences` searches more fields, because it has no screen.
 */
export function matchesSentenceSearch(sentence: Pick<Sentence, 'german' | 'translation'>, search: string): boolean {
  const query = foldText(search.trim())
  return !query || foldText(sentence.german).includes(query) || foldText(sentence.translation).includes(query)
}

/**
 * The study record to write now that the Sentence is on screen, or null when this showing does not
 * count: a Sentence counts as seen at most once per local day, when `seenAt` is on an earlier day.
 */
export function sentenceSeen(id: string, study: SentenceStudy | undefined, now: number): SentenceStudy | null {
  if (study && dateKey(study.seenAt) >= dateKey(now)) return null
  return { id, seenCount: (study?.seenCount ?? 0) + 1, seenAt: now, updatedAt: now }
}

/** "Seen 4 times · last 3 days ago", or "New" for a Sentence never seen. */
export function seenLabel(study: Pick<SentenceStudy, 'seenCount' | 'seenAt'> | undefined, now: number): string {
  if (!study) return 'New'
  const times = study.seenCount === 1 ? 'once' : `${study.seenCount} times`
  const days = daysBetween(dateKey(study.seenAt), dateKey(now))
  const last = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
  return `Seen ${times} · last ${last}`
}

/** A word of a Sentence: as written, and the key it is compared by. */
export interface SentenceToken {
  text: string
  key: string
}

/**
 * The words of a Sentence, in order, one per occurrence, split as stories are (reader's
 * `wordMatches`): "geht's" and "don't" are one word, "l'école" two. Punctuation and numbers written
 * in digits are not words.
 */
export function sentenceWords(german: string, language: LanguageCode = 'de'): SentenceToken[] {
  return wordMatches(german, language).map((word) => ({ text: word.text, key: lookupKey(word.text) }))
}

/**
 * Lays the notes over the words in order: `covered` holds each word's note, by its index in `words`.
 * Each note takes the next word no earlier note covered, when its `word` is that word (ignoring
 * case), and then the first later free word for each of its `alsoTap`. Stops at the first note
 * that does not fit.
 */
function placeNotes(german: string, words: Pick<SentenceWord, 'word' | 'alsoTap'>[], language: LanguageCode) {
  const tokens = sentenceWords(german, language)
  const covered: (number | undefined)[] = tokens.map(() => undefined)
  const free = (i: number) => covered[i] === undefined
  let next = 0
  for (const [n, note] of words.entries()) {
    while (next < tokens.length && !free(next)) next++
    if (next >= tokens.length || tokens[next].key !== lookupKey(note.word.trim())) return { tokens, covered, stuck: { note: n, word: next } }
    covered[next] = n
    for (const extra of note.alsoTap ?? []) {
      const at = tokens.findIndex((token, i) => i > next && free(i) && token.key === lookupKey(extra.trim()))
      if (at === -1) return { tokens, covered, stuck: { note: n, word: next, alsoTap: extra } }
      covered[at] = n
    }
  }
  return { tokens, covered, stuck: undefined }
}

/** A run of a Sentence's German: a word with the index of its note, or the text between words. */
export interface SentencePiece {
  text: string
  /** Offset in the German. */
  start: number
  /** A word, rather than the spaces, punctuation or numbers between words. */
  word: boolean
  /** The word's note, by its index in the Sentence's `words`. Missing between words, and on a word no note fits. */
  note?: number
}

/** The German as the apps show it: every word with its note, and the spaces and punctuation between. */
export function sentencePieces(german: string, words: Pick<SentenceWord, 'word' | 'alsoTap'>[], language: LanguageCode = 'de'): SentencePiece[] {
  const { covered } = placeNotes(german, words, language)
  const pieces: SentencePiece[] = []
  let last = 0
  for (const [i, match] of wordMatches(german, language).entries()) {
    if (match.start > last) pieces.push({ text: german.slice(last, match.start), start: last, word: false })
    const note = covered[i]
    const piece: SentencePiece = { text: match.text, start: match.start, word: true }
    pieces.push(note === undefined ? piece : { ...piece, note })
    last = match.start + match.text.length
  }
  if (last < german.length) pieces.push({ text: german.slice(last), start: last, word: false })
  return pieces
}

/**
 * What is wrong with how the notes cover the Sentence's words, in words Claude can act on, or
 * undefined when every word has exactly its note: one per word, in sentence order, one per
 * occurrence, a separable verb's other part taken by `alsoTap`.
 */
export function wordNotesProblem(german: string, words: Pick<SentenceWord, 'word' | 'alsoTap'>[], language: LanguageCode = 'de'): string | undefined {
  const { tokens, covered, stuck } = placeNotes(german, words, language)
  const order = 'Write one note per word, in sentence order, one per occurrence.'
  if (stuck) {
    const note = words[stuck.note]
    if (stuck.alsoTap !== undefined) return `the alsoTap "${stuck.alsoTap}" of the note on "${note.word}" is not a later word of the sentence.`
    const word = tokens[stuck.word]
    if (!word) return `the note on "${note.word}" (note ${stuck.note + 1}) has no word of the sentence left to go to. ${order}`
    return `the word "${word.text}" (word ${stuck.word + 1}) has no note: note ${stuck.note + 1} is on "${note.word}". ${order}`
  }
  const missing = covered.findIndex((note) => note === undefined)
  if (missing !== -1) return `the word "${tokens[missing].text}" (word ${missing + 1}) has no note. ${order}`
  return undefined
}
