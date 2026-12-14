import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { ArrowLeft, ArrowRight, Ellipsis, Search, TextQuote, Trash2, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState, PageHeader, Section } from '@/components/ui/primitives'
import { useFeedback } from '@/components/ui/feedback'
import { useFeatures } from '@/app/plugins'
import { useDecks, useGrammarTopics, useLanguage, useLearningText, useNativeText, useNow, useSentences, useSentenceStudies, useSettings, useTopics } from '@/data/hooks'
import { deleteSentence, markSentenceSeen } from '@/data/sentences'
import { pickStoryTopic } from '@/data/stories'
import { useActiveStudyTime } from '@/data/studyTime'
import { recordSentenceTime } from '@/data/timer'
import { speak, stopSpeaking, voiceOptions, warmUpVoice } from '@/data/voice'
import { WordPanel } from '@/features/stories/WordPanel'
import { useVocabulary, type Vocabulary } from '@/features/stories/vocabulary'
import { isTypingTarget, useMediaQuery } from '@/lib/browser'
import type { Sentence, SentenceStudy } from '@lernzeit/core/types'
import { annotate } from '@lernzeit/core/reader'
import { matchesSentenceSearch, seenLabel, sentenceOrder, sentencePieces } from '@lernzeit/core/sentences'
import { count } from '@lernzeit/core/text'
import { AddWithClaudeButton, ClaudeCheck } from './ClaudeCheck'
import { SentenceNote, TopicLink, type TopicTitles } from './SentenceNote'

/** The width at which the reader's word panel sits beside the text. */
const WIDE = '(min-width: 1100px)'

export default function SentencesPage() {
  const sentences = useSentences()
  const studies = useSentenceStudies()
  const loaded = sentences && studies

  return (
    <>
      <PageHeader
        title="Sentences"
        subtitle={sentences?.length ? `${count(sentences.length, 'sentence')} · tap any word for its note` : undefined}
        actions={<AddWithClaudeButton />}
      />
      {!loaded ? (
        <div className="h-60" aria-busy="true" />
      ) : sentences.length ? (
        <Study sentences={sentences} studies={studies} />
      ) : (
        <div className="rounded-section border border-line">
          <EmptyState icon={<TextQuote size={20} strokeWidth={1.6} />} title="No sentences yet" action={<ClaudeCheck />}>
            Give Claude a German sentence and it saves it here, corrected, with a note on every word.
          </EmptyState>
        </div>
      )}
    </>
  )
}

/** Sentence ids in `order`, with those not in it yet (just saved by Claude) put right after `current`, newest first. */
function withArrivals(order: string[], sentences: Sentence[], current: string | undefined): string[] {
  const known = new Set(order)
  const arrived = sentences
    .filter((s) => !known.has(s.id))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((s) => s.id)
  if (!arrived.length) return order
  const at = current ? order.indexOf(current) + 1 : 0
  return [...order.slice(0, at), ...arrived, ...order.slice(at)]
}

/** One Sentence at a time, in study order, with a search that narrows which ones Previous and Next go through. */
function Study({ sentences, studies }: { sentences: Sentence[]; studies: SentenceStudy[] }) {
  const settings = useSettings()
  const decks = useDecks()
  const topics = useTopics()
  const { confirm } = useFeedback()
  const now = useNow(60_000)
  // The order is fixed on arrival, so seeing a Sentence does not move it; Sentences Claude saves meanwhile join it.
  const [order, setOrder] = useState(() => sentenceOrder(sentences, studies).map((s) => s.id))
  const [currentId, setCurrentId] = useState<string | undefined>(order[0])
  const [search, setSearch] = useState('')
  const nextOrder = withArrivals(order, sentences, currentId)
  if (nextOrder !== order) setOrder(nextOrder)

  const byId = useMemo(() => new Map(sentences.map((s) => [s.id, s])), [sentences])
  const studyById = useMemo(() => new Map(studies.map((s) => [s.id, s])), [studies])
  const list = useMemo(() => nextOrder.flatMap((id) => byId.get(id) ?? []).filter((s) => matchesSentenceSearch(s, search)), [nextOrder, byId, search])
  // A search that leaves out the current Sentence shows its first match; clearing it goes back.
  const found = list.findIndex((s) => s.id === currentId)
  const position = found === -1 ? 0 : found
  const sentence = list[position] as Sentence | undefined

  // How often it was seen before this showing, so a Sentence seen for the first time says "New".
  const [shown, setShown] = useState<{ id: string; study?: SentenceStudy }>()
  if (sentence && shown?.id !== sentence.id) setShown({ id: sentence.id, study: studyById.get(sentence.id) })
  const shownId = sentence?.id
  useEffect(() => {
    if (shownId) void markSentenceSeen(shownId)
  }, [shownId])

  const topicId = pickStoryTopic(decks, topics)
  useActiveStudyTime({ kind: 'sentences', id: 'all', topicId, enabled: settings.countSentenceTime, save: recordSentenceTime })

  // Speech started here stops when you leave the page.
  useEffect(() => stopSpeaking, [])
  useEffect(() => warmUpVoice({ engine: settings.voiceEngine }), [settings.voiceEngine])

  const step = (by: number) => {
    if (list.length < 2) return
    setCurrentId(list[(position + by + list.length) % list.length].id)
  }

  const remove = async (target: Sentence) => {
    const ok = await confirm({ title: 'Delete this sentence?', body: 'How often you saw it is deleted too. Claude can save it again.', confirmLabel: 'Delete', danger: true })
    if (!ok) return
    const at = list.findIndex((s) => s.id === target.id)
    setCurrentId((list[at + 1] ?? list[at - 1])?.id)
    await deleteSentence(target.id)
  }

  const matching = search.trim() ? `${position + 1} of ${list.length} matching` : `${position + 1} of ${list.length}`

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-10 min-w-50 flex-1 items-center gap-2 rounded-img border border-line bg-main px-3 text-body text-muted transition-[border-color,box-shadow] hover:border-line-strong focus-within:border-sage-dot focus-within:ring-3 focus-within:ring-sage-dot/15">
          <Search size={16} strokeWidth={1.8} aria-hidden />
          <input
            type="search"
            aria-label="Search sentences"
            placeholder="Search sentences"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-w-0 bg-transparent text-ink outline-none"
          />
        </label>
        {list.length > 0 && (
          <span className="text-small text-muted tabular-nums" aria-live="polite">
            {matching}
          </span>
        )}
      </div>

      {sentence ? (
        <SentenceCard
          key={sentence.id}
          sentence={sentence}
          seen={seenLabel(shown?.id === sentence.id ? shown.study : studyById.get(sentence.id), now)}
          canStep={list.length > 1}
          onPrevious={() => step(-1)}
          onNext={() => step(1)}
          onDelete={() => void remove(sentence)}
        />
      ) : (
        <div className="rounded-section border border-line">
          <EmptyState icon={<Search size={20} strokeWidth={1.6} />} title="No sentences match">
            Search looks in the German and the translation.
          </EmptyState>
        </div>
      )}
    </div>
  )
}

