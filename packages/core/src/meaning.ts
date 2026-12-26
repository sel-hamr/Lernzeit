/*
 * How a Meaning language is shown (docs/languages.md, "Arabic meanings"). Arabic runs right to left,
 * and English inside it keeps its own direction. The web and Android lay the parts out themselves.
 */
import { parseInline } from './inline'

/** A Meaning language's code, as in `LearningLanguage.meaning`. */
export type MeaningCode = 'en' | 'ar'

const ARABIC = /\p{Script=Arabic}/u

export function hasArabic(text: string): boolean {
  return ARABIC.test(text)
}

/**
 * A meaning as it is shown. Arabic meanings are stored with "; " and shown with "؛ ", so
 * "رحلة; سفر" reads "رحلة؛ سفر". English ones stay as they are.
 */
export function showMeaning(text: string, code: MeaningCode): string {
  return code === 'ar' ? text.replace(/\s*;\s*/g, '؛ ') : text
}

/** A typed meaning as it is stored: an Arabic semicolon becomes "; ", the one stored for every language. */
export function storeMeaning(text: string, code: MeaningCode): string {
  return code === 'ar' ? text.replace(/\s*؛\s*/g, '; ') : text
}

/** A piece of a meaning. `latin` pieces are English (or digits) and keep their left-to-right order; `bold` was in **stars**. */
export interface MeaningPart {
  text: string
  latin?: boolean
  bold?: boolean
  italic?: boolean
}

/** A piece of a meaning that runs in one direction. A `latin` run is shown left to right as one unit, bold words and all. */
export interface MeaningRun {
  latin?: true
  parts: MeaningPart[]
}

const LATIN_WORD = /[\p{Script=Latin}\d]+/gu
/** What ends a run of English: Arabic letters, digits or punctuation, a semicolon, or a colon before a space ("do: Who lives here?"). */
const ENDS_RUN = /[\p{Script=Arabic}\u0600-\u06FF;]|:\s/u

/**
 * Arabic text split into what runs in one direction. An English sentence is one run with its bold
 * words, commas and brackets inside it: as several, right-to-left order would turn them around
 * ("I am **not** tired" would read "tired not I am"). The full stop after a run is the Arabic
 * sentence's, unless the run is an example sentence of its own.
 */
export function meaningRuns(text: string): MeaningRun[] {
  const inlines: (MeaningPart & { start: number; end: number })[] = []
  let plain = ''
  for (const { text: piece, bold, italic } of parseInline(text)) {
    inlines.push({ text: piece, ...(bold ? { bold } : {}), ...(italic ? { italic } : {}), start: plain.length, end: plain.length + piece.length })
    plain += piece
  }

  const runs: MeaningRun[] = []
  const add = (start: number, end: number, latin: boolean) => {
    if (start >= end) return
    const parts = inlines.flatMap(({ start: from, end: to, ...style }) => {
      const piece = plain.slice(Math.max(from, start), Math.min(to, end))
      return from < end && to > start ? [{ ...style, text: piece, ...(latin ? { latin } : {}) }] : []
    })
    runs.push({ ...(latin ? { latin } : {}), parts })
  }
  let at = 0
  for (const { start, end } of latinRanges(plain, inlines)) {
    add(at, start, false)
    add(start, end, true)
    at = end
  }
  add(at, plain.length, false)
  return runs
}

/** The same text as one flat list of parts. A part does not know its neighbours: to show it, use `meaningRuns`. */
export function meaningParts(text: string): MeaningPart[] {
  return meaningRuns(text).flatMap((run) => run.parts)
}

interface Range {
  start: number
  end: number
}

/** Where the English runs are: words, and **bold** English with its own punctuation, joined when only neutral text is between them. */
function latinRanges(plain: string, inlines: (MeaningPart & Range)[]): Range[] {
  const pieces: Range[] = [
    ...[...plain.matchAll(LATIN_WORD)].map((m) => ({ start: m.index, end: m.index + m[0].length })),
    ...inlines.filter((i) => i.bold && !hasArabic(i.text)).map(({ start, end }) => ({ start, end })),
  ].sort((a, b) => a.start - b.start)

  const ranges: Range[] = []
  for (const piece of pieces) {
    const last = ranges.at(-1)
    if (last && joins(plain, last.end, piece.start)) last.end = Math.max(last.end, piece.end)
    else ranges.push({ ...piece })
  }
  return ranges.map((range) => withEdges(plain, range))
}

/** Whether the text between two English pieces belongs to one run. A bracket does only when its whole pair holds no Arabic. */
function joins(plain: string, from: number, to: number): boolean {
  if (from >= to) return true
  if (ENDS_RUN.test(plain.slice(from, to))) return false
  for (let i = from; i < to; i++) {
    if (plain[i] === '(') {
      const close = plain.indexOf(')', i)
      if (close < 0 || ENDS_RUN.test(plain.slice(i, close))) return false
    } else if (plain[i] === ')') {
      const open = plain.lastIndexOf('(', i)
      if (open < 0 || ENDS_RUN.test(plain.slice(open, i))) return false
    }
  }
  return true
}

/** A run with the marks at its edges that are its own: the dash of "-ing", the other half of a bracket pair, and the end of a sentence. */
function withEdges(plain: string, { start, end }: Range): Range {
  if (/(^|[\s(])-$/.test(plain.slice(0, start))) start--
  const inside = plain.slice(start, end)
  const open = inside.split('(').length - inside.split(')').length
  if (open > 0 && plain[end] === ')') end++
  if (open < 0 && plain[start - 1] === '(') start--
  // An Arabic question ends in "؟", so "?" is the English one's.
  const mark = /^[?!…]+/.exec(plain.slice(end))
  if (mark) end += mark[0].length
  else if (plain[end] === '.' && isExampleSentence(plain, start, end)) end++
  return { start, end }
}

/** Several words from a capital letter, right after a colon or the end of a sentence: "للنفي نضيف not: I am not tired." */
function isExampleSentence(plain: string, start: number, end: number): boolean {
  return /^\p{Lu}.*\s/u.test(plain.slice(start, end)) && /(^|[:.?!؟(/])$/.test(plain.slice(0, start).trimEnd())
}
