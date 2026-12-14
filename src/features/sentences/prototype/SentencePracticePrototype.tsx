// PROTOTYPE: throwaway. Answers "How a Sentence is practised and counted" (issue #54).
// Round 3: no test, no rating, no records. You just see a Sentence and study it. Tapping a word works
// like the story reader: the note floats in a box at the word, and the card sits apart, in the panel
// beside the Sentences on wide screens or behind "Show card" on narrow ones.
// Two layouts on /prototype/sentence-practice, switchable via ?variant=A|B. Sentences are in memory.
import { useCallback, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import clsx from 'clsx'
import { ArrowLeft, ArrowRight, Lightbulb, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { PrototypeSwitcher, usePrototypeVariant } from '@/components/PrototypeSwitcher'
import { useSettings } from '@/data/hooks'
import { speak, voiceOptions } from '@/data/voice'
import { useMediaQuery } from '@/lib/browser'
import { annotate } from '@lernzeit/core/reader'
import { WordPanel } from '@/features/stories/WordPanel'
import { WordNoteBox } from '@/features/stories/WordNoteBox'
import { useVocabulary, type Vocabulary } from '@/features/stories/vocabulary'
import { SENTENCES, tokens, type ProtoSentence, type Token } from './data'

const VARIANTS = [
  { key: 'A', name: 'One at a time' },
  { key: 'B', name: 'List, tap to open' },
]

interface Picked {
  sentenceId: string
  index: number
}

/** What the Sentences hand down: which word is picked, and how to pick one. */
interface Pick {
  picked: Picked | null
  onPick: (sentenceId: string, index: number) => void
  wordRef: RefObject<HTMLButtonElement | null>
  vocabulary: Vocabulary
}

/** The card ids each word of a Sentence matches, found the way the story reader finds them. Never stored. */
function cardIdsOf(sentence: ProtoSentence, vocabulary: Vocabulary): string[][] {
  return tokens(sentence).map((t) => (t.bare ? (annotate(t.bare, vocabulary.lexicon).find((p) => p.words > 0)?.cardIds ?? []) : []))
}

export default function SentencePracticePrototype() {
  const variant = usePrototypeVariant(VARIANTS.map((v) => v.key))
  const vocabulary = useVocabulary()
  const wide = useMediaQuery('(min-width: 1100px)')
  const say = useSay()
  const wordRef = useRef<HTMLButtonElement>(null)
  const [picked, setPicked] = useState<Picked | null>(null)
  // As in the reader: the note can close while the word stays picked, with its card beside.
  const [noteClosed, setNoteClosed] = useState(false)
  // On narrow screens the card opens from the note, because there is no room for both.
  const [cardOpen, setCardOpen] = useState(false)
  const closeNote = useCallback(() => setNoteClosed(true), [])

  const onPick = (sentenceId: string, index: number) => {
    setPicked(picked?.sentenceId === sentenceId && picked.index === index ? null : { sentenceId, index })
    setNoteClosed(false)
    setCardOpen(false)
  }
  const clear = () => setPicked(null)

  const sentence = picked ? SENTENCES.find((s) => s.id === picked.sentenceId) : undefined
  const token = sentence && picked ? tokens(sentence)[picked.index] : undefined
  const cardIds = useMemo(() => (sentence && picked ? cardIdsOf(sentence, vocabulary)[picked.index] : []), [sentence, picked, vocabulary])

  const panel = sentence && token && picked && (
    <WordPanel key={`${sentence.id}:${picked.index}`} word={token.bare} sentence={sentence.german} cardIds={cardIds} vocabulary={vocabulary} />
  )
  const pick: Pick = { picked, onPick, wordRef, vocabulary }

  return (
    <div className="mx-auto flex w-full max-w-300 flex-col gap-4 pb-40">
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-4">{variant === 'A' ? <OneAtATime pick={pick} onMove={clear} /> : <List pick={pick} onToggle={clear} />}</div>

        {wide && (
          <aside
            data-word-panel
            aria-label="Word"
            className="sticky top-8 flex max-h-[calc(100dvh-4rem)] min-w-0 flex-[1_1_300px] flex-col overflow-y-auto rounded-section border border-line bg-main p-2.5 pb-4 shadow-panel"
          >
            {panel || (
              <div className="flex flex-col gap-1 p-3.5">
                <h2 className="text-section font-semibold">Tap a word</h2>
                <p className="text-small text-muted">See what it means and why it has this form, with its card.</p>
              </div>
            )}
          </aside>
        )}
      </div>

      {token?.note && !noteClosed && !cardOpen && (
        <WordNoteBox key={`${picked!.sentenceId}:${picked!.index}`} anchor={wordRef} label={`Note on ${token.bare}`} wide={false} onClose={closeNote}>
          <NotePanel token={token} onSay={say}>
            {!wide && (
              <button type="button" onClick={() => setCardOpen(true)} className="self-start text-small font-medium text-sage-ink hover:text-ink">
                {cardIds.length ? 'Show card' : 'Add to a deck'}
              </button>
            )}
          </NotePanel>
        </WordNoteBox>
      )}

      {!wide && (
        <Dialog
          open={!!panel && (!token?.note || cardOpen)}
          onClose={() => {
            setPicked(null)
            setCardOpen(false)
          }}
          title="Word"
        >
          {panel}
        </Dialog>
      )}

      <PrototypeSwitcher variants={VARIANTS} current={variant} />
    </div>
  )
}

// ---------------------------------------------------------------- A: one at a time

function OneAtATime({ pick, onMove }: { pick: Pick; onMove: () => void }) {
  const [at, setAt] = useState(0)
  const sentence = SENTENCES[at]
  const go = (to: number) => {
    setAt(to)
    onMove()
  }
  return (
    <>
      <div className="flex items-center justify-between text-small text-muted">
        <span className="font-medium text-ink">Sentences</span>
        <span className="tabular-nums">
          {at + 1} of {SENTENCES.length}
        </span>
      </div>
      <article key={sentence.id} className="flex animate-flip-in flex-col gap-5 rounded-flash border border-line bg-main p-4 pb-6 shadow-panel sm:p-6">
        <Study sentence={sentence} pick={pick} big />
      </article>
      <div className="sticky bottom-[calc(68px+env(safe-area-inset-bottom))] z-10 grid grid-cols-2 gap-2 bg-main/95 pt-2 pb-1 backdrop-blur-sm md:bottom-4">
        <Button size="lg" disabled={at === 0} onClick={() => go(at - 1)}>
          <ArrowLeft size={16} /> Previous
        </Button>
        <Button variant="primary" size="lg" disabled={at === SENTENCES.length - 1} onClick={() => go(at + 1)}>
          Next <ArrowRight size={16} />
        </Button>
      </div>
    </>
  )
}

// ---------------------------------------------------------------- B: list

function List({ pick, onToggle }: { pick: Pick; onToggle: () => void }) {
  const [open, setOpen] = useState<string>()
  return (
    <>
      <h1 className="text-[24px] font-semibold">Sentences</h1>
      <ul className="flex flex-col overflow-hidden rounded-flash border border-line bg-main">
        {SENTENCES.map((s) => (
          <li key={s.id} className="border-b border-line last:border-b-0">
            <button
              type="button"
              onClick={() => {
                setOpen(open === s.id ? undefined : s.id)
                onToggle()
              }}
              className={clsx('flex w-full flex-col items-start gap-0.5 px-5 py-3.5 text-left hover:bg-field/50', open === s.id && 'bg-field/50')}
            >
              <span lang="de" className="text-[17px] font-medium">
                {s.german}
              </span>
              <span className="text-small text-muted">
                {s.translation}
                {s.source && ` · ${s.source}`}
              </span>
            </button>
            {open === s.id && (
              <div className="flex animate-fade-in flex-col gap-5 border-t border-line px-5 py-5">
                <Study sentence={s} pick={pick} inList />
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

// ---------------------------------------------------------------- the study view, shared

function useSay() {
  const settings = useSettings()
  return (text: string) => speak(text, voiceOptions(settings))
}

function Study({ sentence, pick, big, inList }: { sentence: ProtoSentence; pick: Pick; big?: boolean; inList?: boolean }) {
  const say = useSay()
  const cardIds = useMemo(() => cardIdsOf(sentence, pick.vocabulary), [sentence, pick.vocabulary])
  const words = (
    <div className={clsx('flex items-start gap-2', !inList && 'justify-center')}>
      <Words sentence={sentence} cardIds={cardIds} pick={pick} className={big ? 'text-[28px] sm:text-[32px]' : 'text-[22px]'} />
      <button type="button" onClick={() => say(sentence.german)} aria-label="Play" className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-field text-muted hover:text-ink">
        <Volume2 size={16} />
      </button>
    </div>
  )

  return (
    <>
      {inList ? (
        words
      ) : (
        <div className="flex flex-col items-center gap-2 pt-2 text-center">
          {sentence.source && <p className="text-chip text-muted">{sentence.source}</p>}
          {words}
          <p className="text-body text-muted">{sentence.translation}</p>
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {sentence.grammar.map((g) => (
          <li key={g.rule} className="rounded-row border border-line px-4 py-2.5">
            <p className="text-body font-medium">{g.rule}</p>
            <p className="text-small text-ink-2">{g.why}</p>
            {g.grammarTopic && <p className="pt-1 text-small font-medium text-sage-ink">→ {g.grammarTopic}</p>}
          </li>
        ))}
      </ul>
    </>
  )
}

/** Words with a card get the dotted underline, like words of a story in your decks. */
function Words({ sentence, cardIds, pick, className }: { sentence: ProtoSentence; cardIds: string[][]; pick: Pick; className: string }) {
  return (
    <p lang="de" className={clsx('leading-snug font-semibold text-balance', className)}>
      {tokens(sentence).map((t, i) => {
        const isPicked = pick.picked?.sentenceId === sentence.id && pick.picked.index === i
        return (
          <span key={i}>
            {i > 0 && ' '}
            <button
              type="button"
              data-word
              ref={isPicked ? pick.wordRef : undefined}
              onClick={() => pick.onPick(sentence.id, i)}
              className={clsx(
                'rounded-md px-0.5 underline-offset-6 hover:bg-field',
                cardIds[i].length > 0 && 'underline decoration-sage-dot decoration-dotted decoration-2',
                isPicked && 'bg-sage text-sage-ink',
              )}
            >
              {t.text}
            </button>
          </span>
        )
      })}
    </p>
  )
}

function NotePanel({ token, onSay, children }: { token: Token; onSay: (t: string) => void; children?: ReactNode }) {
  const note = token.note!
  const head = token.bare === note.word ? [note.word, ...(note.alsoTap ?? [])].join(' … ') : `${note.word} … ${token.bare}`
  return (
    <div className="flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 lang="de" className="text-[22px] leading-tight font-semibold">
            {head}
          </h3>
          <p className="font-medium text-sage-ink">{note.translation}</p>
          <p className="text-chip text-muted">
            {[note.partOfSpeech, note.gender].filter(Boolean).join(', ')} · <span lang="de">{note.gender ? `${note.gender} ${note.baseForm}` : note.baseForm}</span>
          </p>
        </div>
        <button type="button" onClick={() => onSay(head.replace(' … ', ' '))} aria-label="Play" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-field text-muted hover:text-ink">
          <Volume2 size={16} />
        </button>
      </div>
      <p className="text-body text-ink-2">{note.meaning}</p>
      <div className="flex flex-col gap-1.5 rounded-row bg-field/50 px-3 py-2.5">
        <p className="text-small">
          <span className="text-muted">Form: </span>
          {note.whyHere.form}
        </p>
        <p className="text-small">
          <span className="text-muted">Position: </span>
          {note.whyHere.position}
        </p>
        {note.whyHere.grammarTopic && <span className="text-small font-medium text-sage-ink">→ {note.whyHere.grammarTopic}</span>}
      </div>
      {note.forms && (
        <p lang="de" className="text-small text-muted">
          {note.forms}
        </p>
      )}
      {note.tip && (
        <p className="flex items-start gap-1.5 text-chip text-muted">
          <Lightbulb size={13} className="mt-px shrink-0" /> {note.tip}
        </p>
      )}
      {children}
    </div>
  )
}
