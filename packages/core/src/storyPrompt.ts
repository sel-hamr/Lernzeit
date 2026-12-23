import { MAX_STORY_WORDS } from './protocol'
import type { Card, StoryLevel } from './types'
import { ARABIC_FOR_CLAUDE, learningLanguage, type LanguageCode } from './languages'
import { cardText } from './wordCards'
import type { Knowledge } from './reader'
import { parseLevel, STORY_LEVELS } from './stories'

/*
 * A prompt that asks Claude for a story built from a deck's words. The app writes the words into
 * the prompt, and Claude saves the story with create_story.
 *
 * A story is only as good as the room it has to be a story. Listing a whole deck (800 words for a
 * 60-word story) made Claude cram unrelated words into stilted sentences. So the prompt holds a
 * small pool of practice words, the words being learned now, and lets Claude pick the ones that
 * fit one situation; known words are a short sample to lean on, and only the next few new words
 * are offered.
 *
 * When you pick decks, though, the story is for those words: every word of the picked decks goes
 * in, and Claude must use each one, however many there are. The story grows to make room for them.
 *
 * The prompt is one template, filled in per Learning language (docs/languages.md, "The story prompt
 * and Claude texts"): its name, the grammar of each level, the opening not to use and how a word
 * may change its form. English is explained in simple Modern Standard Arabic.
 */

/** Every word of the chosen decks, by how well you know it. */
export interface PromptWords {
  /** Studied, but not known yet: the words a story helps most with. */
  learning: string[]
  /** Known well. */
  known: string[]
  /** Not studied yet, in deck order. */
  upcoming: string[]
  /** Every word, the decks mixed in turn, so the list starts with words from every deck. */
  all: string[]
}

/** The words that go into one prompt, chosen from PromptWords for a level. */
export interface StoryWords {
  /** The pool the story is built around; Claude uses the ones that fit. */
  practice: string[]
  /** How many of the practice words, at the end, are not studied yet: the next words of the deck. */
  practiceNew: number
  /** A sample of known words Claude may lean on freely. */
  known: string[]
  /** The next new words Claude may bring in, a few at most. */
  fresh: string[]
  /** Claude must use every practice word: they are the words of the decks you picked. */
  useAll?: boolean
}

/** Whether a card is a word for the prompt: not a sentence, cloze card or article list such as "der / die / das". */
export const isPromptWord = (card: Card): boolean => card.type === 'word' && !card.german.includes('/')

/**
 * All the words in `cards` (some decks, or all) by how well they are known, each list in deck
 * order. Only word cards count; sentences, cloze cards and article lists such as "der / die / das"
 * are left out.
 */
export function pickPromptWords(cards: Card[], knowledgeOf: (cardId: string) => Knowledge | undefined, language: LanguageCode): PromptWords {
  const sorted = cards.filter(isPromptWord).sort((a, b) => a.createdAt - b.createdAt)
  const words = sorted.map((card) => ({ text: cardText(card, language), knowledge: knowledgeOf(card.id) ?? 'new' }))
  const of = (knowledge: Knowledge) => [...new Set(words.filter((w) => w.knowledge === knowledge).map((w) => w.text))]
  const learning = of('learning')
  const known = of('known').filter((w) => !learning.includes(w))
  const upcoming = of('new').filter((w) => !learning.includes(w) && !known.includes(w))
  // One word from each deck in turn, each deck in its own order.
  const byDeck = new Map<string, string[]>()
  for (const card of sorted) byDeck.set(card.deckId, [...(byDeck.get(card.deckId) ?? []), cardText(card, language)])
  const lists = [...byDeck.values()]
  const mixed: string[] = []
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) mixed.push(l[i])
  return { learning, known, upcoming, all: [...new Set(mixed)] }
}

/** How many practice words the prompt offers; Claude uses as many as fit, at least the level's `practice` count. */
export const PRACTICE_POOL = 20
/** How many known words the prompt lists, so it stays short. */
export const KNOWN_SAMPLE = 60

/** A small seeded random number generator (mulberry32), so a prompt stays the same until you shuffle. */
function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function sample<T>(items: readonly T[], count: number, next: () => number): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, count)
}

/**
 * The words for one story: a random pool of learning words, topped up with the next new words
 * when few are being learned; a random sample of known words; and the next few new words. The
 * same seed gives the same words, a new seed a new mix.
 */
