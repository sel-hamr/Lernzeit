import { TENSES } from '@lernzeit/core/conjugation'
import type { Card, CardType, Gender, NounGender } from '@lernzeit/core/types'
import { cardExamples, cardProblems, kindFields, kindOf, normalizeWord, partOfSpeechFor, personNames, readWord, tenseName, tensesOf, type Kind, type KindField } from '@lernzeit/core/wordCards'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Camera, ImagePlus, Images, Trash2, X } from 'lucide-react-native'
import { useState } from 'react'
import { Alert, Image, StyleSheet, Text, View } from 'react-native'
import { Screen } from '../components/Screen'
import { useDiscardGuard } from '../components/useDiscardGuard'
import { useLanguage } from '../data/learningLanguage'
import { useLiveQuery, useLocalLibrary } from '../store/live'
import type { ImageFile } from '../store/library'
import { useTheme } from '../theme'
import { FadeInUp } from '../motion'
import { useMeaningInputStyle } from '../components/Meaning'
import { Button, Card as Panel, Chip, Field, SelectRow } from '../ui'
import { deleteCard, saveCard, useDecks, type ImageChange } from './data'
import { pickCardImage } from './images'
import { KeepCardLanguage } from './KeepCardLanguage'

const TYPES: { value: CardType; label: string }[] = [
  { value: 'word', label: 'Word' },
  { value: 'sentence', label: 'Sentence' },
  { value: 'cloze', label: 'Fill the gap' },
]
const GENDERS: (Gender | '')[] = ['', 'der', 'die', 'das']
const NOUN_GENDERS: [NounGender | '', string][] = [['', 'None'], ['m', 'masculine'], ['f', 'feminine']]
const KINDS: [Kind, string][] = [['noun', 'Noun'], ['verb', 'Verb'], ['adjective', 'Adjective'], ['other', 'Other']]

/** The card editor, for a new card (`deckId` given) or an existing one (`id`), in the Learning language of its Deck. */
export function CardEditor() {
  const { id, deckId, language } = useLocalSearchParams<{ id?: string; deckId?: string; language?: string }>()
  return (
    <KeepCardLanguage cardId={id} deckId={deckId} language={language}>
      <Editor />
    </KeepCardLanguage>
  )
}

