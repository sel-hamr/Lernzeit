/*
 * The Sentence tools: Claude writes each Sentence in full into the User's own Progress
 * (docs/sentences.md, docs/adr/0002). How often the User saw one is in `sentenceStudy`, which the
 * apps write. These tools read it, and delete it only with its Sentence.
 */
import {
  BridgeError,
  MAX_SENTENCE_CHARS,
  MAX_SENTENCE_GRAMMAR,
  MAX_SENTENCE_NOTE_TEXT,
  MAX_SENTENCE_SOURCE,
  MAX_SENTENCE_WORDS,
  MAX_SENTENCES_PER_CALL,
  MAX_SENTENCES_PER_LIST,
  type CreateSentencesParams,
  type CreateSentencesResult,
  type DeleteSentencesParams,
  type DeleteSentencesResult,
  type ListSentencesParams,
  type ListSentencesResult,
  type NewSentence,
  type NewSentenceWord,
  type ReadSentenceParams,
  type SentenceDetails,
  type SentenceListItem,
  type UpdateSentenceParams,
} from '../protocol'
import { languageOf, type LanguageCode } from '../languages'
import { meaningProblem, noteGenderProblem } from '../wordCards'
import { sentenceKey, sentenceWords, wordNotesProblem } from '../sentences'
import { foldText } from '../text'
import type { GrammarTopic, Sentence, SentenceStudy, SentenceWord } from '../types'
import { grammarTopicFinder } from './grammar'
import { byId, inChoice, invalid, languageName, languageToRead, localDateTime, oneNamed, page, readIn, requiredLanguage, type ActionContext } from './shared'


/**
 * Sentence `n` (from 1) of the call, trimmed and with only the fields a Sentence has, or an
 * `invalid_input` that names it. An AI app could send anything; the type only covers well-formed calls.
 */
function cleanSentence(input: NewSentence, n: number, language: LanguageCode): NewSentence {
  const refuse = (problem: string): never => {
    const shown = typeof input?.text === 'string' ? ` ("${input.text.trim()}")` : ''
    throw invalid(`Sentence ${n}${shown}: ${problem}`)
  }
  const text = (value: unknown, name: string, max = MAX_SENTENCE_NOTE_TEXT): string => {
    if (typeof value !== 'string' || !value.trim()) return refuse(`${name} is missing.`)
    if (value.trim().length > max) return refuse(`keep ${name} under ${max} characters.`)
    return value.trim()
  }
  const optional = (value: unknown, name: string, max = MAX_SENTENCE_NOTE_TEXT): string | undefined =>
    value === undefined || value === null || (typeof value === 'string' && !value.trim()) ? undefined : text(value, name, max)
  const list = <T>(value: T[] | undefined, name: string): T[] => (Array.isArray(value) ? value : refuse(`${name} must be a list.`))

  if (typeof input !== 'object' || input === null) return refuse('send it as an object.')
  const german = text(input.text, 'text', MAX_SENTENCE_CHARS)
  if (sentenceWords(german, language).length > MAX_SENTENCE_WORDS) refuse(`keep it to ${MAX_SENTENCE_WORDS} words.`)
  const grammar = list(input.grammar, 'grammar')
  if (grammar.length < 1 || grammar.length > MAX_SENTENCE_GRAMMAR) refuse(`write 1 to ${MAX_SENTENCE_GRAMMAR} grammar points.`)

  const translation = text(input.translation, 'translation', MAX_SENTENCE_CHARS)
  const script = meaningProblem(language, translation)
  if (script) refuse(`the translation: ${script}`)
  const clean: NewSentence = {
    text: german,
    translation,
    source: optional(input.source, 'source', MAX_SENTENCE_SOURCE),
    grammar: grammar.map((point, i) => ({
      rule: text(point?.rule, `grammar ${i + 1}'s rule`),
      why: text(point?.why, `grammar ${i + 1}'s why`),
      grammarTopic: optional(point?.grammarTopic, `grammar ${i + 1}'s grammarTopic`),
    })),
    words: list(input.words, 'words').map((note, i): NewSentenceWord => {
      const name = (field: string) => `note ${i + 1}'s ${field}`
      if (typeof note !== 'object' || note === null) return refuse(`note ${i + 1} must be an object.`)
      const gender = noteGenderProblem(note, language)
      if (gender) refuse(`note ${i + 1} (${typeof note.word === 'string' ? note.word.trim() : '?'}): ${gender}`)
      const alsoTap = note.alsoTap === undefined ? [] : list(note.alsoTap, name('alsoTap'))
      const why = note.whyHere
      if (typeof why !== 'object' || why === null) return refuse(`${name('whyHere')} is missing.`)
      return {
        word: text(note.word, name('word')),
        alsoTap: alsoTap.length ? alsoTap.map((word) => text(word, name('alsoTap'))) : undefined,
        baseForm: text(note.baseForm, name('baseForm')),
        partOfSpeech: text(note.partOfSpeech, name('partOfSpeech')),
        gender: note.gender,
        nounGender: note.nounGender,
        translation: text(note.translation, name('translation')),
        meaning: text(note.meaning, name('meaning')),
        whyHere: {
          form: text(why.form, name('whyHere.form')),
          position: text(why.position, name('whyHere.position')),
          grammarTopic: optional(why.grammarTopic, name('whyHere.grammarTopic')),
        },
        forms: optional(note.forms, name('forms')),
        tip: optional(note.tip, name('tip')),
      }
    }),
  }
  const problem = wordNotesProblem(clean.text, clean.words, language)
  if (problem) refuse(problem)
  return clean
}

