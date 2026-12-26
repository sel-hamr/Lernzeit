/*
 * Story recall: gaps in stories a User has already read. A gap is one noun, verb or adjective with
 * exactly one card behind it, asked by the card's meaning. The answer is the word as the story has it.
 */
import { bestCheck, checkAnswer, type CheckResult } from './answer'
import type { LanguageCode } from './languages'
import { annotate, cardForms, type Knowledge, type Lexicon, type Piece } from './reader'
import { indexStoryWords, storyWordAt } from './storyWords'
import { foldText } from './text'
import { LISTED, lookupKey, wordMatches, wordsOf } from './textWords'
import type { Card, StoryWord } from './types'
import { cardForms as cardFormRows, cardTitle, kindOf } from './wordCards'

/** The most gaps one round asks. */
export const RECALL_ROUND_SIZE = 10
/** A story with fewer gaps is not offered. */
export const MIN_RECALL_GAPS = 3
/** A shorter sentence ("Dann lacht.") says too little to recall a word from. */
const MIN_SENTENCE_WORDS = 3

/* ---------------------------------------------------------- Sentences ---- */

/** A stretch of a paragraph: `end` is the offset after its last character. */
interface Span {
  start: number
  end: number
}

const SENTENCE_RE = /[^.!?…]+(?:[.!?…]+(?:["'“”„»«)]|\s»)*|$)/g
/** What goes on the sentence before it: '“Come!” said Jack', "10.15", ", sagt er". */
const CONTINUES_RE = /^[\s"'“”„»«)–—-]*[\p{Ll}\d,;:]/u
const ABBREVIATION_RE = /(?:^|[\s("„“«])(?:\p{L}|Mr|Mrs|Ms|Dr|Prof|St|Nr)\.$/u

/** The sentences of a paragraph. A full stop inside "Dr. Klein" or "10.15" and speech before "said Jack" do not end one. */
export function sentenceSpans(paragraph: string): Span[] {
  const spans: Span[] = []
  for (const match of paragraph.matchAll(SENTENCE_RE)) {
    const text = match[0]
    const last = spans.at(-1)
    const end = match.index + text.trimEnd().length
    if (last && (CONTINUES_RE.test(text) || ABBREVIATION_RE.test(paragraph.slice(last.start, last.end)))) last.end = end
    else if (text.trim()) spans.push({ start: match.index + text.length - text.trimStart().length, end })
  }
  return spans
}

/* --------------------------------------------------------------- Gaps ---- */

/** A run of a shown sentence. `asked` is the gap itself, `copy` another use of its word, which would give it away. */
export interface RecallPart {
  text: string
  blank?: 'asked' | 'copy'
}

export interface RecallGap {
  /** Which sentence of the story it is in, counted from 0. */
  sentenceIndex: number
  card: Card
  /** The word as the story has it. */
  answer: string
  /** What counts as that spelling: a word with a capital only because it starts its sentence may be typed small. */
  accepted: string[]
  /** The whole sentence, to show and to say. */
  sentence: string
  parts: RecallPart[]
  /** The sentence before it. The first sentence of a story has none. */
  before?: RecallPart[]
  /** The story's note on this word in this sentence. */
  note?: StoryWord
  knowledge: Knowledge
}

/** The verbs that mostly help another verb: "hat gekauft", "a pris", "was going". Their meaning is no fair cue. */
const HELPER_VERBS: Record<LanguageCode, Set<string>> = {
  de: new Set(['sein', 'haben', 'werden']),
  fr: new Set(['être', 'avoir']),
  en: new Set(['be', 'have', 'do']),
}
/** The end of a German separable verb: "steigt … ein" is einsteigen, so steigen is not its card. */
const GERMAN_PREFIXES = new Set(['ab', 'an', 'auf', 'aus', 'bei', 'ein', 'fern', 'fest', 'her', 'hin', 'los', 'mit', 'nach', 'statt', 'teil', 'um', 'vor', 'vorbei', 'weg', 'weiter', 'zu', 'zurück', 'zusammen'])
/** English words that change the verb before them: "woke up" is not the card wake. */
const ENGLISH_PARTICLES = new Set(['up', 'down', 'off', 'out', 'away', 'back'])
/** What a dictionary form may start with. */
const BASE_LEAD = new Set(['der', 'die', 'das', 'le', 'la', 'les', "l'", 'un', 'une', 'se', "s'", 'sich', 'to', 'the', 'a', 'an'])

const REFLEXIVE_LEAD_RE = /^(?:sich\s|se\s|s['’])/i
const REFLEXIVE_PRONOUNS = new Set(['sich', 'mich', 'dich', 'mir', 'dir', 'uns', 'euch', 'se', "s'", 'me', "m'", 'te', "t'", 'nous', 'vous'])

const SPACE_RE = /^\s+$/

/** Whether a verb goes with a later word of its sentence, so that it means something else than its card. */
function splitsUp(pieces: Piece[], at: number, end: number, language: LanguageCode): boolean {
  if (language === 'en') return SPACE_RE.test(pieces[at + 1]?.text ?? '') && ENGLISH_PARTICLES.has(lookupKey(pieces[at + 2]?.text ?? ''))
  if (language !== 'de') return false
  // The prefix is the last word of the clause: the first one with punctuation after it.
  for (let i = at + 1; i < pieces.length && pieces[i].start < end; i++) {
    const after = pieces[i + 1]
    if (pieces[i].words && (!after || !SPACE_RE.test(after.text))) return GERMAN_PREFIXES.has(lookupKey(pieces[i].text))
  }
  return false
}

/** The words of a dictionary form without what it may start with: "la pomme" → pomme, "sich freuen" → freuen. */
function baseWords(text: string, language: LanguageCode): string[] {
  const words = wordsOf(text, language)
  return words.length > 1 && BASE_LEAD.has(words[0]) ? words.slice(1) : words
}

/** Whether a note's dictionary form is the card's word: "möchten" is not mögen. */
function noteFitsCard(note: StoryWord, card: Card, language: LanguageCode): boolean {
  const base = baseWords(note.baseForm, language).join(' ')
  return cardForms(card, language).some((form) => form.strength === LISTED && form.words.join(' ') === base)
}

/**
 * Whether the card's meaning is that of its one word here. "passer un examen" is not "passé", and
 * "sich anziehen" (to get dressed) is not "ein Kleid anziehen", which has no pronoun for it.
 */
function meansOneWord(card: Card, sentence: string, language: LanguageCode): boolean {
  const word = card.german.replace(/\([^)]*\)/g, ' ')
  if (word.split('/').some((text) => baseWords(text, language).length > 1)) return false
  return !REFLEXIVE_LEAD_RE.test(word.trim()) || wordsOf(sentence, language).some((w) => REFLEXIVE_PRONOUNS.has(w))
}

/** "das Hotel" and "hotel": the cue would be the answer. */
function meaningGivesAway(card: Card, answer: string): boolean {
  return card.english.split(/[,;/]/).some((meaning) => foldText(meaning.trim().replace(/^(?:to|the|an?)\s+/i, '')) === foldText(answer))
}

const STARTS_WITH_CAPITAL_RE = /^\p{Lu}/u
/** A capital right after another word is a name: "Mr. Small", "monsieur Petit". */
const AFTER_WORD_RE = /[\p{L}.]\s+$/u
/** Before an English -ing word that is a noun: "the whole building" is not the card build. */
const NOUN_LEAD_RE = /(?:^|\s)(?:a|an|the|this|that|my|your|his|her|its|our|their)\s+(?:\p{L}+\s+)?$/iu

function partsOf(paragraph: string, span: Span, blanks: (Span & { blank: 'asked' | 'copy' })[]): RecallPart[] {
  const parts: RecallPart[] = []
  let at = span.start
  for (const { start, end, blank } of blanks) {
    if (start < span.start || start >= span.end) continue
    if (start > at) parts.push({ text: paragraph.slice(at, start) })
    parts.push({ text: paragraph.slice(start, end), blank })
    at = end
  }
  if (at < span.end) parts.push({ text: paragraph.slice(at, span.end) })
  return parts
}

export interface RecallSource {
  /** The story's paragraphs, as `splitParagraphs` gives them. */
  paragraphs: string[]
  notes?: StoryWord[]
  lexicon: Lexicon
  cards: Map<string, Card>
  knowledge: Map<string, Knowledge>
}

/** Every word of a story that can be a gap, in story order. */
export function recallGaps({ paragraphs, notes, lexicon, cards, knowledge }: RecallSource): RecallGap[] {
  const { language } = lexicon
  const index = indexStoryWords(paragraphs, notes, language)
  const annotated = paragraphs.map((text) => ({ text, pieces: annotate(text, lexicon), spans: sentenceSpans(text) }))
  const sentences = annotated.flatMap(({ spans }, paragraph) => spans.map((span) => ({ paragraph, span })))

  return sentences.flatMap(({ paragraph, span }, sentenceIndex) => {
    const { text, pieces } = annotated[paragraph]
    const sentence = text.slice(span.start, span.end)
    if (wordMatches(sentence, language).length < MIN_SENTENCE_WORDS) return []
    const previous = sentences[sentenceIndex - 1]

    return pieces.flatMap((piece, at): RecallGap[] => {
      if (piece.start < span.start || piece.start >= span.end) return []
      // A joined word ("don't", "geht's") is more than its card.
      if (piece.words !== 1 || piece.cardIds.length !== 1 || /['’]/.test(piece.text)) return []
      const card = cards.get(piece.cardIds[0])
      const kind = card && kindOf(card)
      if (!card || !kind || kind === 'other' || !card.english.trim()) return []
      if (kind === 'verb' && (HELPER_VERBS[language].has(lookupKey(card.german.trim())) || splitsUp(pieces, at, span.end, language))) return []
      if (!meansOneWord(card, sentence, language)) return []
      const capitalByPlace = STARTS_WITH_CAPITAL_RE.test(piece.text) && !STARTS_WITH_CAPITAL_RE.test(cardTitle(card, language).word)
      const lead = text.slice(span.start, piece.start)
      if (capitalByPlace && AFTER_WORD_RE.test(lead)) return []
      if (language === 'en' && kind === 'verb' && /ing$/.test(piece.text) && NOUN_LEAD_RE.test(lead)) return []
      const match = storyWordAt(index, paragraph, piece)
      const note = match?.here ? match.note : undefined
      if (note && !noteFitsCard(note, card, language)) return []
      if (meaningGivesAway(card, piece.text)) return []

      const key = lookupKey(piece.text)
      const blanksIn = (pieces: Piece[]) =>
        pieces
          .filter((p) => p.words && (lookupKey(p.text) === key || p.cardIds.includes(card.id)))
          .map((p) => ({ start: p.start, end: p.start + p.text.length, blank: p === piece ? ('asked' as const) : ('copy' as const) }))
      const small = piece.text[0].toLowerCase() + piece.text.slice(1)
      return [
        {
          sentenceIndex,
          card,
          answer: piece.text,
          accepted: capitalByPlace ? [piece.text, small] : [piece.text],
          sentence,
          parts: partsOf(text, span, blanksIn(pieces)),
          before: previous && partsOf(annotated[previous.paragraph].text, previous.span, blanksIn(annotated[previous.paragraph].pieces)),
          note,
          knowledge: knowledge.get(card.id) ?? 'new',
        },
      ]
    })
  })
}

const KNOWLEDGE_ORDER: Record<Knowledge, number> = { learning: 0, known: 1, new: 2 }

/**
 * The gaps of one round, in story order: one per sentence and one per card, words being learned
 * first, then known ones, then ones never studied.
 */
export function pickRecallGaps(gaps: RecallGap[], random: () => number = Math.random, size = RECALL_ROUND_SIZE): RecallGap[] {
  const ordered = gaps
    .map((gap, place) => ({ gap, place, luck: random() }))
    .sort((a, b) => KNOWLEDGE_ORDER[a.gap.knowledge] - KNOWLEDGE_ORDER[b.gap.knowledge] || a.luck - b.luck)
  const cards = new Set<string>()
  const sentences = new Set<number>()
  const picked: typeof ordered = []
  for (const item of ordered) {
    if (picked.length === size) break
    const { card, sentenceIndex } = item.gap
    if (cards.has(card.id) || sentences.has(sentenceIndex)) continue
    cards.add(card.id)
    sentences.add(sentenceIndex)
    picked.push(item)
  }
  return picked.sort((a, b) => a.place - b.place).map((item) => item.gap)
}

/* ------------------------------------------------------------ Answers ---- */

/** `form` is the right word in another form: gehen for ging. */
export type RecallOutcome = 'right' | 'form' | 'miss'

export interface RecallResult {
  outcome: RecallOutcome
  check: CheckResult
}

/** Articles a noun may be typed with, although the gap is only the noun. */
const TYPED_ARTICLES: Record<LanguageCode, Set<string>> = {
  de: new Set(['der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'eines']),
  fr: new Set(['le', 'la', 'les', "l'", 'un', 'une', 'des', 'du']),
  en: new Set(['the', 'a', 'an']),
}

function withoutTypedArticle(typed: string, language: LanguageCode): string {
  const words = wordMatches(typed, language)
  return words.length > 1 && TYPED_ARTICLES[language].has(lookupKey(words[0].text)) ? typed.slice(words[1].start) : typed
}

export function checkRecall(typed: string, gap: Pick<RecallGap, 'accepted' | 'card'>, language: LanguageCode): RecallResult {
  const word = withoutTypedArticle(typed.trim(), language)
  const check = bestCheck(gap.accepted.map((answer) => checkAnswer(word, answer, { language })))
  if (check.verdict === 'exact') return { outcome: 'right', check }
  const forms = cardForms(gap.card, language).filter((form) => form.words.length === 1)
  if (check.verdict === 'close') {
    // Mutter for Mütter is a Slip by its letters, but another form of the word. French forms built
    // from an ending may lack an accent ("achete"), so only one written on the card tells there.
    const key = lookupKey(word)
    const otherForm = key !== lookupKey(gap.accepted[0]) && forms.some((form) => form.words[0] === key && (language !== 'fr' || form.strength === LISTED))
    return { outcome: otherForm ? 'form' : 'right', check: otherForm ? { ...check, notes: [] } : check }
  }
  return { outcome: forms.some((form) => checkAnswer(word, form.words[0], { language }).verdict !== 'wrong') ? 'form' : 'miss', check }
}

/**
 * Where the card holds the story's form, for a gap that is not the card's own word: "Plural: die
 * Karten", "Verb forms: gehen – ging – gegangen", "Imparfait: allais, …". The two shortest say enough.
 */
export function formRows({ answer, card }: Pick<RecallGap, 'answer' | 'card'>, language: LanguageCode): [label: string, forms: string][] {
  const key = lookupKey(answer)
  if (wordsOf(cardTitle(card, language).word, language).includes(key)) return []
  return cardFormRows(card, language, { tenses: true })
    .filter(([, forms]) => wordsOf(forms, language).includes(key))
    .sort((a, b) => a[1].length - b[1].length)
    .slice(0, 2)
}

/* ------------------------------------------------------------ Stories ---- */

/** How the last round of a story went, by the first answer to each gap. Stored on this device. */
export interface RecallScore {
  at: number
  right: number
  form: number
  total: number
}

export interface RecallStory<S> {
  story: S
  /** When it was last opened or recalled; undefined when that is not known. */
  seenAt?: number
  /** Seen today, so it is still fresh: tomorrow asks more of memory. */
  today: boolean
}

/** The stories that were read, the one seen longest ago first. Those opened or recalled today come last. */
export function recallStories<S extends { id: string; readCount: number; openedAt?: number }>(stories: readonly S[], scores: Record<string, Pick<RecallScore, 'at'>>, dayStart: number): RecallStory<S>[] {
  return stories
    .filter((story) => story.readCount > 0)
    .map((story) => {
      const seenAt = Math.max(story.openedAt ?? 0, scores[story.id]?.at ?? 0) || undefined
      return { story, seenAt, today: (seenAt ?? 0) >= dayStart }
    })
    .sort((a, b) => Number(a.today) - Number(b.today) || (a.seenAt ?? 0) - (b.seenAt ?? 0))
}

/** What to do after a round: read the story again when under half came back, else recall the next story, else read a new one. */
export function afterRecall({ right, form, total }: Pick<RecallScore, 'right' | 'form' | 'total'>, hasNext: boolean): 'reread' | 'next' | 'read' {
  if ((right + form) * 2 < total) return 'reread'
  return hasNext ? 'next' : 'read'
}
