import { useMemo } from 'react'
import { MIN_RECALL_GAPS, pickRecallGaps, recallGaps, recallStories, type RecallGap, type RecallScore, type RecallStory } from '@lernzeit/core/storyRecall'
import { splitParagraphs } from '@lernzeit/core/reader'
import { parseDateKey } from '@lernzeit/core/time'
import type { Story, StoryWithReading } from '@lernzeit/core/types'
import { useLanguage, useStories, useToday } from '@/data/hooks'
import { useLocalResults } from '@/data/localProgress'
import type { Vocabulary } from '@/features/stories/vocabulary'

/** Every gap of a story, from the cards of the page's Learning language. */
export function gapsOfStory(story: Pick<Story, 'text' | 'words'>, vocabulary: Vocabulary): RecallGap[] {
  return recallGaps({ paragraphs: splitParagraphs(story.text), notes: story.words, lexicon: vocabulary.lexicon, cards: vocabulary.cards, knowledge: vocabulary.knowledge })
}

export interface OfferedStory extends RecallStory<StoryWithReading> {
  /** How many words a round asks. */
  gaps: number
  /** How the last round went, on this device. */
  score?: RecallScore
}

/** The stories to recall, the best one first, with every story and how many were read. Undefined while loading. */
export function useRecallStories(vocabulary: Vocabulary): { offered: OfferedStory[]; read: number; stories: StoryWithReading[] } | undefined {
  const { code } = useLanguage()
  const stories = useStories()
  const scores = useLocalResults<RecallScore>('recall', code)
  const dayStart = parseDateKey(useToday()).getTime()
  // Finding gaps takes a moment, and an answer or a new score does not change them.
  const gaps = useMemo(
    () => (stories && vocabulary.loaded ? new Map(stories.filter((s) => s.readCount > 0).map((s) => [s.id, pickRecallGaps(gapsOfStory(s, vocabulary)).length])) : undefined),
    [stories, vocabulary],
  )
  return useMemo(() => {
    if (!stories || !scores || !gaps) return undefined
    const offered = recallStories(stories, scores, dayStart)
      .map((item) => ({ ...item, gaps: gaps.get(item.story.id) ?? 0, score: scores[item.story.id] }))
      .filter((item) => item.gaps >= MIN_RECALL_GAPS)
    return { offered, read: gaps.size, stories }
  }, [stories, scores, gaps, dayStart])
}