const oldestFirst = (a: Sentence, b: Sentence) => a.createdAt - b.createdAt || byId(a, b)
const newestFirst = (a: Sentence, b: Sentence) => oldestFirst(b, a)

/** Leaves out the fields that are undefined, so a stored record has only the ones it uses. */
function defined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T
}

/** A clean Sentence as it is stored, its grammar topics linked by id. */
function toSentence(input: NewSentence, findTopic: (ref: string) => GrammarTopic, base: Pick<Sentence, 'id' | 'language' | 'createdAt' | 'updatedAt'>): Sentence {
  const link = (ref: string | undefined) => (ref ? findTopic(ref).id : undefined)
  return defined<Sentence>({
    id: base.id,
    language: base.language,
    german: input.text,
    translation: input.translation,
    source: input.source,
    grammar: input.grammar.map(({ rule, why, grammarTopic }) => defined({ rule, why, grammarTopicId: link(grammarTopic) })),
    words: input.words.map(({ whyHere: { grammarTopic, ...why }, ...word }) =>
      defined<SentenceWord>({ ...word, whyHere: defined({ ...why, grammarTopicId: link(grammarTopic) }) }),
    ),
    createdAt: base.createdAt,
    updatedAt: base.updatedAt,
  })
}

function listItem(ctx: ActionContext, sentence: Sentence, study: SentenceStudy | undefined): SentenceListItem {
  return defined({
    id: sentence.id,
    language: languageOf(sentence),
    text: sentence.german,
    translation: sentence.translation,
    source: sentence.source,
    createdAt: localDateTime(ctx, sentence.createdAt),
    updatedAt: localDateTime(ctx, sentence.updatedAt),
    seenCount: study?.seenCount ?? 0,
    lastSeen: study ? localDateTime(ctx, study.seenAt) : undefined,
  })
}

/**
 * The User's Sentences with how often they saw each. A study record whose Sentence is gone (seen on
 * one device while another deleted it) belongs to none of them, so it is left out.
 */
async function sentencesWithStudy(ctx: ActionContext): Promise<{ sentences: Sentence[]; studyOf: (id: string) => SentenceStudy | undefined }> {
  const [sentences, study] = await Promise.all([ctx.store.list<Sentence>('sentences'), ctx.store.list<SentenceStudy>('sentenceStudy')])
  const studyById = new Map(study.map((s) => [s.id, s]))
  return { sentences, studyOf: (id) => studyById.get(id) }
}

