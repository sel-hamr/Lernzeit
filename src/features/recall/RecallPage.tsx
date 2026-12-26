import { useMemo } from 'react'
import { Link } from 'react-router'
import { ArrowRight, BookOpen, TextCursorInput } from 'lucide-react'
import { LanguageLink } from '@/components/LanguagePicker'
import { buttonClass } from '@/components/ui/buttonClass'
import { Chip, EmptyState, PageHeader, Section } from '@/components/ui/primitives'
import { useLanguage, useLearningText, useToday } from '@/data/hooks'
import { annotateStory, useVocabulary, type Vocabulary } from '@/features/stories/vocabulary'
import { nextStory, storyCandidates } from '@lernzeit/core/dayPlan'
import { count } from '@lernzeit/core/text'
import { dateKey, daysBetween } from '@lernzeit/core/time'
import type { StoryWithReading } from '@lernzeit/core/types'
import { useRecallStories, type OfferedStory } from './useRecallStories'

function seenLabel({ seenAt, today }: OfferedStory, day: string): string | undefined {
  if (today) return 'Seen today'
  if (!seenAt) return undefined
  const days = daysBetween(dateKey(seenAt), day)
  return days === 1 ? 'Seen yesterday' : `Seen ${days} days ago`
}

const lineOf = (item: OfferedStory, day: string) => [count(item.gaps, 'word'), seenLabel(item, day), item.score && `last time ${item.score.right} of ${item.score.total}`].filter(Boolean).join(' · ')

/** The story to recall now. Its Start is the page's main button. */
function BestStory({ item, day }: { item: OfferedStory; day: string }) {
  const learning = useLearningText()
  return (
    <Section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-5 py-5 sm:px-6">
      <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-1.5">
        <div className="flex items-start gap-2">
          <h2 {...learning} className="min-w-0 text-[20px] leading-snug font-semibold tracking-[-0.01em] text-balance">
            {item.story.title}
          </h2>
          {item.story.level && <Chip className="mt-1">{item.story.level}</Chip>}
        </div>
        <p className="text-small text-muted tabular-nums">{lineOf(item, day)}</p>
        {item.today && <p className="text-small text-ink-2">Still fresh in your mind. Better tomorrow, but you can start now.</p>}
      </div>
      <Link to={`/recall/${item.story.id}`} className={buttonClass({ variant: 'primary', size: 'lg', className: 'min-h-10 max-sm:w-full' })}>
        Start
        <ArrowRight size={16} strokeWidth={1.8} aria-hidden />
      </Link>
    </Section>
  )
}

/** Why there is nothing to recall, with a link to the story to read for it. */
function NothingToRecall({ read, stories, vocabulary }: { read: number; stories: StoryWithReading[]; vocabulary: Vocabulary }) {
  const language = useLanguage()
  const learning = useLearningText()
  const story = useMemo(() => nextStory(storyCandidates(stories), (s) => annotateStory(s, vocabulary).coverage), [stories, vocabulary])
  const [title, body] = !vocabulary.cards.size
    ? [`There are no ${language.name} cards yet.`, 'The missing words come from the cards in the decks.']
    : read
      ? ['The stories you read have too few words from the decks.', 'Read another one, then come back.']
      : ['Read a story first, then fill in its missing words here.', 'Tap “Mark as read” at the end of the story.']
  return (
    <Section>
      <EmptyState
        icon={<TextCursorInput size={20} strokeWidth={1.6} />}
        title={title}
        action={
          <Link to={story ? `/stories/${story.id}` : '/stories'} className={buttonClass({ variant: 'primary', size: 'lg', className: 'min-h-10 max-w-full' })}>
            <BookOpen size={16} strokeWidth={1.8} aria-hidden />
            {story ? (
              <span className="min-w-0 truncate">
                Read “<span {...learning}>{story.title}</span>”
              </span>
            ) : (
              'All stories'
            )}
          </Link>
        }
      >
        {body}
      </EmptyState>
    </Section>
  )
}

export default function RecallPage() {
  const learning = useLearningText()
  const vocabulary = useVocabulary()
  const recall = useRecallStories(vocabulary)
  const day = useToday()
  const [best, ...others] = recall?.offered ?? []

  return (
    <>
      <PageHeader
        title="Story recall"
        subtitle={
          <>
            <LanguageLink /> · fill in the missing words of stories you have read
          </>
        }
      />
      {!recall ? (
        <div className="h-32" aria-busy="true" />
      ) : !best ? (
        <NothingToRecall read={recall.read} stories={recall.stories} vocabulary={vocabulary} />
      ) : (
        <>
          <BestStory item={best} day={day} />
          {others.length > 0 && (
            <section className="flex flex-col gap-2.5" aria-labelledby="recall-others">
              <h2 id="recall-others" className="text-section font-semibold">
                Other stories
              </h2>
              <ul className="overflow-hidden rounded-section border border-line bg-main">
                {others.map((item) => (
                  <li key={item.story.id} className="border-line not-first:border-t">
                    <Link to={`/recall/${item.story.id}`} className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-0.5 px-5 py-2.5 transition-colors hover:bg-soft focus-visible:-outline-offset-2">
                      <span {...learning} className="min-w-0 text-body font-medium">
                        {item.story.title}
                      </span>
                      <span className="text-chip text-muted tabular-nums">{[item.story.level, lineOf(item, day)].filter(Boolean).join(' · ')}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  )
}