const LETTER_RE = /[\p{L}\p{M}]/u

/** A word of the Sentence as shown: its piece of the German, its note and the cards it is a form of. */
interface ShownWord {
  text: string
  start: number
  note?: number
  cardIds: string[]
}

/** Each word of the German with its note, and the cards found the way the story reader finds them. */
function shownWords(sentence: Sentence, vocabulary: Vocabulary): (ShownWord | string)[] {
  const reader = annotate(sentence.german, vocabulary.lexicon).filter((p) => p.words)
  return sentencePieces(sentence.german, sentence.words).map((piece) => {
    // Spaces, punctuation and numbers have no letters: they are the text between words.
    if (!LETTER_RE.test(piece.text)) return piece.text
    // "zu Hause" is one piece for the reader: both its words take its cards.
    const cards = reader.find((p) => p.start <= piece.start && piece.start < p.start + p.text.length)
    return { ...piece, cardIds: cards?.cardIds ?? [] }
  })
}

function SentenceCard({
  sentence,
  seen,
  canStep,
  onPrevious,
  onNext,
  onDelete,
}: {
  sentence: Sentence
  seen: string
  canStep: boolean
  onPrevious: () => void
  onNext: () => void
  onDelete: () => void
}) {
  const learning = useLearningText()
  const nativeText = useNativeText()
  const language = useLanguage()
  const settings = useSettings()
  const vocabulary = useVocabulary()
  const grammarTopics = useGrammarTopics()
  const features = useFeatures()
  const wide = useMediaQuery(WIDE)
  const [selected, setSelected] = useState<number>()
  // The note can be closed while its word stays selected, with its card beside the Sentence.
  const [noteClosed, setNoteClosed] = useState(false)
  // On narrow screens the card opens from the note, because there is no room for both.
  const [cardOpen, setCardOpen] = useState(false)

  const words = useMemo(() => shownWords(sentence, vocabulary), [sentence, vocabulary])
  const word = words.find((w): w is ShownWord => typeof w !== 'string' && w.start === selected)
  const note = word?.note !== undefined ? sentence.words[word.note] : undefined
  // Links to grammar topics show only while the topic is there and Grammar is on.
  const topics: TopicTitles = useMemo(
    () => new Map(features.some((f) => f.id === 'grammar') ? (grammarTopics ?? []).map((t) => [t.id, t.title]) : []),
    [features, grammarTopics],
  )
  const say = (text: string) => speak(text, voiceOptions(settings))
  // A separable verb's parts light up together: "steigt … ein".
  const isOn = (w: ShownWord) => w.start === selected || (note !== undefined && w.note === word?.note)

  const select = (start: number) => {
    setSelected(start)
    setNoteClosed(false)
    setCardOpen(false)
  }

  useEffect(() => {
    if (selected === undefined) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isTypingTarget(e.target)) setSelected(undefined)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected])

  const closeNote = useCallback(() => setNoteClosed(true), [])

  const panel = word && (
    <WordPanel key={word.start} word={word.text} sentence={sentence.german} cardIds={word.cardIds} vocabulary={vocabulary} note={note} from="sentence" />
  )

  return (
    <div className="flex flex-wrap items-start gap-6">
      <Section className="flex min-w-0 flex-[999_1_520px] flex-col gap-5 px-5 py-5 sm:px-7 sm:py-6">
        <div className="flex items-start justify-between gap-3">
          <p {...nativeText} className="min-h-6 text-small text-muted">
            {sentence.source}
          </p>
          <CardMenu onDelete={onDelete} />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-start gap-3">
            <p {...learning} className="min-w-0 flex-1 text-[22px] leading-[1.6] font-medium text-pretty sm:text-[26px]">
              {words.map((w) =>
                typeof w === 'string' ? (
                  w
                ) : (
                  <button
                    key={w.start}
                    type="button"
                    data-word
                    aria-pressed={isOn(w)}
                    onClick={() => select(w.start)}
                    className={clsx(
                      '-mx-px rounded-sm px-px leading-[1.35] transition-colors duration-150 hover:bg-field',
                      w.cardIds.length > 0 && 'underline decoration-muted decoration-dotted decoration-2 underline-offset-[6px]',
                      isOn(w) && 'bg-sage outline-2 outline-offset-1 outline-sage-dot',
                    )}
                  >
                    {w.text}
                  </button>
                ),
              )}
            </p>
            <Button variant="outline" iconOnly aria-label={`Play the ${language.name} sentence`} title="Listen" onClick={() => say(sentence.german)}>
              <Volume2 size={18} strokeWidth={1.8} />
            </Button>
          </div>
          <p {...nativeText} className="text-body text-pretty text-ink-2">
            {sentence.translation}
          </p>
        </div>

        {sentence.grammar.length > 0 && (
          <ul className="flex flex-col gap-2.5 border-t border-line pt-4">
            {sentence.grammar.map((point, i) => (
              <li key={i} className="flex gap-2.5">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-sage-dot" />
                <div {...nativeText} className="flex min-w-0 flex-col gap-0.5">
                  <p className="text-body font-medium text-pretty">{point.rule}</p>
                  <p className="text-small text-pretty text-ink-2">{point.why}</p>
                  <TopicLink id={point.grammarTopicId} topics={topics} />
                </div>
              </li>
            ))}
          </ul>
        )}

        {note && word && !noteClosed && !cardOpen && (
          <SentenceNote word={word.text} note={note} topics={topics} onSpeak={say} onClose={closeNote}>
            {!wide && (
              <button type="button" onClick={() => setCardOpen(true)} className="text-small font-medium text-sage-ink hover:text-ink">
                {word.cardIds.length ? 'Show card' : 'Add to a deck'}
              </button>
            )}
          </SentenceNote>
        )}

        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <p className="text-small text-muted">{seen}</p>
          <div className="flex items-center justify-between gap-3">
            <Button variant="outline" disabled={!canStep} icon={<ArrowLeft size={16} strokeWidth={1.8} />} onClick={onPrevious}>
              Previous
            </Button>
            <Button variant="primary" disabled={!canStep} onClick={onNext}>
              Next
              <ArrowRight size={16} strokeWidth={1.8} />
            </Button>
          </div>
        </div>
      </Section>

      {wide && (
        <aside
          data-word-panel
          aria-label="Word"
          className="sticky top-8 flex max-h-[calc(100dvh-4rem)] min-w-0 flex-[1_1_300px] flex-col overflow-y-auto rounded-section border border-line bg-main p-2.5 pb-4 shadow-panel"
        >
          {panel || (
            <div className="flex flex-col gap-1 p-3.5">
              <h2 className="text-section font-semibold">Tap a word</h2>
              <p className="text-small text-muted">See why it has this form and sits where it does, with its card and the {language.native.name}.</p>
            </div>
          )}
        </aside>
      )}

      {!wide && (
        <Dialog
          open={!!panel && (!note || cardOpen)}
          onClose={() => {
            setSelected(undefined)
            setCardOpen(false)
          }}
          title="Word"
        >
          {panel}
        </Dialog>
      )}
    </div>
  )
}

/** The card's ⋯ menu: Delete, with a confirmation first. */
function CardMenu({ onDelete }: { onDelete: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  return (
    <div
      ref={ref}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation()
          setOpen(false)
        }
      }}
    >
      <button
        type="button"
        aria-label="More"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={clsx('flex size-8 items-center justify-center rounded-full text-muted hover:bg-field hover:text-ink', open && 'bg-field text-ink')}
      >
        <Ellipsis size={16} strokeWidth={1.8} />
      </button>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-20 mt-1 flex w-max animate-fade-in flex-col rounded-row border border-line bg-main p-1.5 shadow-popup">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onDelete()
            }}
            className="flex h-9 items-center gap-2 rounded-img px-2 text-small text-red-ink hover:bg-field"
          >
            <Trash2 size={15} strokeWidth={1.8} aria-hidden /> Delete
          </button>
        </div>
      )}
    </div>
  )
}