/** What list_sentences searches: wider than the app's search, since Claude has no screen to scroll through. */
const searchText = (s: Sentence) => foldText([s.german, s.translation, s.source ?? '', ...s.words.map((w) => w.baseForm)].join('\n'))

export async function listSentences({ language: asked, search, limit, offset }: ListSentencesParams, ctx: ActionContext): Promise<ListSentencesResult> {
  const range = page(limit, offset, MAX_SENTENCES_PER_LIST)
  const language = await languageToRead(ctx, asked)
  const { sentences, studyOf } = await sentencesWithStudy(ctx)
  const query = foldText(search?.trim() ?? '')
  const matches = sentences
    .filter(inChoice(language))
    .filter((s) => !query || searchText(s).includes(query))
    .sort(newestFirst)
  return {
    ...readIn(language, sentences),
    total: matches.length,
    offset: range.offset,
    sentences: matches.slice(range.offset, range.offset + range.limit).map((s) => listItem(ctx, s, studyOf(s.id))),
  }
}

/** The oldest Sentence other than `exceptId` with the same German, as sentenceKey compares it. */
function withGerman(sentences: Sentence[], german: string, exceptId?: string): Sentence | undefined {
  return [...sentences].sort(oldestFirst).find((s) => s.id !== exceptId && sentenceKey(s.german) === sentenceKey(german))
}

/** A Sentence by its id or its text. A text found in more than one language is refused with each id and language. */
function matchSentence(sentences: Sentence[], ref: string): Sentence | undefined {
  const wanted = ref.trim()
  const byRefId = sentences.find((s) => s.id === wanted)
  if (byRefId) return byRefId
  oneNamed(sentences.filter((s) => sentenceKey(s.german) === sentenceKey(wanted)), 'sentence', wanted)
  return withGerman(sentences, wanted)
}

/** A Sentence by its id or its German, or sentence_not_found. */
function findSentence(sentences: Sentence[], ref: string): Sentence {
  const wanted = ref.trim()
  const found = matchSentence(sentences, wanted)
  if (!found) throw new BridgeError('sentence_not_found', `There is no sentence "${wanted}". Call list_sentences to find it.`)
  return found
}

function checkSentenceRef(ref: unknown) {
  if (typeof ref !== 'string' || !ref.trim()) throw invalid('Name the sentence: its id from list_sentences or its German.')
}

/**
 * Every field of a Sentence, as read_sentence returns it. `titleOf` gives a grammar topic's title,
 * or undefined for one that was deleted: that link is left out, as the apps do not show it.
 */
function details(ctx: ActionContext, sentence: Sentence, study: SentenceStudy | undefined, titleOf: (id: string) => string | undefined): SentenceDetails {
  const link = (id: string | undefined) => {
    const title = id && titleOf(id)
    return id && title ? { id, title } : undefined
  }
  return {
    ...listItem(ctx, sentence, study),
    grammar: sentence.grammar.map(({ grammarTopicId, ...point }) => defined({ ...point, grammarTopic: link(grammarTopicId) })),
    words: sentence.words.map(({ whyHere: { grammarTopicId, ...why }, ...word }) => ({ ...word, whyHere: defined({ ...why, grammarTopic: link(grammarTopicId) }) })),
  }
}

export async function readSentence({ sentence: ref }: ReadSentenceParams, ctx: ActionContext): Promise<SentenceDetails> {
  checkSentenceRef(ref)
  const [{ sentences, studyOf }, topics] = await Promise.all([sentencesWithStudy(ctx), ctx.store.list<GrammarTopic>('grammarTopics')])
  const sentence = findSentence(sentences, ref)
  const titles = new Map(topics.map((t) => [t.id, t.title]))
  return details(ctx, sentence, studyOf(sentence.id), (id) => titles.get(id))
}

/**
 * Rewrites a Sentence with its full new content, validated as on create. It keeps its id, Learning
 * language and createdAt, and its seen count, which lives apart in `sentenceStudy`.
 */
