/*
 * CSV import of cards (docs/languages.md, "CSV import"). The whole file is in one Learning language,
 * and each row is checked by the card rules in `wordCards.ts`.
 */
import Papa from 'papaparse'
import { cleanConjugation } from './conjugation'
import { LEARNING_LANGUAGES, learningLanguage, type LanguageCode } from './languages'
import { cardExamples, cardProblems, meaningProblem, normalizeWord } from './wordCards'
import type { CardType, Conjugation, Gender, NounGender } from './types'

export interface CsvRow {
  english: string
  german: string
  gender?: Gender
  nounGender?: NounGender
  plural?: string
  feminine?: string
  partOfSpeech?: string
  exampleDe?: string
  exampleEn?: string
  tags: string[]
  deck?: string
  type: CardType
  verbForms?: string
  conjugation?: Conjugation
  emoji?: string
}

export interface CsvPreview {
  rows: CsvRow[]
  skipped: { line: number; reason: string }[]
  deckNames: string[]
  /** Set when the columns name another Learning language: then no row is read. */
  otherLanguage?: { code: LanguageCode; message: string }
}

/** The columns a file may name each field by in a language, the first one in the template. */
interface Columns {
  word: string[]
  meaning: string[]
  example: string[]
  exampleMeaning: string[]
}

const COLUMNS: Record<LanguageCode, Columns> = {
  de: { word: ['german', 'de', 'text'], meaning: ['english', 'en', 'meaning'], example: ['example_de', 'example'], exampleMeaning: ['example_en', 'example_meaning', 'translation'] },
  fr: { word: ['french', 'fr', 'text'], meaning: ['english', 'en', 'meaning'], example: ['example_fr', 'example'], exampleMeaning: ['example_en', 'example_meaning', 'translation'] },
  en: { word: ['english', 'en', 'text'], meaning: ['arabic', 'ar', 'meaning'], example: ['example_en', 'example'], exampleMeaning: ['example_ar', 'example_meaning', 'translation'] },
}

/** Columns that only a file of one language has. `english` and `en` are in two, so they tell nothing. */
const ONLY_IN: Record<LanguageCode, string[]> = {
  de: ['german', 'de', 'example_de'],
  fr: ['french', 'fr', 'example_fr'],
  en: ['arabic', 'ar', 'example_ar'],
}

/** The other Learning language a file's columns name, if they name none of the current one's. */
function otherLanguageOf(headers: string[], language: LanguageCode): LanguageCode | undefined {
  const named = LEARNING_LANGUAGES.map((l) => l.code).filter((code) => ONLY_IN[code].some((h) => headers.includes(h)))
  return named.includes(language) ? undefined : named[0]
}

/** The columns of the template for a language, in its order. */
export function csvColumns(language: LanguageCode): string[] {
  const { word, meaning, example, exampleMeaning } = COLUMNS[language]
  const forms = language === 'de' ? ['gender', 'plural'] : language === 'fr' ? ['gender', 'plural', 'feminine'] : ['plural']
  return [word[0], meaning[0], 'kind', ...forms, example[0], exampleMeaning[0], 'tags', 'deck', 'emoji']
}

/** The CSV file to download for a language: its columns and one card. */
export function csvTemplate(language: LanguageCode): string {
  const examples = cardExamples(language)
  const { word, meaning, example, exampleMeaning } = COLUMNS[language]
  const values: Record<string, string> = {
    [word[0]]: examples.word,
    [meaning[0]]: examples.meaning,
    kind: 'noun',
    gender: language === 'de' ? 'der' : 'm',
    plural: language === 'de' ? examples.plural : '',
    feminine: '',
    [example[0]]: examples.sentence,
    [exampleMeaning[0]]: examples.sentenceMeaning,
    tags: '"Animals, A1"',
    deck: `${learningLanguage(language).name} A1`,
    emoji: '🐕',
  }
  const columns = csvColumns(language)
  return `${columns.join(',')}\n${columns.map((c) => values[c]).join(',')}\n`
}

const FRENCH_GENDERS: Record<string, NounGender> = { m: 'm', f: 'f', le: 'm', la: 'f' }

