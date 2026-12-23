import { languageOf, type LanguageCode } from '../languages'
import { meaningProblem, noteGenderProblem } from '../wordCards'
import {
  BridgeError,
  MAX_STORIES_PER_LIST,
  MAX_STORY_CHARS,
  MAX_STORY_SENTENCE,
  MAX_STORY_TITLE,
  MAX_STORY_WORD_TEXT,
  MAX_STORY_WORDS,
  type CreateStoryParams,
  type CreateStoryResult,
  type ListStoriesParams,
  type ListStoriesResult,
  type ReadStoryParams,
  type StoryDetails,
  type StoryListItem,
  type StorySummary,
} from '../protocol'
import { countWords, splitParagraphs } from '../reader'
import { normalizeStory, parseLevel, pickStoryTopic } from '../stories'
import { placementProblem } from '../storyWords'
import { foldText } from '../text'
import type { Story, StoryReading, StoryWord, Topic } from '../types'
import {
  AI_TAG,
  byId,
  byOrder,
  findTopic,
  inChoice,
  invalid,
  key,
  languageToRead,
  localDateTime,
  oneNamed,
  page,
  readIn,
  requiredLanguage,
  sortedDecks,
  type ActionContext,
} from './shared'

async function describeStory(ctx: ActionContext, story: Story): Promise<StorySummary> {
  const topic = story.topicId ? await ctx.store.get<Topic>('topics', story.topicId) : undefined
  return {
    id: story.id,
    language: languageOf(story),
    title: story.title,
    level: story.level,
    words: countWords(story.text, languageOf(story)),
    paragraphs: splitParagraphs(story.text).length,
    topic: topic?.name,
  }
}

function listItem(ctx: ActionContext, story: Story, topics: Map<string, string>, reading: StoryReading | undefined): StoryListItem {
  return {
    id: story.id,
    language: languageOf(story),
    title: story.title,
    level: story.level,
    words: countWords(story.text, languageOf(story)),
    paragraphs: splitParagraphs(story.text).length,
    topic: story.topicId ? topics.get(story.topicId) : undefined,
    tags: story.tags,
    notes: story.words?.length ?? 0,
    hasTranslation: !!story.translation?.trim(),
    readCount: reading?.readCount ?? 0,
    lastOpened: reading?.openedAt ? localDateTime(ctx, reading.openedAt) : undefined,
    createdAt: localDateTime(ctx, story.createdAt),
  }
}

const topicNames = async (ctx: ActionContext) => new Map((await ctx.store.list<Topic>('topics')).map((t) => [t.id, t.name]))

/** Newest first, as the Stories page lists them. */
const newestFirst = (a: Story, b: Story) => b.createdAt - a.createdAt || byId(a, b)

export async function listStories({ language: asked, search, tag, level, limit, offset }: ListStoriesParams, ctx: ActionContext): Promise<ListStoriesResult> {
  const range = page(limit, offset, MAX_STORIES_PER_LIST)
  const language = await languageToRead(ctx, asked)
  if (level !== undefined && !parseLevel(level)) throw invalid('level must be one of A1, A2, B1, B2, C1 or C2.')
  const [stories, topics, readings] = await Promise.all([ctx.store.list<Story>('stories'), topicNames(ctx), ctx.store.list<StoryReading>('storyReading')])
  const readingOf = new Map(readings.map((r) => [r.id, r]))
  const query = foldText(search?.trim() ?? '')
  const wanted = key(tag ?? '')
  const matches = stories
    .filter(inChoice(language))
    .filter((s) => !level || s.level === level)
    .filter((s) => !wanted || s.tags.some((t) => key(t) === wanted))
    .filter((s) => !query || foldText([s.title, s.text, s.translation ?? ''].join('\n')).includes(query))
    .sort(newestFirst)
  return { ...readIn(language, stories), total: matches.length, offset: range.offset, stories: matches.slice(range.offset, range.offset + range.limit).map((s) => listItem(ctx, s, topics, readingOf.get(s.id))) }
}

export async function readStory({ story: ref, withNotes = false }: ReadStoryParams, ctx: ActionContext): Promise<StoryDetails> {
  if (!ref?.trim()) throw invalid('Name the story: its id from list_stories or its title.')
  const byRefId = await ctx.store.get<Story>('stories', ref.trim())
  const named = byRefId ? [byRefId] : (await ctx.store.list<Story>('stories')).sort(newestFirst).filter((s) => foldText(s.title.trim()) === foldText(ref.trim()))
  if (!named.length) throw new BridgeError('story_not_found', `There is no story "${ref}". Call list_stories to see the stories.`)
  // A title used in several languages is refused with each id and language, and so is one used twice in a language.
  const story = oneNamed(named, 'story title', ref)!
  if (named.length > 1) throw invalid(`${named.length} stories are called "${ref}". Use an id: ${named.map((s) => s.id).join(', ')}.`)
  return {
    ...listItem(ctx, story, await topicNames(ctx), await ctx.store.get<StoryReading>('storyReading', story.id)),
    text: story.text,
    translation: story.translation || undefined,
    wordNotes: withNotes ? (story.words ?? []) : undefined,
  }
}

async function defaultStoryTopicId(ctx: ActionContext): Promise<string | undefined> {
  const [decks, topics] = await Promise.all([sortedDecks(ctx), ctx.store.list<Topic>('topics')])
  return pickStoryTopic(decks, topics.sort(byOrder))
}


