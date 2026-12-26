/*
 * How a story is saved: the story editor and the AI's create_story
 * share these rules. And how the list of stories is ordered for a User.
 */
import type { Coverage } from './reader'
import type { Deck, Story, StoryLevel, Topic } from './types'

export const STORY_LEVELS: StoryLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

export type StoryInput = Pick<Story, 'title' | 'text' | 'translation' | 'level' | 'topicId' | 'tags' | 'words'>

/** "a2 " -> "A2"; anything else -> undefined. */
export function parseLevel(value: string | undefined): StoryLevel | undefined {
  const level = value?.trim().toUpperCase()
  return STORY_LEVELS.find((l) => l === level)
}

/** Reading time goes to the topic of the first deck that has one (the language's, out of the box), else the first topic. */
export function pickStoryTopic(decks: Pick<Deck, 'topicId'>[], topics: Pick<Topic, 'id' | 'archived'>[]): string | undefined {
  const active = topics.filter((t) => !t.archived)
  return decks.map((d) => d.topicId).find((id) => active.some((t) => t.id === id)) ?? active[0]?.id
}

/** A story's fields as they are saved: trimmed, a known level, tags without blanks or repeats. */
export function normalizeStory(input: StoryInput): StoryInput {
  return {
    title: input.title.trim(),
    text: input.text.trim(),
    translation: input.translation?.trim() || undefined,
    level: parseLevel(input.level),
    topicId: input.topicId || undefined,
    tags: [...new Set(input.tags.map((t) => t.trim()).filter(Boolean))],
    // Left out when there are none, so saving from the editor keeps the story's notes.
    ...(input.words?.length ? { words: input.words } : {}),
  }
}

/** The levels the stories have, easiest first, with how many stories each has. */
export function storyLevels(stories: readonly Pick<Story, 'level'>[]): { level: StoryLevel; count: number }[] {
  return STORY_LEVELS.map((level) => ({ level, count: stories.filter((s) => s.level === level).length })).filter((l) => l.count > 0)
}

const levelRank = (level?: StoryLevel) => (level ? STORY_LEVELS.indexOf(level) : STORY_LEVELS.length)

/**
 * The stories the User can read best come first: by the share of words they know or are learning,
 * then by the share in their decks, then by level.
 */
export function byReadability<S extends Pick<Story, 'level'>>(stories: readonly S[], coverageOf: (story: S) => Coverage): S[] {
  return stories
    .map((story) => {
      const c = coverageOf(story)
      const words = c.words || 1
      return { story, familiar: (c.known + c.learning) / words, inDecks: (c.words - c.unknown) / words }
    })
    .sort((a, b) => b.familiar - a.familiar || b.inDecks - a.inDecks || levelRank(a.story.level) - levelRank(b.story.level))
    .map((s) => s.story)
}