export function chooseStoryWords(words: PromptWords, level: StoryLevel, seed: number): StoryWords {
  const next = random(seed)
  const practice = sample(words.learning, PRACTICE_POOL, next)
  // Few words being learned: the next new words of the deck fill the pool, so the story teaches them.
  const topUp = words.upcoming.slice(0, PRACTICE_POOL - practice.length)
  practice.push(...topUp)
  const known = sample(words.known, KNOWN_SAMPLE, next)
  const fresh = words.upcoming.slice(topUp.length, topUp.length + LEVEL_GUIDE[level].newWords * 2)
  return { practice, practiceNew: topUp.length, known, fresh }
}

/**
 * The words of the decks you picked, for a story that uses every one of them. Known words outside
 * the list are none here, since every word of the decks is in it.
 */
export function chooseDeckWords(words: PromptWords): StoryWords {
  return { practice: [...words.all], practiceNew: 0, known: [], fresh: [], useAll: true }
}

export type StoryLength = 'short' | 'medium' | 'long'

/** What a story at each CEFR level looks like. The level sets the length, the grammar and how many words to practise. */
interface LevelGuide {
  name: string
  words: Record<StoryLength, number>
  paragraphs: string
  plot: string
  /** The fewest practice words the story uses; Claude uses as many more as fit. */
  practice: number
  /** How many of the next new words the story may bring in. */
  newWords: number
  /** About how many story words each word Claude must use needs, so the story does not turn into a list. */
  room: number
  otherWords: string
}

const LEVEL_GUIDE: Record<StoryLevel, LevelGuide> = {
  A1: {
    name: 'beginner',
    words: { short: 80, medium: 120, long: 170 },
    paragraphs: '3 to 5 short paragraphs',
    plot: 'Someone wants something, a small problem or surprise gets in the way, and it ends well.',
    practice: 6,
    room: 8,
    newWords: 3,
    otherWords: 'Any other word must be one of the most common words of the language.',
  },
  A2: {
    name: 'elementary',
    words: { short: 120, medium: 180, long: 250 },
    paragraphs: '3 to 5 paragraphs',
    plot: 'Someone wants something, a problem or misunderstanding comes up, and it is solved in a nice or funny way.',
    practice: 8,
    room: 9,
    newWords: 5,
    otherWords: 'Other words should be common and simple.',
  },
  B1: {
    name: 'intermediate',
    words: { short: 150, medium: 250, long: 350 },
    paragraphs: '4 or 5 paragraphs',
    plot: 'A real story with a clear beginning, middle and end, and a turn the reader does not see coming.',
    practice: 10,
    room: 10,
    newWords: 8,
    otherWords: 'Other words should suit level B1.',
  },
  B2: {
    name: 'upper intermediate',
    words: { short: 250, medium: 400, long: 550 },
    paragraphs: '4 to 6 paragraphs',
    plot: 'A real story with tension and a satisfying end.',
    practice: 12,
    room: 11,
    newWords: 12,
    otherWords: 'Other words should suit level B2.',
  },
  C1: {
    name: 'advanced',
    words: { short: 350, medium: 550, long: 750 },
    paragraphs: '5 to 7 paragraphs',
    plot: 'A rich story with characters, tension and a thoughtful end.',
    practice: 12,
    room: 11,
    newWords: 15,
    otherWords: 'Use any other words the story needs.',
  },
  C2: {
    name: 'proficient',
    words: { short: 450, medium: 700, long: 1000 },
    paragraphs: '5 to 8 paragraphs',
    plot: 'A story worth reading for its own sake.',
    practice: 12,
    room: 11,
    newWords: 15,
    otherWords: 'Use any other words the story needs.',
  },
}

/** What the story prompt says that depends on the Learning language. */
interface StoryLanguage {
  /** The grammar of each level, as lines of the prompt. */
  levels: Record<StoryLevel, string[]>
  /** Lines every level gets, after the level's own. */
  style: string[]
  /** An opening that reads like a textbook, which the story must not start with. */
  opening: string
  /** How a word of the list may change its form in a sentence. */
  forms: string
}

