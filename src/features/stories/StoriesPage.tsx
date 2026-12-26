import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ArrowRight, BookOpen, Plus, WandSparkles } from 'lucide-react'
import { LanguageLink } from '@/components/LanguagePicker'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { PillToggle } from '@/components/ui/form'
import { Chip, EmptyState, PageHeader } from '@/components/ui/primitives'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { useLanguage, useLearningText, useStories } from '@/data/hooks'
import { nextStory, storyCandidates } from '@lernzeit/core/dayPlan'
import type { StoryWithReading } from '@lernzeit/core/types'
import { countNewWords, readingMinutes, type Coverage } from '@lernzeit/core/reader'
import { byReadability, storyLevels } from '@lernzeit/core/stories'
import { count } from '@lernzeit/core/text'
import { CoverageBar, DifficultyChip } from './Coverage'
import { AiStoryDialog } from './AiStoryDialog'
import { StoryEditorDialog } from './StoryEditor'
import { annotateStory, statusOf, useVocabulary } from './vocabulary'

interface StoryItem {
  story: StoryWithReading
  coverage: Coverage
  newWords: number
  preview: string
}

/** Each story of the page's language with how much of it the User knows. Undefined until the stories and the cards have loaded. */
function useStoryItems(stories: StoryWithReading[] | undefined): Map<string, StoryItem> | undefined {
  const vocabulary = useVocabulary()
  return useMemo(() => {
    if (!stories || !vocabulary.loaded) return undefined
    return new Map(
      stories.map((story) => {
        const { paragraphs, coverage } = annotateStory(story, vocabulary)
        const newWords = countNewWords(paragraphs.map((p) => p.pieces), (piece) => statusOf(piece, vocabulary))
        return [story.id, { story, coverage, newWords, preview: paragraphs[0]?.text ?? '' }]
      }),
    )
  }, [stories, vocabulary])
}

const sizeOf = ({ newWords, coverage }: StoryItem) => `${count(newWords, 'new word')} · ${readingMinutes(coverage.words)} min`

/** The one story to read now. The whole card opens it, and Read is the page's main button. */
function StartHere({ item }: { item: StoryItem }) {
  const learning = useLearningText()
  const { story, coverage, preview } = item
  return (
    <Link
      to={`/stories/${story.id}`}
      className="group flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-section border border-line-strong bg-main px-5 py-5 transition-colors hover:bg-soft sm:px-6"
    >
      <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-small font-medium text-accent-ink">Start here</span>
          {story.level && <Chip tone="sage">{story.level}</Chip>}
          <DifficultyChip coverage={coverage} />
        </div>
        <h2 {...learning} className="text-[20px] leading-snug font-semibold tracking-[-0.01em] text-balance group-hover:underline">
          {story.title}
        </h2>
        <p {...learning} className="line-clamp-2 max-w-prose text-small text-muted">
          {preview}
        </p>
        <p className="text-small text-ink-2 tabular-nums">{sizeOf(item)}</p>
      </div>
      <span className={buttonClass({ variant: 'primary', size: 'lg', className: 'min-h-10 group-hover:bg-accent-hover max-sm:w-full' })}>
        Read
        <ArrowRight size={16} strokeWidth={1.8} aria-hidden />
      </span>
    </Link>
  )
}

function StoryTile({ item }: { item: StoryItem }) {
  const learning = useLearningText()
  const { story, coverage, preview } = item
  return (
    <Link
      to={`/stories/${story.id}`}
      className="group flex flex-col gap-3 rounded-section border border-line bg-main p-5 transition-[border-color,background-color] hover:border-line-strong hover:bg-soft"
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <h3 {...learning} className="min-w-0 text-section font-semibold group-hover:underline">
            {story.title}
          </h3>
          {story.level && <Chip tone="sage">{story.level}</Chip>}
        </div>
        <p {...learning} className="line-clamp-2 text-small text-muted">
          {preview}
        </p>
      </div>
      <div className="mt-auto flex flex-col gap-2 pt-1">
        <CoverageBar coverage={coverage} className="h-1.5" />
        <div className="flex min-h-5 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-chip text-muted tabular-nums">
          <span>{sizeOf(item)}</span>
          {story.readCount > 0 ? <span>Read {story.readCount === 1 ? 'once' : `${story.readCount} times`}</span> : <DifficultyChip coverage={coverage} />}
        </div>
      </div>
    </Link>
  )
}

