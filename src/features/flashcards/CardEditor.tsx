import { useCallback, useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { ExternalLink, Trash2, Volume2 } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { Field, Input, Segmented, Select, Textarea } from '@/components/ui/form'
import { useFeedback } from '@/components/ui/feedback'
import { createDeck, deleteCard, INCOMPLETE_TAG, saveCard, type ImageChange } from '@/data/cards'
import { useAllDecks, useCard, useDecks, useLanguage, useLearningText, useMeaningField, useSettings, useLibraryTopics } from '@/data/hooks'
import type { Card, CardType, Gender, NounGender, Tense } from '@lernzeit/core/types'
import type { CardEditorRequest } from '@/app/ui'
import { KeepLanguage } from '@/app/learningLanguage'
import { tenseProblem, TENSES } from '@lernzeit/core/conjugation'
import { parseCloze, stripCloze } from '@lernzeit/core/german'
import { languageOf } from '@lernzeit/core/languages'
import { cardExamples, cardProblems, cardText, kindFields, kindOf, normalizeWord, partOfSpeechFor, personNames, readWord, tenseName, tensesOf, type Kind, type KindField } from '@lernzeit/core/wordCards'
import { speak, voiceOptions } from '@/data/voice'
import { ImagePicker } from './ImagePicker'

const TYPE_OPTIONS: { value: CardType; label: string }[] = [
  { value: 'word', label: 'Word' },
  { value: 'sentence', label: 'Sentence' },
  { value: 'cloze', label: 'Cloze' },
]

const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: 'noun', label: 'Noun' },
  { value: 'verb', label: 'Verb' },
  { value: 'adjective', label: 'Adjective' },
  { value: 'other', label: 'Other' },
]

const GENDER_TEXT: Record<Gender, string> = { der: 'text-der!', die: 'text-die!', das: 'text-das!' }
/** French masculine takes der's colour and feminine die's. */
const NOUN_GENDER_TEXT: Record<NounGender, string> = { m: GENDER_TEXT.der, f: GENDER_TEXT.die }

const NOUN_GENDER_OPTIONS: { value: NounGender | 'none'; label: React.ReactNode }[] = [
  { value: 'none', label: '—' },
  { value: 'm', label: <span className="text-der">masculine</span> },
  { value: 'f', label: <span className="text-die">feminine</span> },
]

const GENDER_OPTIONS: { value: Gender | 'none'; label: React.ReactNode }[] = [
  { value: 'none', label: '—' },
  { value: 'der', label: <span className="text-der">der</span> },
  { value: 'die', label: <span className="text-die">die</span> },
  { value: 'das', label: <span className="text-das">das</span> },
]

export function CardEditorDialog({ request, onClose }: { request: CardEditorRequest | null; onClose: () => void }) {
  const card = useCard(request?.cardId)
  const decks = useAllDecks()
  const loading = !decks || (!!request?.cardId && !card)
  // A card stays in its Learning language, so the editor offers that language's decks.
  const deckId = card?.deckId ?? request?.deckId
  const language = deckId ? languageOf(decks?.find((d) => d.id === deckId)) : undefined
  return (
    <Dialog open={!!request} onClose={onClose} title={request?.cardId ? 'Edit card' : 'Add card'} size="lg">
      {request && !loading && (
        <KeepLanguage key={request.cardId ?? 'new'} language={language}>
          <CardForm card={card} request={request} onDone={onClose} />
        </KeepLanguage>
      )}
    </Dialog>
  )
}

interface FormState {
  type: CardType
  deckId: string
  /** No Kind is picked on a new card, and none is needed. */
  kind: Kind | 'none'
  english: string
  german: string
  gender: Gender | 'none'
  nounGender: NounGender | 'none'
  plural: string
  feminine: string
  verbForms: string
  present: string
  past: string
  perfect: string
  future: string
  exampleDe: string
  exampleEn: string
  emoji: string
  tags: string
}