export async function updateSentence({ sentence: ref, language: asked, ...content }: UpdateSentenceParams, ctx: ActionContext): Promise<SentenceDetails> {
  checkSentenceRef(ref)
  const { sentences, studyOf } = await sentencesWithStudy(ctx)
  const old = findSentence(sentences, ref)
  const language = languageOf(old)
  if (asked !== undefined && asked !== language) {
    throw invalid(
      `"${old.german}" is a ${languageName(language)} sentence, and a sentence keeps its language. Nothing changed. To save it in another language, use create_sentences, then delete this one if the user wants.`,
    )
  }
  const clean = cleanSentence(content, 1, language)
  const findTopic = await grammarTopicFinder(ctx, language)
  // Duplicates are looked for inside the Sentence's own language.
  const other = withGerman(sentences.filter((s) => languageOf(s) === language), clean.text, old.id)
  if (other) {
    throw new BridgeError(
      'duplicate_sentence',
      `The user already has "${other.german}" as another sentence (id ${other.id}). Change that one instead, or delete one of the two.`,
    )
  }
  const sentence = toSentence(clean, findTopic, { id: old.id, language: old.language, createdAt: old.createdAt, updatedAt: ctx.now })
  ctx.store.put('sentences', sentence)
  // Every link was just found by findTopic, so it has a title.
  return details(ctx, sentence, studyOf(sentence.id), (id) => findTopic(id).title)
}

export async function createSentences({ language: asked, sentences }: CreateSentencesParams, ctx: ActionContext): Promise<CreateSentencesResult> {
  const language = requiredLanguage(asked)
  if (!Array.isArray(sentences) || sentences.length < 1 || sentences.length > MAX_SENTENCES_PER_CALL) {
    throw invalid(`Send 1 to ${MAX_SENTENCES_PER_CALL} sentences per call.`)
  }
  const clean = sentences.map((input, i) => cleanSentence(input, i + 1, language))
  const findTopic = await grammarTopicFinder(ctx, language)
  /** The id of the Sentence of this language that has each text, by sentenceKey. */
  const idOfGerman = new Map<string, string>()
  // Oldest first: should two Sentences share their text, the first one is reported.
  for (const s of (await ctx.store.list<Sentence>('sentences')).filter((s) => languageOf(s) === language).sort(oldestFirst)) {
    if (!idOfGerman.has(sentenceKey(s.german))) idOfGerman.set(sentenceKey(s.german), s.id)
  }
  const result: CreateSentencesResult = { saved: [], skipped: [] }
  for (const input of clean) {
    const existingId = idOfGerman.get(sentenceKey(input.text))
    if (existingId) {
      result.skipped.push({ text: input.text, existingId })
      continue
    }
    const sentence = toSentence(input, findTopic, { id: ctx.newId(), language, createdAt: ctx.now, updatedAt: ctx.now })
    ctx.store.put('sentences', sentence)
    idOfGerman.set(sentenceKey(sentence.german), sentence.id)
    result.saved.push({ id: sentence.id, text: sentence.german })
  }
  return result
}

/**
 * Deletes the Sentences named, each with its study record in the same write, as the app does. There
 * is no count guard: only the User's own Progress is touched, and the tool tells Claude to ask first.
 */
export async function deleteSentences({ sentences: refs }: DeleteSentencesParams, ctx: ActionContext): Promise<DeleteSentencesResult> {
  if (!Array.isArray(refs) || refs.length < 1 || refs.length > MAX_SENTENCES_PER_LIST) {
    throw invalid(`Name 1 to ${MAX_SENTENCES_PER_LIST} sentences per call.`)
  }
  refs.forEach(checkSentenceRef)
  const { sentences, studyOf } = await sentencesWithStudy(ctx)
  const result: DeleteSentencesResult = { deleted: [], notFound: [] }
  const deleted = new Set<string>()
  for (const ref of refs) {
    const sentence = matchSentence(sentences, ref)
    if (!sentence) result.notFound.push(ref.trim())
    else if (!deleted.has(sentence.id)) {
      deleted.add(sentence.id)
      ctx.store.remove('sentences', sentence.id)
      if (studyOf(sentence.id)) ctx.store.remove('sentenceStudy', sentence.id)
      result.deleted.push({ id: sentence.id, text: sentence.german })
    }
  }
  return result
}