/** A teaching note made tidy, or why it cannot be used. An AI app could send anything; the type only covers well-formed calls. */
function cleanStoryWord(note: StoryWord, paragraphs: string[], language: LanguageCode): StoryWord | string {
  const text = (value: unknown, name: string): string => {
    if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is missing.`)
    if (value.length > MAX_STORY_WORD_TEXT) throw new Error(`Keep ${name} under ${MAX_STORY_WORD_TEXT} characters.`)
    return value.trim()
  }
  const optional = (value: unknown, name: string) => (value === undefined || value === null || value === '' ? undefined : text(value, name))
  try {
    if (typeof note.sentence !== 'string' || note.sentence.length > MAX_STORY_SENTENCE) {
      throw new Error(`sentence must be one sentence of the story, under ${MAX_STORY_SENTENCE} characters.`)
    }
    text(note.baseForm, 'baseForm')
    const gender = noteGenderProblem(note, language)
    if (gender) throw new Error(gender)
    if (note.alsoTap !== undefined && !Array.isArray(note.alsoTap)) throw new Error('alsoTap must be a list of words.')
    const { grammar } = note
    const clean: StoryWord = {
      word: text(note.word, 'word'),
      sentence: note.sentence.trim(),
      alsoTap: note.alsoTap?.length ? note.alsoTap.map((word) => text(word, 'alsoTap')) : undefined,
      baseForm: text(note.baseForm, 'baseForm'),
      gender: note.gender,
      nounGender: note.nounGender,
      partOfSpeech: text(note.partOfSpeech, 'partOfSpeech'),
      translation: text(note.translation, 'translation'),
      meaning: optional(note.meaning, 'meaning'),
      grammar: grammar && {
        rule: text(grammar.rule, 'grammar.rule'),
        why: text(grammar.why, 'grammar.why'),
        example: {
          text: text(grammar.example?.text, 'grammar.example.text'),
          translation: text(grammar.example?.translation, 'grammar.example.translation'),
        },
      },
      tip: optional(note.tip, 'tip'),
    }
    return placementProblem(paragraphs, clean, language) ?? clean
  } catch (e) {
    return (e as Error).message
  }
}

/** Sorts a call's teaching notes into the ones to save and the ones to report back. */
function sortStoryWords(words: StoryWord[], text: string, language: LanguageCode) {
  const paragraphs = splitParagraphs(text)
  const saved: StoryWord[] = []
  const skipped: NonNullable<CreateStoryResult['words']>['skipped'] = []
  for (const note of words) {
    const clean = cleanStoryWord(note, paragraphs, language)
    if (typeof clean === 'string') skipped.push({ word: String(note.word ?? ''), sentence: String(note.sentence ?? ''), reason: clean })
    else saved.push(clean)
  }
  return { saved, skipped }
}

export async function createStory({ language: asked, title, text, translation, level, tags, topic, words }: CreateStoryParams, ctx: ActionContext): Promise<CreateStoryResult> {
  const language = requiredLanguage(asked)
  if (!title.trim()) throw invalid('A story needs a title.')
  if (title.length > MAX_STORY_TITLE) throw invalid(`Keep the title under ${MAX_STORY_TITLE} characters.`)
  if (!text.trim()) throw invalid('A story needs text.')
  if (text.length > MAX_STORY_CHARS || (translation?.length ?? 0) > MAX_STORY_CHARS) {
    throw invalid(`Keep the text and the translation under ${MAX_STORY_CHARS} characters each.`)
  }
  if (level !== undefined && !parseLevel(level)) throw invalid('level must be one of A1, A2, B1, B2, C1 or C2.')
  if (words !== undefined && !Array.isArray(words)) throw invalid('words must be a list of notes.')
  if ((words?.length ?? 0) > MAX_STORY_WORDS) throw invalid(`Send at most ${MAX_STORY_WORDS} words. Keep the ones that help most.`)
  const script = translation?.trim() && meaningProblem(language, translation)
  if (script) throw invalid(`The translation: ${script} Nothing was saved.`)

  // The same text in the same language is the same story; in another language it is a new one.
  const existing = (await ctx.store.list<Story>('stories')).sort(byId).find((s) => languageOf(s) === language && s.text === text.trim())
  const notes = words && sortStoryWords(words, text, language)
  const report = notes && { words: { saved: notes.saved.length, skipped: notes.skipped } }
  // A story is a Library item: it counts toward a Library Topic, never a Private topic.
  const linked = topic ? await findTopic(ctx, topic, { library: true }) : undefined
  if (existing) {
    // This is how a story gets better notes, so a call whose notes all failed leaves the old ones alone.
    if (notes?.saved.length) ctx.store.put('stories', { ...existing, words: notes.saved, updatedAt: ctx.now })
    return { story: await describeStory(ctx, existing), created: false, ...report }
  }
  // As the story editor saves a new story.
  const story: Story = {
    ...normalizeStory({
      title,
      text,
      translation,
      level,
      topicId: linked?.id ?? (await defaultStoryTopicId(ctx)),
      tags: [...(tags ?? []), AI_TAG],
      words: notes?.saved,
    }),
    id: ctx.newId(),
    language,
    createdAt: ctx.now,
    updatedAt: ctx.now,
  }
  ctx.store.put('stories', story)
  return { story: await describeStory(ctx, story), created: true, ...report }
}