function initialState(card: Card | undefined, request: CardEditorRequest, fallbackDeck: string): FormState {
  return {
    type: card?.type ?? request.type ?? 'word',
    deckId: card?.deckId ?? request.deckId ?? fallbackDeck,
    // An existing card gets its Kind from what it holds.
    kind: (card && kindOf(card)) ?? 'none',
    english: card?.english ?? '',
    german: card?.german ?? '',
    gender: card?.gender ?? 'none',
    nounGender: card?.nounGender ?? 'none',
    plural: card?.plural ?? '',
    feminine: card?.feminine ?? '',
    verbForms: card?.verbForms ?? '',
    present: card?.conjugation?.present ?? '',
    past: card?.conjugation?.past ?? '',
    perfect: card?.conjugation?.perfect ?? '',
    future: card?.conjugation?.future ?? '',
    exampleDe: card?.exampleDe ?? '',
    exampleEn: card?.exampleEn ?? '',
    emoji: card?.emoji ?? '',
    tags: (card?.tags ?? []).filter((t) => t !== INCOMPLETE_TAG || !!card).join(', '),
  }
}

function CardForm({ card, request, onDone }: { card?: Card; request: CardEditorRequest; onDone: () => void }) {
  const learning = useLearningText()
  const meaningField = useMeaningField()
  const language = useLanguage()
  const examples = cardExamples(language.code)
  const decks = useDecks()
  const topics = useLibraryTopics()
  const settings = useSettings()
  const { toast, confirm } = useFeedback()
  const formRef = useRef<HTMLFormElement>(null)
  const germanRef = useRef<HTMLTextAreaElement>(null)
  const [state, setState] = useState<FormState>(() => initialState(card, request, decks[0]?.id ?? ''))
  const [image, setImage] = useState<ImageChange>({ kind: 'keep' })
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<keyof FormState | 'conjugation', string>>>({})
  const [newDeckName, setNewDeckName] = useState<string | null>(null)
  const [seed] = useState(() => card?.id ?? crypto.randomUUID())

  const deckId = state.deckId || decks[0]?.id || ''
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setState((s) => ({ ...s, [key]: value }))
    setErrors((e) => ({ ...e, [key]: undefined, ...(TENSES.includes(key as Tense) && { conjugation: undefined }) }))
  }
  const onImage = useCallback((change: ImageChange) => setImage(change), [])

  /** The card as it would be saved, read in its Learning language. */
  const cardFields = () =>
    normalizeWord(
      {
        type: state.type,
        english: state.english.trim(),
        german: state.german,
        gender: state.gender === 'none' ? undefined : state.gender,
        nounGender: state.nounGender === 'none' ? undefined : state.nounGender,
        partOfSpeech: partOfSpeechFor(state.type === 'word' && state.kind !== 'none' ? state.kind : undefined, card?.partOfSpeech),
        feminine: state.feminine.trim() || undefined,
        conjugation: { present: state.present, past: state.past, perfect: state.perfect, future: state.future },
      },
      language.code,
    )

  const validate = (): boolean => {
    const next: typeof errors = {}
    if (!state.english.trim()) next.english = state.type === 'word' ? `Add the ${language.meaning.name} word` : `Add the ${language.meaning.name} sentence`
    if (!state.german.trim()) next.german = state.type === 'word' ? `Add the ${language.name} word` : `Add the ${language.name} sentence`
    if (state.type === 'cloze' && state.german.trim() && !parseCloze(state.german)) next.german = 'Mark the hidden word like {{this}}'
    if (state.type === 'word') for (const tense of TENSES) if (tenseProblem(state[tense])) next[tense] = tenseProblem(state[tense])
    // What does not fit the language (core's wordCards.ts), under its field.
    for (const { field, message } of cardProblems(cardFields(), language.code)) {
      next[field] ??= message
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const save = async (addAnother: boolean) => {
    if (saving || !validate()) return
    setSaving(true)
    try {
      let targetDeck = deckId
      if (newDeckName !== null) {
        const deck = await createDeck({ name: newDeckName || 'New deck', language: language.code, topicId: topics[0]?.id })
        targetDeck = deck.id
        setNewDeckName(null)
        set('deckId', deck.id)
      } else if (!targetDeck) {
        const deck = await createDeck({ name: `${language.name} words`, language: language.code, topicId: topics[0]?.id })
        targetDeck = deck.id
        set('deckId', deck.id)
      }
      let tags = state.tags.split(',').map((t) => t.trim()).filter(Boolean)
      const willHaveImage = image.kind === 'set' || (image.kind === 'keep' && !!card?.imageId) || !!state.emoji.trim()
      // Once a quick-added card gets a picture it is no longer incomplete.
      if (willHaveImage) tags = tags.filter((t) => t !== INCOMPLETE_TAG)
      await saveCard(
        {
          ...cardFields(),
          deckId: targetDeck,
          plural: state.plural,
          verbForms: state.verbForms,
          exampleDe: state.exampleDe,
          exampleEn: state.exampleEn,
          emoji: state.emoji,
          tags,
        },
        image,
        card?.id,
      )
      if (addAnother) {
        toast('Card saved')
        setState((s) => ({ ...initialState(undefined, { ...request, type: s.type }, targetDeck), tags: s.tags }))
        setImage({ kind: 'keep' })
        germanRef.current?.form?.querySelector<HTMLInputElement>('#card-english')?.focus()
      } else {
        toast(card ? 'Card updated' : 'Card added')
        onDone()
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save the card', { tone: 'error' })
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!card) return
    const ok = await confirm({ title: 'Delete this card?', body: 'Its review history is deleted too.', confirmLabel: 'Delete', danger: true })
    if (!ok) return
    await deleteCard(card.id)
    toast('Card deleted')
    onDone()
  }

  // Typing "der Hund" fills in the gender and keeps just the word; "la pomme" fills it in; both make
  // it a Noun. English drops "the" from a Noun and "to" from a Verb.
  const onGermanBlur = () => {
    if (state.type !== 'word') return
    const read = readWord(language.code, state.german, state.kind === 'none' ? undefined : state.kind)
    setState((s) => ({
      ...s,
      german: read.german,
      gender: read.gender ?? s.gender,
      nounGender: read.nounGender ?? s.nounGender,
      kind: s.kind === 'none' && read.kind ? read.kind : s.kind,
    }))
  }

  // The fields of the card's Kind in its language; one with text in it stays after the Kind changes.
  const fields = kindFields(language.code, state.kind === 'none' ? undefined : state.kind)
  const tenses = [...tensesOf(language.code), ...TENSES.filter((t) => !tensesOf(language.code).includes(t) && state[t].trim())]
  const filled: Record<KindField, boolean> = {
    gender: state.gender !== 'none',
    nounGender: state.nounGender !== 'none',
    plural: !!state.plural.trim(),
    feminine: !!state.feminine.trim(),
    verbForms: !!state.verbForms.trim(),
    conjugation: TENSES.some((t) => state[t].trim()),
  }
  const shows = (field: KindField) => fields.includes(field) || filled[field]
  const wordColour = state.gender !== 'none' ? GENDER_TEXT[state.gender] : language.code === 'fr' && state.nounGender !== 'none' ? NOUN_GENDER_TEXT[state.nounGender] : undefined

  const hideSelection = () => {
    const el = germanRef.current
    if (!el) return
    const { selectionStart: a, selectionEnd: b, value } = el
    const picked = value.slice(a, b)
    if (!picked.trim()) {
      toast('Select the word to hide first')
      return
    }
    // Only one word is hidden: earlier markers are removed.
    const lead = picked.match(/^\s*/)![0]
    const trail = picked.match(/\s*$/)![0]
    const word = stripCloze(picked).trim()
    set('german', `${stripCloze(value.slice(0, a))}${lead}{{${word}}}${trail}${stripCloze(value.slice(b))}`)
  }

  useEffect(() => {
    const el = formRef.current
    if (!el) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        void save(false)
      }
    }
    el.addEventListener('keydown', onKey)
    return () => el.removeEventListener('keydown', onKey)
  })

  const cloze = state.type === 'cloze' ? parseCloze(state.german) : null
  const photoQuery = (card?.imageQuery ?? state.english.split(/[,;(]/)[0]).trim()
  const word = state.type === 'word'

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault()
        void save(false)
      }}
      className="flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-end gap-3">
        <Segmented label="Card type" options={TYPE_OPTIONS} value={state.type} onChange={(v) => set('type', v)} size="sm" />
        <div className="min-w-45 flex-1">
          {newDeckName === null ? (
            <Select
              aria-label="Deck"
              value={deckId}
              onChange={(e) => (e.target.value === '__new' ? setNewDeckName('') : set('deckId', e.target.value))}
            >
              {!decks.length && <option value="">{language.name} words</option>}
              {decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
              <option value="__new">New deck…</option>
            </Select>
          ) : (
            <div className="flex gap-2">
              <Input autoFocus aria-label="New deck name" placeholder="New deck name" value={newDeckName} onChange={(e) => setNewDeckName(e.target.value)} />
              {decks.length > 0 && (
                <Button variant="ghost" onClick={() => setNewDeckName(null)}>
                  Cancel
                </Button>
              )}
            </div>
          )}
          {errors.deckId && <div className="pt-1 text-chip text-red-ink">{errors.deckId}</div>}
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-[1fr_240px]">
        <div className="flex flex-col gap-4">
          <Field label={word ? language.meaning.name : `${language.meaning.name} sentence`} htmlFor="card-english" error={errors.english}>
            <Input
              id="card-english"
              autoFocus={!card}
              value={state.english}
              onChange={(e) => set('english', e.target.value)}
              placeholder={word ? examples.meaning : examples.sentenceMeaning}
              {...meaningField}
            />
          </Field>

          <Field
            label={state.type === 'cloze' ? `${language.name} sentence, hidden word in {{ }}` : word ? language.name : `${language.name} sentence`}
            htmlFor="card-german"
            error={errors.german}
            hint={
              state.type === 'cloze'
                ? cloze
                  ? `Shown as: ${cloze.masked} → ${cloze.answer}`
                  : `Example: ${examples.cloze}`
                : word
                  ? examples.wordHint
                  : undefined
            }
          >
            <div className="flex items-start gap-2">
              {word ? (
                <Input
                  id="card-german"
                  value={state.german}
                  onChange={(e) => set('german', e.target.value)}
                  onBlur={onGermanBlur}
                  placeholder={examples.word}
                  className={clsx('flex-1', wordColour)}
                  autoComplete="off"
                  {...learning}
                />
              ) : (
                <Textarea
                  id="card-german"
                  ref={germanRef}
                  rows={2}
                  value={state.german}
                  onChange={(e) => set('german', e.target.value)}
                  placeholder={state.type === 'cloze' ? examples.cloze : examples.sentence}
                  className="flex-1"
                  {...learning}
                />
              )}
              <Button
                variant="outline"
                iconOnly
                aria-label="Listen"
                onClick={() => speak(cardText(cardFields(), language.code), voiceOptions(settings))}
              >
                <Volume2 size={17} strokeWidth={1.8} />
              </Button>
            </div>
            {state.type === 'cloze' && (
              <div>
                <Button size="sm" variant="soft" onClick={hideSelection} className="mt-1">
                  Hide selected word
                </Button>
              </div>
            )}
          </Field>

          {word && (
            <>
              <Field label="Kind" hint={state.kind === 'none' ? 'Not needed. Pick one to fill in its forms.' : undefined}>
                <Segmented label="Kind" options={KIND_OPTIONS} value={state.kind} onChange={(v) => set('kind', v)} size="sm" className="self-start" />
              </Field>
              {shows('gender') && (
                <Field label="Gender" error={errors.gender}>
                  <Segmented label="Gender" options={GENDER_OPTIONS} value={state.gender} onChange={(v) => set('gender', v)} size="sm" className="self-start" />
                </Field>
              )}
              {shows('nounGender') && (
                <Field label="Gender" error={errors.nounGender ?? errors.gender} hint={state.nounGender === 'none' ? 'Pick it for l’ and les; it may stay empty.' : undefined}>
                  <Segmented label="Gender" options={NOUN_GENDER_OPTIONS} value={state.nounGender} onChange={(v) => set('nounGender', v)} size="sm" className="self-start" />
                </Field>
              )}
              {(shows('plural') || shows('feminine') || shows('verbForms')) && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {shows('plural') && (
                    <Field label="Plural" htmlFor="card-plural" hint={language.code === 'de' ? undefined : 'Only an irregular one.'}>
                      <Input id="card-plural" value={state.plural} onChange={(e) => set('plural', e.target.value)} placeholder={examples.plural} {...learning} />
                    </Field>
                  )}
                  {shows('feminine') && (
                    <Field label="Feminine" htmlFor="card-feminine" error={errors.feminine} hint="When it differs from the masculine.">
                      <Input id="card-feminine" value={state.feminine} onChange={(e) => set('feminine', e.target.value)} placeholder={examples.feminine} {...learning} />
                    </Field>
                  )}
                  {shows('verbForms') && (
                    <Field label="Verb forms" htmlFor="card-verb">
                      <Input id="card-verb" value={state.verbForms} onChange={(e) => set('verbForms', e.target.value)} placeholder={examples.verbForms} {...learning} />
                    </Field>
                  )}
                </div>
              )}
              {shows('conjugation') && (
                <fieldset className="flex flex-col gap-3">
                  <legend className="mb-1.5 text-small font-medium text-ink-2">Conjugation</legend>
                  <p className="text-chip text-pretty text-muted">
                    Six forms each, for {personNames(language.code).join(', ') || 'the six persons'}. Use – for a form that does not exist and / between two right spellings. Grammar practice asks these.
                  </p>
                  {errors.conjugation && <div className="text-chip text-red-ink">{errors.conjugation}</div>}
                  {tenses.map((tense) => (
                    <Field key={tense} label={tenseName(language.code, tense)} htmlFor={`card-${tense}`} error={errors[tense]}>
                      <Input
                        id={`card-${tense}`}
                        value={state[tense]}
                        onChange={(e) => set(tense, e.target.value)}
                        placeholder={examples.tenses[tense]}
                        aria-invalid={!!errors[tense]}
                        {...learning}
                      />
                    </Field>
                  ))}
                </fieldset>
              )}
              <Field label={`Example sentence (${language.name})`} htmlFor="card-ex-de">
                <Input id="card-ex-de" value={state.exampleDe} onChange={(e) => set('exampleDe', e.target.value)} placeholder={examples.sentence} {...learning} />
              </Field>
              <Field label={`Example sentence (${language.meaning.name})`} htmlFor="card-ex-en">
                <Input
                  id="card-ex-en"
                  value={state.exampleEn}
                  onChange={(e) => set('exampleEn', e.target.value)}
                  placeholder={examples.sentenceMeaning}
                  {...meaningField}
                />
              </Field>
            </>
          )}

          <Field label="Tags" htmlFor="card-tags" hint="Separate with commas, e.g. Animals, A1">
            <Input id="card-tags" value={state.tags} onChange={(e) => set('tags', e.target.value)} placeholder="Animals, A1" />
          </Field>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-small font-medium text-ink-2">Image {word && <span className="font-normal text-muted">(recommended)</span>}</span>
          <ImagePicker currentImageId={card?.imageId} emoji={state.emoji} seed={seed} value={image} onChange={onImage} pasteTarget={formRef} />
          <span className="text-chip text-muted">Saved at most 600px wide to keep things small.</span>
          <div className="flex items-end gap-2 pt-2">
            <Field label="Or an emoji" htmlFor="card-emoji" className="w-24">
              <Input
                id="card-emoji"
                value={state.emoji}
                onChange={(e) => set('emoji', [...e.target.value].slice(0, 8).join(''))}
                placeholder="🐕"
                className="text-center font-emoji text-[20px]"
                autoComplete="off"
              />
            </Field>
            {photoQuery && (
              <a
                href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(photoQuery)}`}
                target="_blank"
                rel="noreferrer"
                className="mb-2.5 inline-flex items-center gap-1 text-small text-sage-ink hover:text-ink"
              >
                Search photos <ExternalLink size={13} strokeWidth={1.8} />
              </a>
            )}
          </div>
          <span className="text-chip text-muted">An uploaded image is shown instead of the emoji. Copy a photo from the search and paste it here.</span>
        </div>
      </div>

      <div className="sticky bottom-0 z-10 -mx-6 -mb-5 flex flex-wrap items-center gap-2 border-t border-line bg-soft px-6 py-3.5 pb-[max(14px,env(safe-area-inset-bottom))]">
        {card && (
          <Button variant="ghost" className="text-red-ink hover:text-red-ink" icon={<Trash2 size={15} strokeWidth={1.8} />} onClick={() => void remove()}>
            Delete
          </Button>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          {!card && (
            <Button variant="outline" disabled={saving} onClick={() => void save(true)}>
              Save and add another
            </Button>
          )}
          <Button variant="primary" type="submit" disabled={saving}>
            {card ? 'Save changes' : 'Add card'}
          </Button>
        </div>
      </div>
    </form>
  )
}
