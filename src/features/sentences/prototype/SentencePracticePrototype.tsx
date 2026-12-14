// PROTOTYPE: throwaway. Answers "How a Sentence is practised and counted" (issue #54).
// Round 2: no test, no rating, no records. You just see a Sentence and study it; tapping a word
// shows its note and, like the story reader, the flashcard it matches (or "Not in your decks yet").
// Two layouts on /prototype/sentence-practice, switchable via ?variant=A|B. Sentences are in memory.
import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { ArrowLeft, ArrowRight, Lightbulb, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { PrototypeSwitcher, usePrototypeVariant } from '@/components/PrototypeSwitcher'
import { useSettings } from '@/data/hooks'
import { speak, voiceOptions } from '@/data/voice'
import { annotate } from '@lernzeit/core/reader'
import { WordPanel } from '@/features/stories/WordPanel'
import { useVocabulary, type Vocabulary } from '@/features/stories/vocabulary'
import { SENTENCES, tokens, type ProtoSentence, type Token } from './data'

const VARIANTS = [
  { key: 'A', name: 'One at a time' },
  { key: 'B', name: 'List, tap to open' },
]

export default function SentencePracticePrototype() {
  const variant = usePrototypeVariant(VARIANTS.map((v) => v.key))
  const vocabulary = useVocabulary()
  return (
    <div className="mx-auto flex w-full max-w-180 flex-col gap-4 pb-40">
      {variant === 'A' ? <OneAtATime vocabulary={vocabulary} /> : <List vocabulary={vocabulary} />}
      <PrototypeSwitcher variants={VARIANTS} current={variant} />
    </div>
  )
}

// ---------------------------------------------------------------- A: one at a time

function OneAtATime({ vocabulary }: { vocabulary: Vocabulary }) {
  const [at, setAt] = useState(0)
  const sentence = SENTENCES[at]
  return (
    <>
      <div className="flex items-center justify-between text-small text-muted">
        <span className="font-medium text-ink">Sentences</span>
        <span className="tabular-nums">
          {at + 1} of {SENTENCES.length}
        </span>
      </div>
      <article key={sentence.id} className="flex animate-flip-in flex-col gap-5 rounded-flash border border-line bg-main p-4 pb-6 shadow-panel sm:p-6">
        <Study sentence={sentence} vocabulary={vocabulary} big />
      </article>
      <div className="sticky bottom-[calc(68px+env(safe-area-inset-bottom))] z-10 grid grid-cols-2 gap-2 bg-main/95 pt-2 pb-1 backdrop-blur-sm md:bottom-4">
        <Button size="lg" disabled={at === 0} onClick={() => setAt(at - 1)}>
          <ArrowLeft size={16} /> Previous
        </Button>
        <Button variant="primary" size="lg" disabled={at === SENTENCES.length - 1} onClick={() => setAt(at + 1)}>
          Next <ArrowRight size={16} />
        </Button>
      </div>
    </>
  )
}

// ---------------------------------------------------------------- B: list

function List({ vocabulary }: { vocabulary: Vocabulary }) {
  const [open, setOpen] = useState<string>()
  return (
    <>
      <h1 className="text-[24px] font-semibold">Sentences</h1>
      <ul className="flex flex-col overflow-hidden rounded-flash border border-line bg-main">
        {SENTENCES.map((s) => (
          <li key={s.id} className="border-b border-line last:border-b-0">
            <button type="button" onClick={() => setOpen(open === s.id ? undefined : s.id)} className={clsx('flex w-full flex-col items-start gap-0.5 px-5 py-3.5 text-left hover:bg-field/50', open === s.id && 'bg-field/50')}>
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
                <Study sentence={s} vocabulary={vocabulary} hideHeading />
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

/** The card ids each word of the Sentence matches, found the way the story reader finds them. Never stored. */
function useCardIds(sentence: ProtoSentence, vocabulary: Vocabulary): string[][] {
  return useMemo(
    () => tokens(sentence).map((t) => (t.bare ? (annotate(t.bare, vocabulary.lexicon).find((p) => p.words > 0)?.cardIds ?? []) : [])),
    [sentence, vocabulary.lexicon],
  )
}

function Study({ sentence, vocabulary, big, hideHeading }: { sentence: ProtoSentence; vocabulary: Vocabulary; big?: boolean; hideHeading?: boolean }) {
  const say = useSay()
  const list = tokens(sentence)
  const cardIds = useCardIds(sentence, vocabulary)
  const [picked, setPicked] = useState<number>()
  const token: Token | undefined = picked === undefined ? undefined : list[picked]

  return (
    <>
      {!hideHeading && (
        <div className="flex flex-col items-center gap-2 pt-2 text-center">
          {sentence.source && <p className="text-chip text-muted">{sentence.source}</p>}
          <div className="flex items-start justify-center gap-2">
            <Words list={list} cardIds={cardIds} picked={picked} onPick={setPicked} className={big ? 'text-[28px] sm:text-[32px]' : 'text-[22px]'} />
            <Speaker onClick={() => say(sentence.german)} />
          </div>
          <p className="text-body text-muted">{sentence.translation}</p>
        </div>
      )}
      {hideHeading && (
        <div className="flex items-start gap-2">
          <Words list={list} cardIds={cardIds} picked={picked} onPick={setPicked} className="text-[22px]" />
          <Speaker onClick={() => say(sentence.german)} />
        </div>
      )}

      {token?.note && (
        <div className="grid animate-fade-in overflow-hidden rounded-row border border-line md:grid-cols-[minmax(0,1fr)_260px]">
          <NotePanel token={token} onSay={say} />
          {/* The flashcard, matched now and never stored: the story reader's own panel. */}
          <div className="border-t border-line p-4 md:border-t-0 md:border-l">
            <WordPanel key={`${sentence.id}:${picked}`} word={token.bare} sentence={sentence.german} cardIds={cardIds[picked!]} vocabulary={vocabulary} />
          </div>
        </div>
      )}
      {!token && <p className="text-center text-chip text-muted">Tap a word to see its note and its card.</p>}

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

/** Words with a card get the dotted underline, like known words in a story. */
function Words({ list, cardIds, picked, onPick, className }: { list: Token[]; cardIds: string[][]; picked?: number; onPick: (i?: number) => void; className: string }) {
  return (
    <p lang="de" className={clsx('leading-snug font-semibold text-balance', className)}>
      {list.map((t, i) => (
        <span key={i}>
          {i > 0 && ' '}
          <button
            type="button"
            onClick={() => onPick(picked === i ? undefined : i)}
            className={clsx(
              'rounded-md px-0.5 underline-offset-6 hover:bg-field',
              cardIds[i].length > 0 && 'underline decoration-sage-dot decoration-dotted decoration-2',
              picked === i && 'bg-sage text-sage-ink',
            )}
          >
            {t.text}
          </button>
        </span>
      ))}
    </p>
  )
}

function Speaker({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Play" className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-field text-muted hover:text-ink">
      <Volume2 size={16} />
    </button>
  )
}

function NotePanel({ token, onSay }: { token: Token; onSay: (t: string) => void }) {
  const note = token.note!
  const head = token.bare === note.word ? [note.word, ...(note.alsoTap ?? [])].join(' … ') : `${note.word} … ${token.bare}`
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 lang="de" className="text-[20px] font-semibold">
            {head}
          </h3>
          <p className="font-medium text-sage-ink">{note.translation}</p>
          <p className="text-chip text-muted">
            {[note.partOfSpeech, note.gender].filter(Boolean).join(', ')} · <span lang="de">{note.gender ? `${note.gender} ${note.baseForm}` : note.baseForm}</span>
          </p>
        </div>
        <Speaker onClick={() => onSay(head.replace(' … ', ' '))} />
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
    </div>
  )
}
