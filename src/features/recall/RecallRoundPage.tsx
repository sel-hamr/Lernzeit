import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { BookOpen } from 'lucide-react'
import { KeepLanguage } from '@/app/learningLanguage'
import { buttonClass } from '@/components/ui/buttonClass'
import { EmptyState, Section } from '@/components/ui/primitives'
import { useStory } from '@/data/hooks'
import { useVocabulary } from '@/features/stories/vocabulary'
import { languageOf } from '@lernzeit/core/languages'
import { MIN_RECALL_GAPS, pickRecallGaps } from '@lernzeit/core/storyRecall'
import type { StoryWithReading } from '@lernzeit/core/types'
import { RecallRound } from './RecallRound'
import { gapsOfStory } from './useRecallStories'

function Notice({ title, to, label, children }: { title: string; to: string; label: string; children: ReactNode }) {
  return (
    <Section>
      <EmptyState
        icon={<BookOpen size={20} strokeWidth={1.6} />}
        title={title}
        action={
          <Link to={to} className={buttonClass({ variant: 'primary', size: 'lg', className: 'min-h-10' })}>
            {label}
          </Link>
        }
      >
        {children}
      </EmptyState>
    </Section>
  )
}

function StoryRound({ story }: { story: StoryWithReading }) {
  const vocabulary = useVocabulary()
  const [round, setRound] = useState(0)
  if (!vocabulary.loaded) return <div className="h-40" aria-busy="true" />
  // The first render of a round fixes its gaps; a sync during it changes nothing.
  return <RoundOrNotice key={round} story={story} pick={() => pickRecallGaps(gapsOfStory(story, vocabulary))} onAgain={() => setRound((n) => n + 1)} />
}

function RoundOrNotice({ story, pick, onAgain }: { story: StoryWithReading; pick: () => ReturnType<typeof pickRecallGaps>; onAgain: () => void }) {
  const [gaps] = useState(pick)
  if (gaps.length < MIN_RECALL_GAPS) {
    return (
      <Notice title="This story has too few words from the decks" to="/recall" label="Other stories">
        The missing words come from the cards in the decks.
      </Notice>
    )
  }
  return <RecallRound story={story} gaps={gaps} onAgain={onAgain} />
}

/** A round on one story, in the story's own Learning language. */
export default function RecallRoundPage() {
  const { storyId } = useParams()
  const story = useStory(storyId)
  if (story === undefined) return <div className="h-40" aria-busy="true" />
  if (story === null) {
    return (
      <Notice title="This story is not here" to="/recall" label="Story recall">
        It may have been deleted.
      </Notice>
    )
  }
  if (!story.readCount) {
    return (
      <Notice title="Read this story first" to={`/stories/${story.id}`} label="Read the story">
        Then fill in its missing words here.
      </Notice>
    )
  }
  return (
    <KeepLanguage key={story.id} language={languageOf(story)}>
      <StoryRound story={story} />
    </KeepLanguage>
  )
}
