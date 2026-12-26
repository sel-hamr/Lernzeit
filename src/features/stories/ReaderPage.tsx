import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowRight, BookOpen, Check, ChevronLeft, Highlighter, Languages, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState, PageHeader, Section } from '@/components/ui/primitives'
import { PillToggle } from '@/components/ui/form'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { KeepLanguage } from '@/app/learningLanguage'
import { useLanguage, useLearningText, useMeaningText, useSettings, useStories, useStory } from '@/data/hooks'
import { markStoryOpened, markStoryRead } from '@/data/stories'
import { nextStory, storyCandidates } from '@lernzeit/core/dayPlan'
import { languageOf } from '@lernzeit/core/languages'
import type { StoryWithReading } from '@lernzeit/core/types'
import { isTypingTarget, useMediaQuery, useStoredToggle } from '@/lib/browser'
import { countNewWords, passageMeaning, readingMinutes, sentenceAt, splitParagraphs } from '@lernzeit/core/reader'
import { indexStoryWords, storyWordAt } from '@lernzeit/core/storyWords'
import { stopSpeaking } from '@/data/voice'
import { useSay } from '@/components/useSay'
import { count } from '@lernzeit/core/text'
import { CoverageBar, CoverageLegend, DifficultyChip } from './Coverage'
import { percent } from './difficulty'
import { HighlightKey, StoryText, type WordRef } from './StoryText'
import { StoryEditorDialog } from './StoryEditor'
import { useReadingTime } from './useReadingTime'
import { annotateStory, statusOf, useVocabulary, type Vocabulary } from './vocabulary'
import { WordNote } from './WordNote'
import { WordNoteBox } from './WordNoteBox'
import { WordPanel } from './WordPanel'