function StoryGroup({ id, title, note, items }: { id: string; title: string; note?: string; items: StoryItem[] }) {
  if (!items.length) return null
  return (
    <section className="flex flex-col gap-3" aria-labelledby={id}>
      <div className="flex flex-wrap items-baseline gap-x-2.5">
        <h2 id={id} className="text-section font-semibold">
          {title}
        </h2>
        {note && <span className="text-small text-muted">{note}</span>}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
        {items.map((item) => (
          <StoryTile key={item.story.id} item={item} />
        ))}
      </div>
    </section>
  )
}

/** The stories by how well the User can read them: one to start with, the other unread ones, then those already read. */
function StoryList({ stories, items }: { stories: StoryWithReading[]; items: Map<string, StoryItem> }) {
  // In the address, so Back from a story returns to the same level.
  const [params, setParams] = useSearchParams()
  const levels = storyLevels(stories)
  const level = levels.find((l) => l.level === params.get('level'))?.level
  const setLevel = (value?: string) => setParams(value ? { level: value } : {}, { replace: true })

  const coverageOf = (story: StoryWithReading) => items.get(story.id)!.coverage
  const shown = byReadability(level ? stories.filter((s) => s.level === level) : stories, coverageOf)
  // Chosen as Today chooses its story: from the easiest level that has unread ones.
  const start = nextStory(storyCandidates(shown, shown.length), coverageOf)
  const itemsOf = (list: StoryWithReading[]) => list.map((s) => items.get(s.id)!)

  return (
    <>
      {levels.length > 1 && (
        <div role="group" aria-label="Level" className="flex flex-wrap gap-2 *:min-h-10 *:min-w-12 *:justify-center">
          <PillToggle pressed={!level} onChange={() => setLevel()} icon={null}>
            All levels
          </PillToggle>
          {levels.map((l) => (
            <PillToggle key={l.level} pressed={level === l.level} onChange={(on) => setLevel(on ? l.level : undefined)} icon={null}>
              {l.level} <span className="text-chip text-muted tabular-nums">{l.count}</span>
            </PillToggle>
          ))}
        </div>
      )}
      {start && <StartHere item={items.get(start.id)!} />}
      <StoryGroup id="stories-more" title="More stories" note="Easiest for you first" items={itemsOf(shown.filter((s) => !s.readCount && s !== start))} />
      <StoryGroup id="stories-read" title="Stories you have read" items={itemsOf(shown.filter((s) => s.readCount > 0))} />
    </>
  )
}

export default function StoriesPage() {
  const language = useLanguage()
  const stories = useStories()
  const items = useStoryItems(stories)
  const navigate = useNavigate()
  const canEdit = useCanEditLibrary()
  const [editorOpen, setEditorOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)

  const total = stories?.length ?? 0

  return (
    <>
      <PageHeader
        title="Stories"
        subtitle={
          <>
            <LanguageLink /> · {count(total, 'story', 'stories')} · tap any word while you read
          </>
        }
        actions={
          canEdit && (
            <>
              <Button data-tour="stories-ai" variant="outline" icon={<WandSparkles size={15} strokeWidth={1.8} />} onClick={() => setAiOpen(true)}>
                Write with AI
              </Button>
              <Button variant="soft" icon={<Plus size={16} strokeWidth={1.8} />} onClick={() => setEditorOpen(true)}>
                New story
              </Button>
            </>
          )
        }
      />

      {stories && !stories.length ? (
        <div className="rounded-section border border-line">
          <EmptyState
            icon={<BookOpen size={20} strokeWidth={1.6} />}
            title={`No ${language.name} stories yet`}
            action={
              canEdit && (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" icon={<WandSparkles size={15} strokeWidth={1.8} />} onClick={() => setAiOpen(true)}>
                    Write with AI
                  </Button>
                  <Button variant="soft" icon={<Plus size={16} strokeWidth={1.8} />} onClick={() => setEditorOpen(true)}>
                    Write a story
                  </Button>
                </div>
              )
            }
          >
            {canEdit
              ? `Read short ${language.name} stories with your decks. Words you are learning light up, and any word can become a card. Claude can write stories with your deck's words.`
              : `Short ${language.name} stories to read with your decks show up here once an Admin adds them.`}
          </EmptyState>
        </div>
      ) : stories && items ? (
        <StoryList stories={stories} items={items} />
      ) : (
        <div className="h-60" aria-busy="true" />
      )}

      {canEdit && (
        <>
          <AiStoryDialog open={aiOpen} onClose={() => setAiOpen(false)} />
          <StoryEditorDialog open={editorOpen} onClose={() => setEditorOpen(false)} onSaved={(story) => navigate(`/stories/${story.id}`)} />
        </>
      )}
    </>
  )
}
