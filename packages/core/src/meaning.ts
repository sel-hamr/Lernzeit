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

/**
 * A run of English words or digits: from a Latin letter or digit to the last one, with the spaces and
 * apostrophes between. Digits count too, so they keep the English font.
 */
const LATIN_RUN = /[\p{Script=Latin}\d](?:[\p{Script=Latin}\d '’-]*[\p{Script=Latin}\d])?/gu

/**
 * Arabic text split into what is shown in one direction. **Bold** English becomes one part with its
 * own punctuation; other English is cut at its first and last letter, so the Arabic punctuation
 * around it stays Arabic.
 */
export function meaningParts(text: string): MeaningPart[] {
  const parts: MeaningPart[] = []
  for (const inline of parseInline(text)) {
    const style = { ...(inline.bold ? { bold: true } : {}), ...(inline.italic ? { italic: true } : {}) }
    if (inline.bold && !hasArabic(inline.text)) {
      parts.push({ text: inline.text, latin: true, ...style })
      continue
    }
    let at = 0
    for (const m of inline.text.matchAll(LATIN_RUN)) {
      if (m.index > at) parts.push({ text: inline.text.slice(at, m.index), ...style })
      parts.push({ text: m[0], latin: true, ...style })
      at = m.index + m[0].length
    }
    if (at < inline.text.length) parts.push({ text: inline.text.slice(at), ...style })
  }
  return parts
}
