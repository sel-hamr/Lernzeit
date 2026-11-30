import { MAX_STORY_WORDS } from './protocol'
import type { Card, StoryLevel } from './types'
import { germanText } from './german'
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
 */

/** Every word of the chosen decks, by how well you know it. */
export interface PromptWords {
  /** Studied, but not known yet: the words a story helps most with. */
  learning: string[]
  /** Known well. */
  known: string[]
  /** Not studied yet, in deck order. */
  upcoming: string[]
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
}

/** Whether a card is a word for the prompt: not a sentence, cloze card or article list such as "der / die / das". */
export const isPromptWord = (card: Card): boolean => card.type === 'word' && !card.german.includes('/')

/**
 * All the words in `cards` (some decks, or all) by how well they are known, each list in deck
 * order. Only word cards count; sentences, cloze cards and article lists such as "der / die / das"
 * are left out.
 */
export function pickPromptWords(cards: Card[], knowledgeOf: (cardId: string) => Knowledge | undefined): PromptWords {
  const words = cards
    .filter(isPromptWord)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((card) => ({ text: germanText(card), knowledge: knowledgeOf(card.id) ?? 'new' }))
  const of = (knowledge: Knowledge) => [...new Set(words.filter((w) => w.knowledge === knowledge).map((w) => w.text))]
  const learning = of('learning')
  const known = of('known').filter((w) => !learning.includes(w))
  const upcoming = of('new').filter((w) => !learning.includes(w) && !known.includes(w))
  return { learning, known, upcoming }
}

/** How many practice words the prompt offers; Claude uses the level's `practice` count of them. */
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

export type StoryLength = 'short' | 'medium' | 'long'

/** What a story at each CEFR level looks like. The level sets the length, the grammar and how many words to practise. */
interface LevelGuide {
  name: string
  words: Record<StoryLength, number>
  paragraphs: string
  plot: string
  rules: string[]
  /** How many of the practice words the story is built around. */
  practice: number
  /** How many of the next new words the story may bring in. */
  newWords: number
  otherWords: string
}

const LEVEL_GUIDE: Record<StoryLevel, LevelGuide> = {
  A1: {
    name: 'beginner',
    words: { short: 80, medium: 120, long: 170 },
    paragraphs: '3 to 5 short paragraphs',
    plot: 'Someone wants something, a small problem or surprise gets in the way, and it ends well.',
    rules: [
      'Short sentences of 4 to 8 words, one idea each.',
      'Present tense only. Modal verbs such as können and möchten are fine.',
      'Main clauses only. Link ideas with und, aber, oder and dann.',
      'Short lines of dialogue are welcome: they make a story come alive and are easy to read.',
      'Repeat key words instead of using synonyms.',
    ],
    practice: 6,
    newWords: 3,
    otherWords: 'Any other word must be one of the most common words of the language.',
  },
  A2: {
    name: 'elementary',
    words: { short: 120, medium: 180, long: 250 },
    paragraphs: '3 to 5 paragraphs',
    plot: 'Someone wants something, a problem or misunderstanding comes up, and it is solved in a nice or funny way.',
    rules: [
      'Sentences of up to 12 words.',
      'Present tense, and Perfekt for what happened. War and hatte are fine.',
      'A few clauses with weil, dass or wenn; keep most sentences simple.',
      'Some simple dialogue.',
    ],
    practice: 8,
    newWords: 5,
    otherWords: 'Other words should be common and simple.',
  },
  B1: {
    name: 'intermediate',
    words: { short: 150, medium: 250, long: 350 },
    paragraphs: '4 or 5 paragraphs',
    plot: 'A real story with a clear beginning, middle and end, and a turn the reader does not see coming.',
    rules: [
      'Clear sentences of up to 18 words, with some subordinate and relative clauses.',
      'Tell the story in Präteritum; use Perfekt in dialogue.',
      'Include some dialogue and some feelings and opinions.',
    ],
    practice: 10,
    newWords: 8,
    otherWords: 'Other words should suit level B1.',
  },
  B2: {
    name: 'upper intermediate',
    words: { short: 250, medium: 400, long: 550 },
    paragraphs: '4 to 6 paragraphs',
    plot: 'A real story with tension and a satisfying end.',
    rules: [
      'Natural, varied sentences, some of them long.',
      'All tenses, the passive and Konjunktiv II where they sound natural.',
      'A wider vocabulary, with some common idioms.',
    ],
    practice: 12,
    newWords: 12,
    otherWords: 'Other words should suit level B2.',
  },
  C1: {
    name: 'advanced',
    words: { short: 350, medium: 550, long: 750 },
    paragraphs: '5 to 7 paragraphs',
    plot: 'A rich story with characters, tension and a thoughtful end.',
    rules: [
      'Rich, idiomatic German with complex sentences.',
      'Any grammar, including Konjunktiv I in reported speech.',
      'Precise, varied vocabulary, idioms and some figurative language.',
    ],
    practice: 12,
    newWords: 15,
    otherWords: 'Use any other words the story needs.',
  },
  C2: {
    name: 'proficient',
    words: { short: 450, medium: 700, long: 1000 },
    paragraphs: '5 to 8 paragraphs',
    plot: 'A story worth reading for its own sake.',
    rules: ['Write like a skilled native author, in any style or register.', 'Nuanced vocabulary, idioms, wordplay and literary devices are welcome.'],
    practice: 12,
    newWords: 15,
    otherWords: 'Use any other words the story needs.',
  },
}