/** German's levels are the ones the prompt had before there were several languages. */
const STORY_LANGUAGES: Record<LanguageCode, StoryLanguage> = {
  de: {
    levels: {
      A1: [
        'Short sentences of 4 to 8 words, one idea each.',
        'Present tense only. Modal verbs such as können and möchten are fine.',
        'Main clauses only. Link ideas with und, aber, oder and dann.',
        'Short lines of dialogue are welcome: they make a story come alive and are easy to read.',
        'Repeat key words instead of using synonyms.',
      ],
      A2: [
        'Sentences of up to 12 words.',
        'Present tense, and Perfekt for what happened. War and hatte are fine.',
        'A few clauses with weil, dass or wenn; keep most sentences simple.',
        'Some simple dialogue.',
      ],
      B1: [
        'Clear sentences of up to 18 words, with some subordinate and relative clauses.',
        'Tell the story in Präteritum; use Perfekt in dialogue.',
        'Include some dialogue and some feelings and opinions.',
      ],
      B2: [
        'Natural, varied sentences, some of them long.',
        'All tenses, the passive and Konjunktiv II where they sound natural.',
        'A wider vocabulary, with some common idioms.',
      ],
      C1: [
        'Rich, idiomatic German with complex sentences.',
        'Any grammar, including Konjunktiv I in reported speech.',
        'Precise, varied vocabulary, idioms and some figurative language.',
      ],
      C2: ['Write like a skilled native author, in any style or register.', 'Nuanced vocabulary, idioms, wordplay and literary devices are welcome.'],
    },
    style: [],
    opening: 'Das ist Anna. Sie ist 25 Jahre alt.',
    forms: 'conjugate a verb, decline a noun',
  },
  fr: {
    levels: {
      A1: [
        'Short sentences of 4 to 8 words, one idea each.',
        'Présent only. Pouvoir and vouloir are fine.',
        'Main clauses only. Link ideas with et, mais, ou and puis.',
        'Short lines of dialogue are welcome: they make a story come alive and are easy to read.',
        'Repeat key words instead of using synonyms.',
      ],
      A2: [
        'Sentences of up to 12 words.',
        "Présent, and passé composé for what happened. Futur proche, c'était and il y avait are fine.",
        'A few clauses with parce que, que, quand or si; keep most sentences simple.',
        'Some simple dialogue.',
      ],
      B1: [
        'Clear sentences of up to 18 words, with some subordinate clauses and simple relative clauses.',
        'Tell the story in passé composé and imparfait. Futur simple and the polite conditionnel are fine.',
        'Include some dialogue and some feelings and opinions.',
      ],
      B2: [
        'Natural, varied sentences, some of them long.',
        'All tenses, the plus-que-parfait, the passive, the conditionnel and the subjonctif where they sound natural.',
        'A wider vocabulary, with some common idioms.',
      ],
      C1: [
        'Rich, idiomatic French with complex sentences.',
        'Any grammar, including the passé simple and reported speech.',
        'Precise, varied vocabulary, idioms and some figurative language.',
      ],
      C2: ['Write like a skilled native author, in any style or register.', 'Nuanced vocabulary, idioms, wordplay and literary devices are welcome.'],
    },
    style: [],
    opening: 'Voici Léa. Elle a 25 ans.',
    forms: 'conjugate a verb, make an adjective agree',
  },
  en: {
    levels: {
      A1: [
        'Short sentences of 4 to 8 words, one idea each.',
        'Present simple and present continuous only. Can and want to are fine.',
        'Main clauses only. Link ideas with and, but, or and then.',
        'Short lines of dialogue are welcome: they make a story come alive and are easy to read.',
        'Repeat key words instead of using synonyms.',
      ],
      A2: [
        'Sentences of up to 12 words.',
        'Present tenses, and past simple for what happened. Going to is fine.',
        'A few clauses with because, that, when or if; keep most sentences simple.',
        'Some simple dialogue.',
      ],
      B1: [
        'Clear sentences of up to 18 words, with some subordinate and relative clauses.',
        'Tell the story in past simple and past continuous; use present perfect in dialogue. Will is fine.',
        'Include some dialogue and some feelings and opinions.',
      ],
      B2: [
        'Natural, varied sentences, some of them long.',
        'All tenses, the past perfect, the passive, conditionals and phrasal verbs where they sound natural.',
        'A wider vocabulary, with some common idioms.',
      ],
      C1: [
        'Rich, idiomatic English with complex sentences.',
        'Any grammar, including inversion, mixed conditionals and reported speech.',
        'Precise, varied vocabulary, idioms and some figurative language.',
      ],
      C2: ['Write like a skilled native author, in any style or register.', 'Nuanced vocabulary, idioms, wordplay and literary devices are welcome.'],
    },
    style: ['Use American spelling.'],
    opening: 'This is Emma. She is 25 years old.',
    forms: 'conjugate a verb, put a noun in the plural',
  },
}

