/*
 * Stories over the local library, with the web's rules (src/data/stories.ts): saving keeps a
 * story's notes, opening and finishing are not edits of the story but the User's own reading state
 * (Progress, `storyReading`; see core's personal.ts), joined onto the story for the screens. Words
 * added from the reader are cards tagged incomplete and story.
 */
import { inLanguage, learningLanguage, type LanguageCode } from '@lernzeit/core/languages'
import { storyReadingWith, withStoryReading, withStoryReadings } from '@lernzeit/core/personal'
import { normalizeStory, pickStoryTopic, type StoryInput } from '@lernzeit/core/stories'
import type { Card, Deck, NounGender, Story, StoryReading, StoryWithReading, Topic } from '@lernzeit/core/types'
import { useMemo } from 'react'
import { createDeck, INCOMPLETE_TAG, saveCard, useCards, useReviews } from '../cards/data'
import { newId } from '../data/ids'
import { useInLanguage, useLanguage } from '../data/learningLanguage'
import type { LocalLibrary } from '../store/library'
import { useLiveQuery } from '../store/live'
import { buildVocabulary, sortStories, type Vocabulary } from './model'

export const STORY_TAG = 'story'

/** Where a word was read when it is added as a card: in a story, or in one of the User's Sentences. */
export type WordSource = 'story' | 'sentence'

/** Every story with the signed-in User's reading state, newest first. */
export const readStories = (library: LocalLibrary): StoryWithReading[] => sortStories(withStoryReadings(library.list<Story>('stories'), library.list<StoryReading>('storyReading')))

/** The story with the User's reading state, undefined when there is no such story. */
export function readStory(library: LocalLibrary, id: string): StoryWithReading | undefined {
  const story = library.get<Story>('stories', id)
  return story ? withStoryReading(story, library.get<StoryReading>('storyReading', id)) : undefined
}

/** The stories of this screen's Learning language. */
export const useStories = (): StoryWithReading[] => useInLanguage(useLiveQuery(['stories', 'storyReading'], readStories, []))
export const useStory = (id: string): StoryWithReading | undefined => useLiveQuery(['stories', 'storyReading'], (l) => readStory(l, id), [id])

export function useVocabulary(): Vocabulary {
  const cards = useCards()
  const reviews = useReviews()
  const { code } = useLanguage()
  return useMemo(() => buildVocabulary(cards, reviews, code), [cards, reviews, code])
}

/** Reading (and grammar, question) time goes to the topic of the first deck that has one, whatever its Learning language, else the first topic. */
export function defaultStoryTopicId(library: LocalLibrary): string | undefined {
  const decks = library.list<Deck>('decks').sort((a, b) => a.order - b.order)
  const topics = library.list<Topic>('topics').sort((a, b) => a.order - b.order)
  return pickStoryTopic(decks, topics)
}

/** A new story gets `language`; an edited one keeps the one it has. */
export function saveStory(library: LocalLibrary, { language, ...input }: StoryInput & { language: LanguageCode }, existingId?: string): Story {
  const data = normalizeStory(input)
  if (!data.title) throw new Error('A story needs a title')
  if (!data.text) throw new Error('A story needs some text')
  return library.write(() => {
    const now = Date.now()
    const previous = existingId ? library.get<Story>('stories', existingId) : undefined
    const story: Story = { ...(previous ?? { language }), ...data, id: previous?.id ?? newId(), createdAt: previous?.createdAt ?? now, updatedAt: now }
    library.put('stories', story)
    return story
  })
}

export function deleteStory(library: LocalLibrary, id: string): void {
  library.write(() => {
    library.remove('stories', id)
    if (library.get('storyReading', id)) library.remove('storyReading', id)
  })
}

function patchReading(library: LocalLibrary, id: string, patch: (reading: StoryReading) => Partial<Omit<StoryReading, 'id' | 'updatedAt'>>) {
  library.write(() => {
    if (library.get('stories', id)) library.put('storyReading', storyReadingWith(id, library.get<StoryReading>('storyReading', id), patch, Date.now()))
  })
}

export const markStoryOpened = (library: LocalLibrary, id: string, now = Date.now()) => patchReading(library, id, () => ({ openedAt: now }))
export const markStoryRead = (library: LocalLibrary, id: string) => patchReading(library, id, (r) => ({ readCount: r.readCount + 1 }))

/**
 * Adds a word from a story (or a Sentence) as a card, with its sentence as the example. With no deck
 * in its `language` yet, one is made. Only a story's words are tagged story.
 */
export function addStoryWord(library: LocalLibrary, input: { language: LanguageCode; german: string; english: string; deckId?: string; sentence: string; partOfSpeech?: string; nounGender?: NounGender; from?: WordSource }): Card {
  return library.write(() => {
    const { language } = input
    const decks = inLanguage(library.list<Deck>('decks'), language).sort((a, b) => a.order - b.order)
    const deckId =
      decks.find((d) => d.id === input.deckId)?.id ?? decks[0]?.id ?? createDeck(library, { name: `${learningLanguage(language).name} words`, language, topicId: library.list<Topic>('topics')[0]?.id }).id
    return saveCard(library, { deckId, type: 'word', english: input.english, german: input.german, partOfSpeech: input.partOfSpeech, nounGender: input.nounGender, exampleDe: input.sentence, tags: input.from === 'sentence' ? [INCOMPLETE_TAG] : [INCOMPLETE_TAG, STORY_TAG] }, { kind: 'keep' })
  })
}
