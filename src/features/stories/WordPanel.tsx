import { useId, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { ExternalLink, Plus, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Meaning } from '@/components/Meaning'
import { Chip } from '@/components/ui/primitives'
import { Field, Input, Select } from '@/components/ui/form'
import { useFeedback } from '@/components/ui/feedback'
import { CardImage } from '@/components/CardImage'
import { CardGerman } from '@/components/GermanWord'
import { Inline } from '@/features/grammar/RuleText'
import { useUI } from '@/app/ui'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { createDeck, INCOMPLETE_TAG, saveCard } from '@/data/cards'
import { useDecks, useLanguage, useLearningText, useMeaningField, useMeaningText, useLibraryTopics } from '@/data/hooks'
import { setLearningLanguage } from '@/data/learningLanguage'
import { STORY_TAG } from '@/data/stories'
import type { Card, StoryWord, TopicColor } from '@lernzeit/core/types'
import { LAST_DECK_KEY } from '@/features/flashcards/QuickAdd'
import { storage } from '@/lib/browser'
import { cardForms, cardFromNote, cardText, kindLine, noteBaseForm, noteKindLine } from '@lernzeit/core/wordCards'
import { dictionaryLink, lookupKey, type Knowledge, type PassageMeaning } from '@lernzeit/core/reader'
import { useSay } from '@/components/useSay'
import type { Vocabulary } from './vocabulary'

/** The chip matches the word's highlight in the text. */
const KNOWLEDGE_CHIP: Record<Knowledge, { label: string; color?: TopicColor }> = {
  new: { label: 'New', color: 'sand' },
  learning: { label: 'Learning', color: 'sage' },
  known: { label: 'Known' },
}

/** The AI's note on a word where it stands: in its story sentence, or in the User's Sentence. */
export type PanelNote = Pick<StoryWord, 'alsoTap' | 'baseForm' | 'gender' | 'nounGender' | 'partOfSpeech' | 'translation'>

/** Where the tapped word is read, for the panel's wording. */
export type WordSource = 'story' | 'sentence'

/**
 * What a tapped word means here, by the AI's note on it, and what it is in your decks: its card (or
 * cards). A word with neither gets the meaning of the text around it and a dictionary, and those who
 * change the Library a form to add it, which the note fills in.
 */
export function WordPanel({
  word,
  sentence,
  cardIds,
  vocabulary,
  note,
  passage,
  from = 'story',
}: {
  word: string
  sentence: string
  cardIds: string[]
  vocabulary: Vocabulary
  /** Only a note about this very sentence: one from elsewhere may mean something else here. */
  note?: PanelNote
  /** What the text around the word means, for a word without a note or a card. */
  passage?: PassageMeaning
  from?: WordSource
}) {
  // A word added here has no form that matches the text when it was saved in its base form.
  const [addedId, setAddedId] = useState<string>()
  const say = useSay()
  // The "ein" of "steigt ... ein" is part of the verb, whatever cards share its spelling.
  const partOfVerb = note?.alsoTap?.some((part) => lookupKey(part) === lookupKey(word))
  const matched = partOfVerb ? [] : cardIds
  const ids = matched.length ? matched : addedId ? [addedId] : []
  const cards = ids.map((id) => vocabulary.cards.get(id)).filter((c): c is Card => !!c)

  if (cards.length) return <WordCards word={word} cards={cards} vocabulary={vocabulary} note={note} from={from} onSpeak={say} />
  // The card was just added and the live query has not caught up yet.
  if (addedId) return null
  return <UnknownWord word={partOfVerb && note ? note.baseForm : word} sentence={sentence} note={note} passage={passage} from={from} onSpeak={say} onAdded={setAddedId} />
}

/** The meaning the note gives the word where it stands. A card may show another one. */
function MeaningHere({ note, from }: { note: PanelNote; from: WordSource }) {
  const { code } = useLanguage()
  return (
    <div className="flex flex-col gap-0.5 px-2">
      <p className="text-chip text-muted">In this {from}</p>
      <p className="text-section leading-snug font-medium text-sage-ink">
        <Meaning text={note.translation} />
      </p>
      <p className="text-chip text-muted">{noteKindLine(note, code)}</p>
    </div>
  )
}

function WordCards({
  word,
  cards,
  vocabulary,
  note,
  from,
  onSpeak,
}: {
  word: string
  cards: Card[]
  vocabulary: Vocabulary
  note?: PanelNote
  from: WordSource
  onSpeak: (text: string) => void
}) {
  const learning = useLearningText()
  const { code } = useLanguage()
  const isForm = cards.every((c) => ![c.german, cardText(c, code)].some((text) => lookupKey(text) === lookupKey(word)))
  return (
    <div className="flex flex-col gap-5">
      {note && <MeaningHere note={note} from={from} />}
      <h2 className="-mb-2 px-2 text-small font-medium text-muted">{cards.length > 1 ? 'Your cards' : 'Your card'}</h2>
      {isForm && (
        <p className="px-2 text-small text-muted">
          <span {...learning} className="font-medium text-ink">
            {word}
          </span>{' '}
          in the {from} is a form of:
        </p>
      )}
      {cards.map((card) => (
        <CardBlock key={card.id} card={card} knowledge={vocabulary.knowledge.get(card.id) ?? 'new'} compact={cards.length > 1} onSpeak={onSpeak} />
      ))}
    </div>
  )
}

function CardBlock({ card, knowledge, compact, onSpeak }: { card: Card; knowledge: Knowledge; compact: boolean; onSpeak: (text: string) => void }) {
  const learning = useLearningText()
  const language = useLanguage()
  const navigate = useNavigate()
  const chip = KNOWLEDGE_CHIP[knowledge]
  const kind = kindLine(card, language.code)
  // Flashcards shows the current language, which another device may have switched since this text was opened.
  const openCard = async () => {
    await setLearningLanguage(language.code)
    navigate(`/flashcards?card=${card.id}`)
  }
  const rows = cardForms(card, language.code, { tenses: false })
  if (card.exampleDe) rows.push(['Example', card.exampleDe])

  return (
    <article className="flex flex-col gap-3.5">
      <CardImage imageId={card.imageId} emoji={card.emoji} label={card.german} seed={card.id} alt={card.english} className={compact ? 'h-24' : 'h-40'} />
      <div className="flex items-start justify-between gap-3 px-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 {...learning} className="text-[20px] leading-tight font-semibold tracking-[-0.01em]">
            <CardGerman card={card} />
          </h3>
          <div className="text-small text-muted">
            <Meaning text={card.english} /> · {kind}
          </div>
        </div>
        <Button variant="outline" iconOnly aria-label={`Play ${language.name} audio`} onClick={() => onSpeak(cardText(card, language.code))}>
          <Volume2 size={18} strokeWidth={1.8} />
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5 px-2">
        {chip.color ? (
          <Chip tone="topic" color={chip.color}>
            {chip.label}
          </Chip>
        ) : (
          <Chip tone="neutral">{chip.label}</Chip>
        )}
        {card.tags.includes(INCOMPLETE_TAG) && <Chip tone="soft">Incomplete</Chip>}
      </div>
      {rows.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-2 text-small">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted">{label}</dt>
              <dd {...learning} className="text-right">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <Button variant="outline" className="mx-2" onClick={() => void openCard()}>
        Open card
      </Button>
    </article>
  )
}

function UnknownWord({
  word,
  sentence,
  note,
  passage,
  from,
  onSpeak,
  onAdded,
}: {
  word: string
  sentence: string
  note?: PanelNote
  passage?: PassageMeaning
  from: WordSource
  onSpeak: (text: string) => void
  onAdded: (cardId: string) => void
}) {
  const learning = useLearningText()
  const meaningText = useMeaningText()
  const language = useLanguage()
  const dictionary = dictionaryLink(word, language.code)
  // Only those who change the Library add a word as a card.
  const canEdit = useCanEditLibrary()
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3 px-1">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 {...learning} className="text-[22px] leading-tight font-semibold tracking-[-0.01em] break-words">
            {word}
          </h3>
          <p className="text-small text-muted">Not in your decks yet.</p>
        </div>
        <Button variant="outline" iconOnly aria-label={`Play ${language.name} audio`} onClick={() => onSpeak(word)}>
          <Volume2 size={18} strokeWidth={1.8} />
        </Button>
      </div>
      {note && <MeaningHere note={note} from={from} />}
      {!note && passage && (
        <div className="flex flex-col gap-1.5 rounded-row bg-field px-3.5 py-3">
          <p className="text-chip text-muted">What this {passage.of} means</p>
          {passage.of === 'sentence' && (
            <p {...learning} className="text-small text-pretty text-ink-2">
              {passage.text}
            </p>
          )}
          <p {...meaningText} className="text-body text-pretty">
            <Inline text={passage.translation} />
          </p>
        </div>
      )}
      {/* A note from another sentence may mean something else here, so a dictionary stays one tap away. */}
      {!note && (
        <a
          href={dictionary.href}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-10 items-center gap-1 self-start px-1 text-small text-accent-ink hover:text-ink"
        >
          Look it up on {dictionary.name} <ExternalLink size={13} strokeWidth={1.8} aria-hidden />
        </a>
      )}
      {canEdit && <AddWordForm word={word} sentence={sentence} note={note} from={from} onAdded={onAdded} />}
    </div>
  )
}

/** Adds the word as a card, with its sentence as the example. A note about this sentence fills the form in. */
function AddWordForm({ word, sentence, note, from, onAdded }: { word: string; sentence: string; note?: PanelNote; from: WordSource; onAdded: (cardId: string) => void }) {
  const learning = useLearningText()
  const meaningField = useMeaningField()
  const language = useLanguage()
  const decks = useDecks()
  const topics = useLibraryTopics()
  const { toast } = useFeedback()
  const { openCardEditor } = useUI()
  const id = useId()
  const [german, setGerman] = useState(note ? noteBaseForm(note) : word)
  const [english, setEnglish] = useState(note?.translation ?? '')
  const [deckId, setDeckId] = useState(() => storage.get(LAST_DECK_KEY) ?? '')
  const [saving, setSaving] = useState(false)
  const effectiveDeck = decks.some((d) => d.id === deckId) ? deckId : (decks[0]?.id ?? '')
  const ready = !!german.trim() && !!english.trim() && !saving

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready) return
    setSaving(true)
    try {
      const target = effectiveDeck || (await createDeck({ name: `${language.name} words`, language: language.code, topicId: topics[0]?.id })).id
      const card = await saveCard(
        // The word, meaning, gender and Kind from the note; plural, feminine and conjugation stay empty.
        { deckId: target, type: 'word', english, german, ...(note && cardFromNote(note, german)), exampleDe: sentence, tags: from === 'story' ? [INCOMPLETE_TAG, STORY_TAG] : [INCOMPLETE_TAG] },
        { kind: 'keep' },
      )
      storage.set(LAST_DECK_KEY, target)
      toast(`Added “${cardText(card, language.code)}”`, { action: { label: 'Edit', onClick: () => openCardEditor({ cardId: card.id }) } })
      onAdded(card.id)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add the word', { tone: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3.5 rounded-row border border-line bg-soft p-4">
      <div className="text-small font-medium">Add it to a deck</div>
      <Field label={language.name} htmlFor={`${id}-de`} hint={language.code === 'de' ? 'The base form, with the article for a noun: der Hund, gehen' : undefined}>
        <Input id={`${id}-de`} value={german} onChange={(e) => setGerman(e.target.value)} autoComplete="off" {...learning} />
      </Field>
      <Field label={language.meaning.name} htmlFor={`${id}-en`}>
        <Input id={`${id}-en`} value={english} onChange={(e) => setEnglish(e.target.value)} placeholder="Meaning" autoComplete="off" {...meaningField} />
      </Field>
      {decks.length > 1 && (
        <Field label="Deck" htmlFor={`${id}-deck`}>
          <Select id={`${id}-deck`} value={effectiveDeck} onChange={(e) => setDeckId(e.target.value)}>
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <p className="text-chip text-muted">
        Example from the {from}:{' '}
        <span {...learning} className="text-ink-2">
          {sentence}
        </span>
      </p>
      <Button type="submit" variant="primary" disabled={!ready} icon={<Plus size={16} strokeWidth={1.8} />}>
        Add card
      </Button>
    </form>
  )
}