function Editor() {
  const { code, name, meaning } = useLanguage()
  const meaningInput = useMeaningInputStyle()
  const { id, deckId: deckParam } = useLocalSearchParams<{ id?: string; deckId?: string }>()
  const library = useLocalLibrary()
  const router = useRouter()
  const { colors, type, spacing, radius, shadow } = useTheme()
  const decks = useDecks()
  const existing = useLiveQuery(['cards'], (l) => (id ? l.get<Card>('cards', String(id)) : undefined), [id])
  const [form, setForm] = useState(() => ({
    deckId: existing?.deckId ?? (deckParam && decks.some((d) => d.id === deckParam) ? String(deckParam) : decks[0]?.id ?? ''),
    type: (existing?.type ?? 'word') as CardType,
    // None on a new card; an existing one gets its Kind from what it holds.
    kind: ((existing && kindOf(existing)) ?? '') as Kind | '',
    english: existing?.english ?? '',
    german: existing?.german ?? '',
    gender: (existing?.gender ?? '') as Gender | '',
    nounGender: (existing?.nounGender ?? '') as NounGender | '',
    plural: existing?.plural ?? '',
    feminine: existing?.feminine ?? '',
    verbForms: existing?.verbForms ?? '',
    present: existing?.conjugation?.present ?? '',
    past: existing?.conjugation?.past ?? '',
    perfect: existing?.conjugation?.perfect ?? '',
    future: existing?.conjugation?.future ?? '',
    exampleDe: existing?.exampleDe ?? '',
    exampleEn: existing?.exampleEn ?? '',
    emoji: existing?.emoji ?? '',
    tags: (existing?.tags ?? []).join(', '),
  }))
  const [image, setImage] = useState<ImageChange>({ kind: 'keep' })
  // Back with unsaved changes asks first.
  const [initial] = useState(form)
  const leave = useDiscardGuard(image.kind !== 'keep' || JSON.stringify(form) !== JSON.stringify(initial))
  const [error, setError] = useState<string>()
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }))
  const currentFile = useLiveQuery(['imageFiles'], (l) => (existing?.imageId ? l.imageFile(existing.imageId) : undefined), [existing?.imageId])
  const shown: ImageFile | undefined = image.kind === 'set' ? image.file : image.kind === 'keep' ? currentFile : undefined

  const pick = async (source: 'camera' | 'gallery') => {
    try {
      const file = await pickCardImage(source)
      if (file) setImage({ kind: 'set', file })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get the picture.')
    }
  }

  const examples = cardExamples(code)
  const word = form.type === 'word'
  // The fields of the Kind in this language; one with text in it stays after the Kind changes.
  const fields = kindFields(code, form.kind || undefined)
  const filled: Record<KindField, boolean> = {
    gender: !!form.gender,
    nounGender: !!form.nounGender,
    plural: !!form.plural.trim(),
    feminine: !!form.feminine.trim(),
    verbForms: !!form.verbForms.trim(),
    conjugation: TENSES.some((t) => form[t].trim()),
  }
  const shows = (field: KindField) => word && (fields.includes(field) || filled[field])
  const tenses = [...tensesOf(code), ...TENSES.filter((t) => !tensesOf(code).includes(t) && form[t].trim())]

  // "der Hund" moves the article to the gender, "la pomme" fills the gender in, and both make it a
  // Noun; English drops "the" from a Noun and "to" from a Verb.
  const readTyped = () => {
    if (!word) return
    const read = readWord(code, form.german, form.kind || undefined)
    setForm((f) => ({ ...f, german: read.german, gender: read.gender ?? f.gender, nounGender: read.nounGender ?? f.nounGender, kind: !f.kind && read.kind ? read.kind : f.kind }))
  }

  const save = () => {
    if (!form.deckId) return setError('Add a deck first.')
    if (!form.english.trim() || !form.german.trim()) return setError(`${meaning.name} and ${name} are both needed.`)
    if (form.type === 'cloze' && !/\{\{.+?\}\}/.test(form.german)) return setError(`Mark the gap with {{ }}, like: ${examples.cloze}`)
    const card = normalizeWord(
      {
        type: form.type,
        english: form.english.trim(),
        german: form.german,
        gender: word && form.gender ? form.gender : undefined,
        nounGender: word && form.nounGender ? form.nounGender : undefined,
        partOfSpeech: partOfSpeechFor(word ? form.kind || undefined : undefined, existing?.partOfSpeech),
        feminine: form.feminine.trim() || undefined,
        conjugation: { present: form.present, past: form.past, perfect: form.perfect, future: form.future },
      },
      code,
    )
    const [problem] = cardProblems(card, code)
    if (problem) return setError(problem.message)
    try {
      saveCard(
        library,
        {
          ...card,
          deckId: form.deckId,
          plural: form.plural,
          verbForms: form.verbForms,
          exampleDe: form.exampleDe,
          exampleEn: form.exampleEn,
          emoji: form.emoji,
          tags: form.tags.split(',').map((t) => t.trim()),
        },
        image,
        existing?.id,
      )
    } catch (e) {
      return setError(e instanceof Error ? e.message : 'Could not save the card.')
    }
    leave(() => router.back())
  }

  const remove = () =>
    Alert.alert('Delete this card?', 'Its progress is deleted with it, on every device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          if (existing) deleteCard(library, existing.id)
          leave(() => router.dismissTo('/flashcards'))
        },
      },
    ])

  const small = (label: string, Icon: typeof Camera, onPress: () => void) => <Button label={label} variant="soft" size="sm" icon={<Icon size={15} strokeWidth={1.8} color={colors.ink} />} onPress={onPress} />

  return (
    <Screen
      title={existing ? 'Edit card' : 'New card'}
      footer={
        <View style={{ gap: spacing.sm }}>
          {/* Next to Save, so a refused save is seen and not lost below the form. */}
          {error ? (
            <View style={{ backgroundColor: colors.dangerSoft, borderRadius: radius.row, paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}>
              <Text style={[type.bodyMedium, { color: colors.dangerInk }]} accessibilityRole="alert">
                {error}
              </Text>
            </View>
          ) : null}
          <View style={[styles.row, { gap: spacing.sm }]}>
            {existing ? <Button label="Delete" variant="danger" size="lg" icon={<Trash2 size={16} color={colors.dangerInk} />} onPress={remove} /> : null}
            <Button label="Save card" size="lg" onPress={save} haptic="tap" style={styles.grow} />
          </View>
        </View>
      }
    >
      <FadeInUp index={0}>
        <View style={[styles.picture, { borderRadius: radius.card, backgroundColor: colors.card }, shadow.card]}>
          {shown ? (
            <>
              <Image source={{ uri: shown.path }} accessibilityLabel="Card picture" resizeMode="cover" style={styles.fill} />
              <View style={[styles.overlay, { gap: spacing.sm, padding: spacing.md }]}>
                {small('Camera', Camera, () => void pick('camera'))}
                {small('Gallery', Images, () => void pick('gallery'))}
                {small('Remove', X, () => setImage({ kind: 'remove' }))}
              </View>
            </>
          ) : (
            <View style={[styles.empty, { gap: spacing.md }]}>
              <View style={[styles.tile, { backgroundColor: colors.accentSoft }]}>
                <ImagePlus size={26} strokeWidth={1.8} color={colors.accentInk} />
              </View>
              <Text style={[type.small, { color: colors.muted }]}>A picture helps the word stick</Text>
              <View style={[styles.row, { gap: spacing.sm }]}>
                {small('Camera', Camera, () => void pick('camera'))}
                {small('Gallery', Images, () => void pick('gallery'))}
              </View>
            </View>
          )}
        </View>
      </FadeInUp>

      <FadeInUp index={1}>
        <Panel>
          <View style={[styles.row, { gap: spacing.sm }]}>
            {TYPES.map((t) => (
              <Chip key={t.value} label={t.label} selected={form.type === t.value} onPress={() => set('type', t.value)} />
            ))}
          </View>
          <SelectRow label="Deck" value={form.deckId} display={decks.find((d) => d.id === form.deckId)?.name ?? 'No deck'} options={decks.map((d) => ({ value: d.id, label: d.name }))} onChange={(v) => set('deckId', v)} />
        </Panel>
      </FadeInUp>

      <FadeInUp index={2}>
        <Panel title="Words">
          <Field label={meaning.name} value={form.english} onChangeText={(v) => set('english', v)} style={meaningInput} autoCapitalize="none" />
          <Field
            label={form.type === 'cloze' ? `${name} sentence, gap in {{ }}` : form.type === 'word' && code === 'de' ? 'German (without article)' : name}
            value={form.german}
            onChangeText={(v) => set('german', v)}
            onBlur={readTyped}
            placeholder={form.type === 'cloze' ? examples.cloze : word ? examples.word : examples.sentence}
            autoCapitalize="none"
            multiline={!word}
          />
          {word ? <Text style={[type.small, { color: colors.muted, paddingHorizontal: 4 }]}>{examples.wordHint}</Text> : null}
          {word ? (
            <>
              <Text style={[type.small, { color: colors.muted, paddingHorizontal: 4 }]}>Kind</Text>
              <View style={[styles.row, { gap: spacing.sm }]}>
                {KINDS.map(([k, label]) => (
                  <Chip key={k} label={label} selected={form.kind === k} onPress={() => set('kind', k)} />
                ))}
              </View>
            </>
          ) : null}
          {shows('gender') ? (
            <>
              <Text style={[type.small, { color: colors.muted, paddingHorizontal: 4 }]}>Article</Text>
              <View style={[styles.row, { gap: spacing.sm }]}>
                {GENDERS.map((g) => (
                  <Chip key={g || 'none'} label={g || 'None'} color={g ? colors[g] : undefined} selected={form.gender === g} onPress={() => set('gender', g)} />
                ))}
              </View>
            </>
          ) : null}
          {shows('nounGender') ? (
            <>
              <Text style={[type.small, { color: colors.muted, paddingHorizontal: 4 }]}>Gender, for l’ and les</Text>
              <View style={[styles.row, { gap: spacing.sm }]}>
                {NOUN_GENDERS.map(([g, label]) => (
                  <Chip key={label} label={label} color={g ? colors[g === 'm' ? 'der' : 'die'] : undefined} selected={form.nounGender === g} onPress={() => set('nounGender', g)} />
                ))}
              </View>
            </>
          ) : null}
          {shows('plural') ? <Field label={code === 'de' ? 'Plural' : 'Plural, only an irregular one'} value={form.plural} onChangeText={(v) => set('plural', v)} placeholder={examples.plural} autoCapitalize="none" /> : null}
          {shows('feminine') ? <Field label="Feminine, when it differs" value={form.feminine} onChangeText={(v) => set('feminine', v)} placeholder={examples.feminine} autoCapitalize="none" /> : null}
        </Panel>
      </FadeInUp>

      {shows('verbForms') || shows('conjugation') ? (
        <FadeInUp index={3}>
          <Panel title="Verb" hint={shows('conjugation') ? `Conjugation, six forms per line, for ${personNames(code).join(', ')}` : undefined}>
            {shows('verbForms') ? <Field label="Verb forms" value={form.verbForms} onChangeText={(v) => set('verbForms', v)} placeholder={examples.verbForms} autoCapitalize="none" /> : null}
            {shows('conjugation')
              ? tenses.map((t) => <Field key={t} label={tenseName(code, t)} value={form[t]} onChangeText={(v) => set(t, v)} placeholder={examples.tenses[t]} autoCapitalize="none" />)
              : null}
          </Panel>
        </FadeInUp>
      ) : null}

      <FadeInUp index={4}>
        <Panel title="Examples">
          <Field label={`Example (${name})`} value={form.exampleDe} onChangeText={(v) => set('exampleDe', v)} multiline />
          <Field label={`Example (${meaning.name})`} value={form.exampleEn} onChangeText={(v) => set('exampleEn', v)} style={meaningInput} multiline />
        </Panel>
      </FadeInUp>

      <FadeInUp index={5}>
        <Panel title="Extras">
          <Field label="Emoji (used when there is no picture)" value={form.emoji} onChangeText={(v) => set('emoji', v)} />
          <Field label="Tags, separated by commas" value={form.tags} onChangeText={(v) => set('tags', v)} autoCapitalize="none" />
        </Panel>
      </FadeInUp>
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  fill: { width: '100%', height: '100%' },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  picture: { height: 220, overflow: 'hidden' },
  overlay: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', flexWrap: 'wrap' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tile: { width: 56, height: 56, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
})
