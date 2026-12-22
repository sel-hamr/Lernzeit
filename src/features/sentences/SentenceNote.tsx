import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Lightbulb, Volume2, X } from 'lucide-react'
import { useLanguage, useLearningText, useMeaningText } from '@/data/hooks'
import { Inline } from '@/features/grammar/RuleText'
import type { SentenceWord } from '@lernzeit/core/types'
import { GENDER_LABEL } from '@lernzeit/core/german'
import { lookupKey } from '@lernzeit/core/reader'
import { baseFormText } from '@lernzeit/core/storyWords'

/** The grammar topics a Sentence may link to, by id. A deleted topic is missing, and its link is not shown. */
export type TopicTitles = Map<string, string>

/** A link to a Library grammar topic, or nothing when the topic is gone or Grammar is turned off. */
export function TopicLink({ id, topics }: { id?: string; topics: TopicTitles }) {
  const title = id && topics.get(id)
  if (!id || !title) return null
  return (
    <Link to={`/grammar/${id}`} className="inline-flex items-center gap-1 text-small font-medium text-sage-ink hover:text-ink">
      <ArrowRight size={13} strokeWidth={2} aria-hidden />
      {title}
    </Link>
  )
}

/** Claude's note on a tapped word, inside the card: what it means, why it has this form, and why it sits here. */
export function SentenceNote({
  word,
  note,
  topics,
  onSpeak,
  onClose,
  children,
}: {
  word: string
  note: SentenceWord
  topics: TopicTitles
  onSpeak: (text: string) => void
  onClose: () => void
  children?: ReactNode
}) {
  const learning = useLearningText()
  const meaningText = useMeaningText()
  const language = useLanguage()
  // A split verb reads and sounds as one: "steigt … ein".
  const parts = note.alsoTap?.length ? [note.word, ...note.alsoTap] : [word]
  const kind = [note.partOfSpeech, note.gender && GENDER_LABEL[note.gender]].filter(Boolean).join(', ')
  const isBaseForm = lookupKey(note.baseForm) === lookupKey(note.word)
  const rows: [string, string][] = [
    ['Form', note.whyHere.form],
    ['Position', note.whyHere.position],
  ]
  if (note.forms) rows.push(['Forms', note.forms])

  return (
    <section aria-label={`Note on ${parts.join(' … ')}`} className="flex animate-fade-in flex-col gap-3 rounded-row border border-line bg-soft p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <h3 {...learning} className="min-w-0 text-[20px] leading-tight font-semibold tracking-[-0.01em] break-words">
              {parts.join(' … ')}
            </h3>
            <button
              type="button"
              onClick={() => onSpeak(parts.join(' '))}
              aria-label={`Play ${language.name} audio`}
              title="Listen"
              className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-field hover:text-ink"
            >
              <Volume2 size={14} strokeWidth={1.8} />
            </button>
          </div>
          <p {...meaningText} className="text-body leading-snug font-medium text-sage-ink">
            {note.translation}
          </p>
          <p className="text-chip text-muted">
            {kind}
            {!isBaseForm && (
              <>
                {' · '}
                <span {...learning}>{baseFormText(note)}</span>
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the note"
          className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-field hover:text-ink"
        >
          <X size={15} strokeWidth={1.8} />
        </button>
      </div>

      <p {...meaningText} className="text-body text-pretty text-ink-2">
        <Inline text={note.meaning} />
      </p>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-small">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd {...(label === 'Forms' ? learning : meaningText)} className="text-pretty text-ink-2">
              <Inline text={value} />
            </dd>
          </div>
        ))}
      </dl>

      {note.tip && (
        <p className="flex items-start gap-1.5 text-chip text-pretty text-muted">
          <Lightbulb size={13} strokeWidth={1.8} aria-hidden className="mt-px shrink-0" />
          <span {...meaningText}>
            <Inline text={note.tip} />
          </span>
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 empty:hidden">
        <TopicLink id={note.whyHere.grammarTopicId} topics={topics} />
        {children}
      </div>
    </section>
  )
}