/**
 * About how many words a story of this level and length has. With `mustUse` words that all have
 * to be in it, the story grows to give each one room.
 */
export function storyWordCount(level: StoryLevel, length: StoryLength, mustUse = 0): number {
  const guide = LEVEL_GUIDE[level]
  // A longer story gives each word more room, so the three lengths stay apart.
  const room = mustUse * guide.room * ROOM_BY_LENGTH[length]
  return Math.max(guide.words[length], Math.ceil(room / 10) * 10)
}

const ROOM_BY_LENGTH: Record<StoryLength, number> = { short: 1, medium: 1.25, long: 1.5 }

/** The fewest practice words a story at this level uses; Claude uses as many more as fit. */
export function practiceCount(level: StoryLevel): number {
  return LEVEL_GUIDE[level].practice
}

const LENGTHS: readonly StoryLength[] = ['short', 'medium', 'long']

/** The level and length you chose last time, which the AI story form starts with. */
export interface StoryChoices {
  level: StoryLevel
  length: StoryLength
}

/**
 * The choices to start the form with: the ones saved last time, else the highest level installed
 * from the pack (your level, most likely), else A1, and a short story.
 */
export function storyChoices(saved: unknown, installed: readonly StoryLevel[]): StoryChoices {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Partial<Record<keyof StoryChoices, unknown>>
  const highest = STORY_LEVELS.filter((l) => installed.includes(l)).at(-1)
  const level = (typeof s.level === 'string' && parseLevel(s.level)) || highest || 'A1'
  const length = LENGTHS.find((l) => l === s.length) ?? 'short'
  return { level, length }
}

/** The device key under which the story form keeps one of its choices (level and length, or Decks) for one Learning language. */
export function storyFormKey(key: string, code: LanguageCode): string {
  return `${key}:${code}`
}

/**
 * A choice the story form saved on the device for one Learning language. Before there was one per
 * language it was saved under `key` alone, and that becomes German's.
 */
export function readStoryForm<T>(read: (key: string) => T | null | undefined, key: string, code: LanguageCode): T | null | undefined {
  const saved = read(storyFormKey(key, code))
  return saved ?? (code === 'de' ? read(key) : saved)
}

/** The theme as one line for the prompt: spaces and line breaks squeezed, no full stop at the end. */
export function themeLine(theme: string): string {
  return theme.replace(/\s+/g, ' ').replace(/[\s.]+$/, '').trim()
}

export interface StoryPromptInput {
  /** The Learning language the story is written in. */
  language: LanguageCode
  level: StoryLevel
  length: StoryLength
  /** What the story is about; empty lets Claude choose one that fits the words. */
  theme: string
  words: StoryWords
}

/**
 * The prompt for Claude, in plain sections. It asks for a real story first and the words second,
 * and ends by asking Claude to save it with create_story, so it shows up in Lernzeit by itself.
 */