/** About how many words a story of this level and length has. */
export function storyWordCount(level: StoryLevel, length: StoryLength): number {
  return LEVEL_GUIDE[level].words[length]
}

/** How many of the practice words a story at this level is built around. */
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

/** The theme as one line for the prompt: spaces and line breaks squeezed, no full stop at the end. */
export function themeLine(theme: string): string {
  return theme.replace(/\s+/g, ' ').replace(/[\s.]+$/, '').trim()
}

export interface StoryPromptInput {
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
export function buildStoryPrompt({ level, length, theme, words }: StoryPromptInput): string {
  const guide = LEVEL_GUIDE[level]
  const topic = themeLine(theme)
  const { practice, practiceNew, known, fresh } = words
  const lines = [
    `I am learning German at level ${level} (${guide.name}). Please write me a short story to read, and save it in Lernzeit. Write it right away, without asking me questions first.`,
    '',
    'THE STORY',
    topic
      ? `- Topic: ${topic}.`
      : `- Topic: your choice. Pick one specific, fresh situation${practice.length ? ' in which several of my practice words fit naturally' : ''}, not a generic daily routine.`,
    `- About ${guide.words[length]} words, in ${guide.paragraphs}, with a short German title.`,
    `- ${guide.plot}`,
    '',
    'MAKE IT A STORY, NOT A TEXTBOOK TEXT',
    '- One main character with a name, who wants something concrete.',
    '- Start in the middle of the action. Never open with an introduction such as "Das ist Anna. Sie ist 25 Jahre alt."',
    '- Show what happens through actions and dialogue. Every sentence moves the story on.',
    '- Give it a small surprise, a funny moment or a warm one, and an ending that pays off. No moral and no summary at the end.',
    '- Never list things just to use words.',
    '- Give it the mood of its genre: magic and wonder for fantasy, a creepy feeling for horror (spooky, never gory), clues and a fair solution for a mystery, laughs for a comedy. A well-known tale or legend is retold in your own words, with a fresh twist.',
    '',
    `LANGUAGE FOR LEVEL ${level}`,
    ...guide.rules.map((rule) => `- ${rule}`),
  ]
  if (practice.length || known.length || fresh.length) lines.push('', 'MY WORDS')
  if (practice.length) {
    const count = Math.min(guide.practice, practice.length)
    const which = !practiceNew ? 'the ones I am learning now' : practiceNew === practice.length ? 'the next ones in my deck' : 'the ones I am learning now and the next ones in my deck'
    lines.push(
      practice.length > count
        ? `- Practice words, ${which}: ${practice.join(', ')}. Choose the ${count} that fit the story best and use each at least once, twice if it is natural, in a sentence that makes its meaning clear. Leave the others out; never force a word in.`
        : `- Practice words, ${which}: ${practice.join(', ')}. Use each one that fits the story, twice if it is natural, in a sentence that makes its meaning clear. Never force a word in.`,
    )
  }
  if (known.length) lines.push(`- Words I already know, use them freely: ${known.join(', ')}.`)
  if (fresh.length) lines.push(`- You may bring in up to ${guide.newWords} of the next words in my deck: ${fresh.join(', ')}.`)
  lines.push(
    `- ${guide.otherWords} Names are fine.`,
    '',
    'BEFORE YOU SAVE',
    `- Read the story again as a level ${level} learner. Make every sentence correct, natural German, and replace any word or grammar above the level.`,
    '- Write an English translation that matches the German paragraph by paragraph.',
    `- Write a teaching note in English for every word I need help with, up to ${MAX_STORY_WORDS} notes, following the create_story tool: like a patient teacher, with very simple words. Every practice word you used and every hard word or word whose form changes gets a full note with grammar. Simple words that only need a translation get a short note. Skip names and words I surely know at this level.`,
    '',
    'SAVE IT IN LERNZEIT',
    'Save the story with the Lernzeit create_story tool:',
    '- title: the German title',
    `- level: ${level}`,
    '- text: the German story, with an empty line between paragraphs',
    '- translation: the English translation, with the same paragraphs',
    '- words: the teaching notes',
    'Then reply in two short lines: the title, and which practice words you used. Do not repeat the story or the notes; I read them in Lernzeit.',
    'If the create_story tool is not available, show me the story and tell me to connect Lernzeit to Claude: Settings → Claude in Lernzeit on the web.',
  )
  return lines.join('\n')
}