function cell(record: Record<string, string>, ...names: string[]): string {
  for (const name of names) {
    const value = record[name]
    if (value !== undefined && value.trim()) return value.trim()
  }
  return ''
}

/**
 * Reads a file of cards in `language`. Columns are named neutrally (`text`, `meaning`, `example`,
 * `example_meaning`) or by the languages (`german`, `english`, `example_de` and so on), as in
 * `COLUMNS`, plus `kind`, `gender`, `plural`, `feminine`, `verb_forms`, `present`, `past`,
 * `perfect`, `future`, `type`, `tags`, `deck` and `emoji`. A row that does not fit is skipped with
 * its reason.
 */
export function parseCardsCsv(text: string, language: LanguageCode): CsvPreview {
  const BOM = String.fromCharCode(0xfeff)
  const parsed = Papa.parse<Record<string, string>>(text.startsWith(BOM) ? text.slice(1) : text, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim().toLowerCase().replace(/[\s-]+/g, '_'),
  })
  const other = otherLanguageOf(parsed.meta.fields ?? [], language)
  if (other) {
    const { name } = learningLanguage(other)
    return { rows: [], skipped: [], deckNames: [], otherLanguage: { code: other, message: `This file has ${name} cards. Switch to ${name} to import it.` } }
  }

  const columns = COLUMNS[language]
  const { name, meaning: meaningLanguage } = learningLanguage(language)
  const rows: CsvRow[] = []
  const skipped: CsvPreview['skipped'] = []

  parsed.data.forEach((record, i) => {
    const line = i + 2 // header is line 1
    const meaning = cell(record, ...columns.meaning)
    const word = cell(record, ...columns.word)
    if (!meaning || !word) {
      skipped.push({ line, reason: `${name} and ${meaningLanguage.name} are required` })
      return
    }
    const rawType = cell(record, 'type').toLowerCase()
    const type: CardType = rawType === 'sentence' || rawType === 'cloze' ? rawType : word.includes('{{') ? 'cloze' : 'word'
    const gender = type === 'word' ? cell(record, 'gender', 'article').toLowerCase() : ''
    let nounGender: NounGender | undefined
    if (language === 'fr' && gender) {
      nounGender = FRENCH_GENDERS[gender]
      if (!nounGender) {
        skipped.push({ line, reason: `“${gender}” is not a French gender: write m, f, le or la.` })
        return
      }
    }
    // German and English keep the gender as written, for the card rules to refuse one their language lacks.
    const writtenGender = language === 'fr' ? undefined : gender || undefined
    const card = normalizeWord(
      {
        type,
        english: meaning,
        german: word,
        gender: undefined as Gender | undefined,
        nounGender,
        partOfSpeech: cell(record, 'kind').toLowerCase() || undefined,
        plural: cell(record, 'plural') || undefined,
        feminine: cell(record, 'feminine') || undefined,
        verbForms: cell(record, 'verb_forms', 'verbforms') || undefined,
        conjugation: cleanConjugation({ present: cell(record, 'present'), past: cell(record, 'past'), perfect: cell(record, 'perfect'), future: cell(record, 'future') }),
      },
      language,
    )
    // A German gender column wins over the article, which normalizeWord has taken off the word.
    const checked = { ...card, gender: writtenGender ?? card.gender }
    const reason = (type === 'word' ? cardProblems(checked, language)[0]?.message : undefined) ?? meaningProblem(language, meaning)
    if (reason) {
      skipped.push({ line, reason })
      return
    }
    rows.push({
      ...card,
      gender: checked.gender as Gender | undefined,
      exampleDe: cell(record, ...columns.example) || undefined,
      exampleEn: cell(record, ...columns.exampleMeaning) || undefined,
      tags: cell(record, 'tags')
        .split(/[;,|]/)
        .map((t) => t.trim())
        .filter(Boolean),
      deck: cell(record, 'deck') || undefined,
      emoji: cell(record, 'emoji') || undefined,
    })
  })

  for (const error of parsed.errors) {
    if (error.row !== undefined) skipped.push({ line: error.row + 2, reason: error.message })
  }
  skipped.sort((a, b) => a.line - b.line)
  const deckNames = [...new Set(rows.map((r) => r.deck).filter((d): d is string => !!d))]
  return { rows, skipped, deckNames }
}