export function buildStoryPrompt({ language, level, length, theme, words }: StoryPromptInput): string {
  const guide = LEVEL_GUIDE[level]
  const { name, meaning } = learningLanguage(language)
  const { levels, style, opening, forms } = STORY_LANGUAGES[language]
  const arabic = meaning.code === 'ar'
  const topic = themeLine(theme)
  const { practice, practiceNew, known, fresh, useAll = false } = words
  const mustUse = useAll && practice.length > 0
  const total = storyWordCount(level, length, mustUse ? practice.length : 0)
  const longer = total > guide.words[length]
  const lines = [
    `I am learning ${name} at level ${level} (${guide.name}). Please write me a short story to read, and save it in Lernzeit. Write it right away, without asking me questions first.`,
    '',
    'THE STORY',
    topic
      ? `- Topic: ${topic}.`
      : `- Topic: your choice. Pick one specific, fresh situation${practice.length ? ` in which ${mustUse ? 'all of my words' : 'many of my practice words'} fit naturally` : ''}, not a generic daily routine.`,
    longer
      ? `- About ${total} words, long enough for all my words, in as many paragraphs as it needs, with a short ${name} title.`
      : `- About ${total} words, in ${guide.paragraphs}, with a short ${name} title.`,
    `- ${guide.plot}`,
    `- Unless the topic says otherwise, set the story where ${name} is spoken, and change any names that do not fit there.`,
    '',
    'MAKE IT A STORY, NOT A TEXTBOOK TEXT',
    '- One main character with a name, who wants something concrete.',
    `- Start in the middle of the action. Never open with an introduction such as "${opening}"`,
    '- Show what happens through actions and dialogue. Every sentence moves the story on.',
    '- Give it a small surprise, a funny moment or a warm one, and an ending that pays off. No moral and no summary at the end.',
    '- Never list things just to use words.',
    '- Give it the mood of its genre: magic and wonder for fantasy, a creepy feeling for horror (spooky, never gory), clues and a fair solution for a mystery, laughs for a comedy. A well-known tale or legend is retold in your own words, with a fresh twist.',
    '',
    `LANGUAGE FOR LEVEL ${level}`,
    ...[...levels[level], ...style].map((rule) => `- ${rule}`),
  ]
  if (practice.length || known.length || fresh.length) lines.push('', 'MY WORDS')
  if (mustUse) {
    lines.push(
      `- The words of my decks, ${practice.length} in all: ${practice.join(', ')}. Use every one of them at least once, each in a sentence that makes its meaning clear. Change a word's form when the sentence needs it (${forms}). This matters most: the story is not finished while one of these words is missing.`,
    )
  } else if (practice.length) {
    const count = Math.min(guide.practice, practice.length)
    const which = !practiceNew ? 'the ones I am learning now' : practiceNew === practice.length ? 'the next ones in my deck' : 'the ones I am learning now and the next ones in my deck'
    lines.push(
      practice.length > count
        ? `- Practice words, ${which}: ${practice.join(', ')}. Use as many of them as you can, all of them if the story allows and at least ${count}. Build the story around them, and use each in a sentence that makes its meaning clear, twice if it is natural. The story must still read naturally: leave out only the words that truly do not fit.`
        : `- Practice words, ${which}: ${practice.join(', ')}. Use all of them if you can, each in a sentence that makes its meaning clear, twice if it is natural. The story must still read naturally: leave out only a word that truly does not fit.`,
    )
  }
  if (known.length) lines.push(`- Words I already know, use them freely: ${known.join(', ')}.`)
  if (fresh.length) lines.push(`- You may bring in up to ${guide.newWords} of the next words in my deck: ${fresh.join(', ')}.`)
  lines.push(
    `- ${guide.otherWords} Names are fine.`,
    '',
    'BEFORE YOU SAVE',
    `- Read the story again as a level ${level} learner. Make every sentence correct, natural ${name}, and replace any word or grammar above the level.`,
    ...(mustUse ? [`- Go through my ${practice.length} words one by one and check that each one is in the story. Work in any that is missing.`] : []),
    `- Write an ${meaning.name} translation${arabic ? ', in simple Modern Standard Arabic and not a dialect,' : ''} that matches the ${name} paragraph by paragraph.`,
    `- Write a teaching note ${arabic ? `in ${ARABIC_FOR_CLAUDE},` : `in ${meaning.name}`} for every word I need help with, up to ${MAX_STORY_WORDS} notes, following the create_story tool: like a patient teacher, with very simple words. ${mustUse ? 'Every word of my list' : 'Every practice word you used'} and every hard word or word whose form changes gets a full note with grammar. Simple words that only need a translation get a short note. Skip names and words I surely know at this level.`,
    '',
    'SAVE IT IN LERNZEIT',
    'Save the story with the Lernzeit create_story tool:',
    `- title: the ${name} title`,
    `- level: ${level}`,
    `- language: ${language}`,
    `- text: the ${name} story, with an empty line between paragraphs`,
    `- translation: the ${meaning.name} translation, with the same paragraphs`,
    '- words: the teaching notes',
    mustUse
      ? 'Then reply in two short lines: the title, and that every one of my words is in the story. Do not repeat the story or the notes; I read them in Lernzeit.'
      : 'Then reply in two short lines: the title, and which practice words you used. Do not repeat the story or the notes; I read them in Lernzeit.',
    'If the create_story tool is not available, show me the story and tell me to connect Lernzeit to Claude: Settings → Claude in Lernzeit on the web.',
  )
  return lines.join('\n')
}
