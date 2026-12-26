import { useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { ArrowLeft, ChevronLeft, ChevronRight, Play, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Meaning } from '@/components/Meaning'
import { Chip, EmptyState, PageHeader, Section } from '@/components/ui/primitives'
import { CardImage } from '@/components/CardImage'
import { CardGerman } from '@/components/GermanWord'
import { useUI } from '@/app/ui'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { KeepPageLanguage } from '@/app/learningLanguage'
import { useDecks, useLanguage, useToday, useTopics } from '@/data/hooks'
import type { Card, Deck, Topic } from '@lernzeit/core/types'
import { stripCloze, wordKind } from '@lernzeit/core/german'
import { formatPracticeDay, formatPracticeDayLong, matchesWord, wordCount } from '@lernzeit/core/practiceDays'
import { deckChipLabel } from './summary'
import { useDayWords, usePractise } from './practiceDaysData'

/** How many words show before "Show more", so a day of hundreds of words stays quick. */
const PAGE = 60

/** One practice day: all its words as cards, to practise again together. */
export default function PracticeDayPage() {
  const { day = '' } = useParams()
  // A fresh filter and page for every day opened, in the Learning language it was opened from.
  return (
    <KeepPageLanguage key={useLocation().key}>
      <DayView day={day} />
    </KeepPageLanguage>
  )
}

function DayView({ day }: { day: string }) {
  const list = useDayWords()
  const { code } = useLanguage()
  const today = useToday()
  const practise = usePractise()
  const decks = useDecks()
  const topics = useTopics(true)
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(PAGE)
  const deferred = useDeferredValue(query)

  const index = list?.findIndex((d) => d.day === day) ?? -1
  const entry = list?.[index]
  const words = useMemo(() => entry?.words ?? [], [entry])
  const visible = useMemo(() => words.filter((c) => matchesWord(c, deferred)), [words, deferred])

  if (!list) return <div className="h-60" aria-busy="true" />

  const back = (
    <Link to="/flashcards/days" state={{ language: code }} className="-mb-3 flex items-center gap-1 self-start text-small font-medium text-muted transition-colors hover:text-ink">
      <ArrowLeft size={15} strokeWidth={1.8} aria-hidden />
      Practice days
    </Link>
  )

  if (!entry) {
    return (
      <>
        {back}
        <Section>
          <EmptyState title="No words on this day">You didn't practise any cards that still exist on this day.</EmptyState>
        </Section>
      </>
    )
  }

  // The list is newest first: the next day is the one before it in the list.
  const newer = list[index - 1]?.day
  const older = list[index + 1]?.day
  const filtering = deferred.trim() !== ''
  const deckIds = new Set(words.map((c) => c.deckId))
  const deckById = new Map(decks.map((d) => [d.id, d]))

  return (
    <>
      {back}
      <PageHeader
        title={formatPracticeDayLong(day, today)}
        subtitle={`${wordCount(words.length)}${deckIds.size > 1 ? ` · ${deckIds.size} decks` : deckById.get([...deckIds][0]) ? ` · ${deckById.get([...deckIds][0])!.name}` : ''}`}
        actions={
          <>
            <div className="flex items-center">
              <DayStep to={older} label={older && `Earlier: ${formatPracticeDay(older, today)}`}>
                <ChevronLeft size={18} strokeWidth={1.8} />
              </DayStep>
              <DayStep to={newer} label={newer && `Later: ${formatPracticeDay(newer, today)}`}>
                <ChevronRight size={18} strokeWidth={1.8} />
              </DayStep>
            </div>
            <Button variant="primary" icon={<Play size={15} strokeWidth={2} />} disabled={!visible.length} onClick={() => practise(visible)}>
              {filtering ? `Practise ${visible.length.toLocaleString('en')}` : `Practise all ${words.length.toLocaleString('en')}`}
            </Button>
          </>
        }
      />

      {words.length > 8 && (
        <div className="flex items-center gap-3">
          <label className="flex h-(--control-md) min-w-0 flex-1 items-center gap-2 rounded-row border border-transparent bg-field px-3 text-muted transition-[background-color,border-color,box-shadow] hover:bg-track focus-within:border-accent focus-within:bg-main focus-within:ring-3 focus-within:ring-accent/15 sm:max-w-72">
            <Search size={15} strokeWidth={1.8} aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setShown(PAGE)
              }}
              placeholder={`Filter ${wordCount(words.length)}`}
              aria-label="Filter this day's words"
              className="min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear filter" className="-mr-1 flex size-6 items-center justify-center rounded-full hover:bg-main hover:text-ink">
                <X size={14} strokeWidth={2} />
              </button>
            )}
          </label>
          {filtering && <span className="text-small text-muted tabular-nums">{visible.length.toLocaleString('en')} of {words.length.toLocaleString('en')}</span>}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="py-12 text-center text-small text-muted">No words match “{deferred.trim()}”.</p>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(168px,1fr))] sm:gap-4">
            {visible.slice(0, shown).map((card) => (
              <WordCard key={card.id} card={card} deck={deckById.get(card.deckId)} topics={topics} />
            ))}
          </ul>
          {visible.length > shown && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => setShown((n) => n + PAGE)}>
                Show more · {(visible.length - shown).toLocaleString('en')} left
              </Button>
            </div>
          )}
        </>
      )}
    </>
  )
}

/** The previous or next practice day, or a quiet placeholder at either end. */
function DayStep({ to, label, children }: { to?: string; label?: string; children: ReactNode }) {
  const { code } = useLanguage()
  const cls = 'flex size-10 items-center justify-center rounded-full transition-colors'
  if (!to) return <span aria-hidden className={`${cls} text-line-strong`}>{children}</span>
  return (
    <Link to={`/flashcards/days/${to}`} state={{ language: code }} aria-label={label} title={label} className={`${cls} text-ink-2 hover:bg-field hover:text-ink`}>
      {children}
    </Link>
  )
}

/** A word in the same style as the Flashcards grid; opens the card in its editor, or in Flashcards for those who do not edit the Library. */
function WordCard({ card, deck, topics }: { card: Card; deck?: Deck; topics: Topic[] }) {
  const { openCardEditor } = useUI()
  const canEdit = useCanEditLibrary()
  const navigate = useNavigate()
  const topic = topics.find((t) => t.id === deck?.topicId)
  return (
    <li>
      <button
        type="button"
        onClick={() => (canEdit ? openCardEditor({ cardId: card.id }) : navigate(`/flashcards?card=${card.id}`))}
        className="flex h-full w-full flex-col gap-2.5 rounded-flash border border-transparent p-1.5 pb-3 text-left transition-colors hover:border-line hover:bg-soft"
      >
        <CardImage imageId={card.imageId} emoji={card.emoji} label={card.german} seed={card.id} alt={card.english} className="h-24" />
        <div className="flex min-w-0 flex-col gap-0.5 px-1.5">
          <CardGerman card={{ ...card, german: stripCloze(card.german) }} className={card.type === 'word' ? 'truncate text-[15px] font-semibold' : 'line-clamp-2 text-small font-semibold'} />
          <span className="truncate text-small text-muted">
            <Meaning text={card.english} />
            {card.type === 'word' && ` · ${wordKind(card)}`}
          </span>
        </div>
        <div className="mt-auto flex px-1.5">
          <Chip tone="topic" color={topic?.color} className="max-w-full truncate px-2 py-0.5 font-normal">
            {deckChipLabel(card, deck)}
          </Chip>
        </div>
      </button>
    </li>
  )
}