/** The end of the story: Mark as read, and once it was read the way to the next one. */
function StoryEnd({ story, vocabulary }: { story: StoryWithReading; vocabulary: Vocabulary }) {
  const learning = useLearningText()
  const stories = useStories()
  const [finished, setFinished] = useState(false)
  const onward = useRef<HTMLAnchorElement>(null)
  const read = finished || story.readCount > 0
  // Weighing every story takes a moment, so it waits until the answer is shown.
  const next = useMemo(() => {
    if (!read || !stories || !vocabulary.loaded) return undefined
    const others = stories.filter((s) => s.id !== story.id)
    return nextStory(storyCandidates(others, others.length), (s) => annotateStory(s, vocabulary).coverage)
  }, [read, stories, vocabulary, story.id])

  // The button that was pressed is gone, so the keyboard goes on from the way onward.
  useEffect(() => {
    if (finished) onward.current?.focus({ preventScroll: true })
  }, [finished])

  const finish = async () => {
    await markStoryRead(story.id)
    setFinished(true)
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
      <div className="flex min-w-0 flex-col gap-0.5 text-small text-muted">
        <span role="status">{finished ? 'Marked as read.' : story.readCount ? 'Read it again?' : 'Done reading?'}</span>
        {read && next && (
          <span>
            Next:{' '}
            <span {...learning} className="text-ink">
              {next.title}
            </span>
            {next.level && ` · ${next.level}`}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!finished && (
          <Button variant={read ? 'outline' : 'primary'} className="min-h-10" icon={<Check size={16} strokeWidth={1.9} />} onClick={() => void finish()}>
            Mark as read
          </Button>
        )}
        {read && (
          <Link ref={onward} to={next ? `/stories/${next.id}` : '/stories'} className={buttonClass({ variant: 'primary', className: 'min-h-10' })}>
            {next ? 'Next story' : 'All stories'}
            <ArrowRight size={16} strokeWidth={1.8} aria-hidden />
          </Link>
        )}
      </div>
    </div>
  )
}

function Reader({ story }: { story: StoryWithReading }) {
  const language = useLanguage()
  const learning = useLearningText()
  const meaningText = useMeaningText()
  const vocabulary = useVocabulary()
  const settings = useSettings()
  const navigate = useNavigate()
  const canEdit = useCanEditLibrary()
  const wide = useMediaQuery('(min-width: 1100px)')
  const [selected, setSelected] = useState<WordRef | null>(null)
  const selectedRef = useRef<HTMLButtonElement>(null)
  // The note can be closed while its word stays selected, with its card beside the story.
  const [noteClosed, setNoteClosed] = useState(false)
  // On narrow screens the card opens from the note, because there is no room for both.
  const [cardOpen, setCardOpen] = useState(false)
  const [highlights, setHighlights] = useStoredToggle('lernzeit-reader-highlights', true)
  const [showTranslation, setShowTranslation] = useStoredToggle('lernzeit-reader-translation', false)
  const [editing, setEditing] = useState(false)

  const annotated = useMemo(() => annotateStory(story, vocabulary), [story, vocabulary])
  const { coverage } = annotated
  const newWords = useMemo(() => countNewWords(annotated.paragraphs.map((p) => p.pieces), (p) => statusOf(p, vocabulary)), [annotated, vocabulary])
  // After an edit the selected word may no longer be there; then nothing is selected.
  const paragraph = selected ? annotated.paragraphs[selected.paragraph] : undefined
  const piece = paragraph?.pieces.find((p) => p.words && p.start === selected?.start)
  const storyWords = useMemo(() => indexStoryWords(splitParagraphs(story.text), story.words, languageOf(story)), [story])
  const match = piece && selected ? storyWordAt(storyWords, selected.paragraph, piece) : undefined
  const closeNote = useCallback(() => setNoteClosed(true), [])

  const select = (ref: WordRef) => {
    setSelected(ref)
    setNoteClosed(false)
    setCardOpen(false)
  }

  useEffect(() => {
    void markStoryOpened(story.id)
  }, [story.id])

  // Speech started here stops when you leave the story.
  useEffect(() => stopSpeaking, [])

  useReadingTime({ storyId: story.id, title: story.title, topicId: story.topicId, enabled: settings.countReadingTime })

  useEffect(() => {
    if (!piece) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isTypingTarget(e.target)) setSelected(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [piece])

  const say = useSay()

  const subtitle = [
    story.level,
    count(coverage.words, 'word'),
    `${readingMinutes(coverage.words)} min read`,
    story.readCount > 0 && `read ${story.readCount === 1 ? 'once' : `${story.readCount} times`}`,
  ]
    .filter(Boolean)
    .join(' · ')

  const panel = piece && paragraph && selected && (
    <WordPanel
      key={`${selected.paragraph}:${piece.start}`}
      word={piece.text}
      sentence={sentenceAt(paragraph.text, piece.start)}
      cardIds={piece.cardIds}
      vocabulary={vocabulary}
      note={match?.here ? match.note : undefined}
      passage={passageMeaning(paragraph.text, annotated.translation?.[selected.paragraph], piece.start)}
    />
  )

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link to="/stories" className="inline-flex min-h-10 items-center gap-1 self-start rounded-img text-small text-muted transition-colors hover:text-ink">
          <ChevronLeft size={16} strokeWidth={1.8} aria-hidden />
          Stories
        </Link>
        <PageHeader
          title={<span {...learning}>{story.title}</span>}
          subtitle={subtitle}
          actions={
            canEdit && (
              <Button variant="outline" icon={<Pencil size={15} strokeWidth={1.8} />} onClick={() => setEditing(true)}>
                Edit
              </Button>
            )
          }
        />
      </div>

      <Section className="flex flex-col gap-3.5 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            {vocabulary.loaded && <DifficultyChip coverage={coverage} />}
            <span className="text-small text-muted tabular-nums">
              {vocabulary.loaded
                ? `${count(newWords, 'new word')} · ${percent(coverage.words - coverage.unknown, coverage.words)}% in your decks`
                : null}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 max-md:*:min-h-10">
            <PillToggle pressed={highlights} onChange={setHighlights} icon={<Highlighter size={15} strokeWidth={1.8} aria-hidden />}>
              Highlights
            </PillToggle>
            {story.translation && (
              <PillToggle pressed={showTranslation} onChange={setShowTranslation} icon={<Languages size={15} strokeWidth={1.8} aria-hidden />}>
                Translation
              </PillToggle>
            )}
          </div>
        </div>
        {vocabulary.loaded && (
          <>
            <CoverageBar coverage={coverage} />
            <CoverageLegend coverage={coverage} />
          </>
        )}
        {!wide && (
          <details>
            <summary className="cursor-pointer text-chip text-accent-ink hover:text-ink">What the colours mean</summary>
            <div className="pt-3">
              <HighlightKey />
            </div>
          </details>
        )}
      </Section>

      <div className="flex flex-wrap items-start gap-6">
        <Section data-tour="reader-text" className="flex min-w-0 flex-[999_1_520px] flex-col gap-8 px-5 py-6 sm:px-8 sm:py-8">
          <StoryText
            story={annotated}
            vocabulary={vocabulary}
            highlights={highlights && vocabulary.loaded}
            showTranslation={showTranslation}
            selected={piece ? selected : null}
            selectedRef={selectedRef}
            onSelect={select}
            hasNote={(index, piece) => !!storyWordAt(storyWords, index, piece)}
            onSpeak={say}
          />
          {match && piece && selected && !noteClosed && !cardOpen && (
            <WordNoteBox
              key={`${selected.paragraph}:${piece.start}`}
              anchor={selectedRef}
              label={`Note on ${piece.text}`}
              wide={match.here && !!match.note.grammar}
              onClose={closeNote}
            >
              <WordNote word={piece.text} match={match} onSpeak={say}>
                {!wide && (piece.cardIds.length > 0 || canEdit) && (
                  <button type="button" onClick={() => setCardOpen(true)} className="min-h-10 self-start text-small font-medium text-accent-ink hover:text-ink">
                    {piece.cardIds.length ? 'Show card' : 'Add to a deck'}
                  </button>
                )}
              </WordNote>
            </WordNoteBox>
          )}
          {showTranslation && story.translation && !annotated.translation && (
            <div className="flex flex-col gap-2 border-t border-line pt-6">
              <h2 className="text-small font-medium text-muted">Translation</h2>
              <p {...meaningText} className="text-body whitespace-pre-line text-muted">
                {story.translation}
              </p>
            </div>
          )}
          <StoryEnd story={story} vocabulary={vocabulary} />
        </Section>

        {wide && (
          <aside
            data-word-panel
            aria-label="Word"
            className="sticky top-8 flex max-h-[calc(100dvh-4rem)] min-w-0 flex-[1_1_300px] flex-col overflow-y-auto rounded-section border border-line bg-main p-2.5 pb-4 shadow-panel"
          >
            {panel || (
              <div className="flex flex-col gap-4 p-3.5">
                <div className="flex flex-col gap-1">
                  <h2 className="text-section font-semibold">Tap a word</h2>
                  <p className="text-small text-muted">
                    {story.words?.length
                      ? `See what it means and why it has this form, with its card and the ${language.meaning.name}.`
                      : `See what it means in ${language.meaning.name}, and its card if you have one${canEdit ? ', or add it to a deck' : ''}.`}
                  </p>
                </div>
                <HighlightKey />
              </div>
            )}
          </aside>
        )}
      </div>

      {!wide && (
        <Dialog
          open={!!panel && (!match || cardOpen)}
          onClose={() => {
            setSelected(null)
            setCardOpen(false)
          }}
          title="Word"
        >
          {panel}
        </Dialog>
      )}
      {canEdit && <StoryEditorDialog open={editing} story={story} onClose={() => setEditing(false)} onDeleted={() => navigate('/stories', { replace: true })} />}
    </>
  )
}

/** An open story. It is read in its own Learning language, whichever one the User is in. */
export default function ReaderPage() {
  const { storyId } = useParams()
  const story = useStory(storyId)
  if (story === undefined) return <div className="h-40" aria-busy="true" />
  if (story === null) {
    return (
      <div className="rounded-section border border-line">
        <EmptyState
          icon={<BookOpen size={20} strokeWidth={1.6} />}
          title="This story is not here"
          action={
            <Link to="/stories" className="text-small font-medium text-accent-ink hover:text-ink">
              All stories
            </Link>
          }
        >
          It may have been deleted.
        </EmptyState>
      </div>
    )
  }
  return (
    <KeepLanguage key={story.id} language={languageOf(story)}>
      <Reader story={story} />
    </KeepLanguage>
  )
}
