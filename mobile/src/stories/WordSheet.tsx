/*
 * What a tapped word is, in a sheet (the web's word panel and note): in a story, the AI's note on it
 * (its meaning, and why it has this form in this sentence); then its card, or a form to add it. The
 * Sentences screen opens it for the card alone, since the word's note is in the Sentence's card.
 */
import { cardForms, cardFromNote, cardText, kindLine, noteBaseForm, noteKindLine, shownBaseForm } from '@lernzeit/core/wordCards'
import { hasArabic } from '@lernzeit/core/meaning'
import { lookupKey, type Knowledge } from '@lernzeit/core/reader'
import type { StoryWordMatch } from '@lernzeit/core/storyWords'
import type { Card, StoryWord } from '@lernzeit/core/types'
import { useRouter } from 'expo-router'
import { ExternalLink, Lightbulb, Plus, Volume2 } from 'lucide-react-native'
import { useState } from 'react'
import { Linking, StyleSheet, Text, View } from 'react-native'
import { CardPicture, GermanLine } from '../cards/CardPicture'
import { INCOMPLETE_TAG, useDecks } from '../cards/data'
import { Meaning, MeaningRun, useMeaningInputStyle } from '../components/Meaning'
import { Inline } from '../components/RuleText'
import { setLearningLanguage, useLanguage } from '../data/learningLanguage'
import { FadeInUp, haptics } from '../motion'
import { useCanEditLibrary } from '../libraryAccess'
import { notice } from '../notice'
import { useLocalLibrary } from '../store/live'
import { useTheme } from '../theme'
import { Badge, Button, Chip, Field, IconButton, Sheet } from '../ui'
import { addStoryWord, type WordSource } from './data'
import type { Vocabulary } from './model'

const KNOWLEDGE: Record<Knowledge, { label: string; tone: 'accent' | 'lime' | 'neutral' }> = {
  new: { label: 'New', tone: 'neutral' },
  learning: { label: 'Learning', tone: 'accent' },
  known: { label: 'Known', tone: 'lime' },
}

/** The AI's note on a word where it stands: in its story sentence, or in the User's Sentence. */
export type PanelNote = Pick<StoryWord, 'alsoTap' | 'baseForm' | 'gender' | 'nounGender' | 'partOfSpeech' | 'translation'>

export interface TappedWord {
  word: string
  sentence: string
  cardIds: string[]
  /** A story's note on the word, shown at the top of the sheet. */
  match?: StoryWordMatch
  /** The note on the word where it stands, when it is not a story's `match`: it fills the add form in. */
  note?: PanelNote
  /** Where the word is read, for the sheet's wording and the tags of a card added from it. */
  from?: WordSource
}

export function WordSheet({ tapped, vocabulary, onClose, onSay }: { tapped: TappedWord | null; vocabulary: Vocabulary; onClose: () => void; onSay: (text: string) => void }) {
  return (
    <Sheet open={!!tapped} onClose={onClose} closeLabel="Close the word">
      {tapped ? <WordPanel key={`${tapped.word}:${tapped.sentence}`} tapped={tapped} vocabulary={vocabulary} onSay={onSay} onClose={onClose} /> : null}
    </Sheet>
  )
}

function WordPanel({ tapped, vocabulary, onSay, onClose }: { tapped: TappedWord; vocabulary: Vocabulary; onSay: (text: string) => void; onClose: () => void }) {
  const { spacing } = useTheme()
  const { code } = useLanguage()
  const { word, sentence, cardIds, match, from = 'story' } = tapped
  // Only a note about this very sentence: one from elsewhere may mean something else here.
  const note = tapped.note ?? (match?.here ? match.note : undefined)
  const [addedId, setAddedId] = useState<string>()
  // The "ein" of "steigt ... ein" is part of the verb, whatever cards share its spelling.
  const partOfVerb = note?.alsoTap?.some((part) => lookupKey(part) === lookupKey(word))
  const matched = partOfVerb ? [] : cardIds
  const ids = matched.length ? matched : addedId ? [addedId] : []
  const cards = ids.map((id) => vocabulary.cards.get(id)).filter((c): c is Card => !!c)
  return (
    <View style={{ gap: spacing.lg, paddingHorizontal: spacing.md, paddingBottom: spacing.md }}>
      {match ? (
        <FadeInUp index={0}>
          <WordNote word={word} match={match} onSay={onSay} />
        </FadeInUp>
      ) : null}
      {cards.length ? (
        cards.map((card, i) => (
          <FadeInUp key={card.id} index={i + 1}>
            <CardBlock card={card} knowledge={vocabulary.knowledge.get(card.id) ?? 'new'} isForm={cards.every((c) => ![c.german, cardText(c, code)].some((t) => lookupKey(t) === lookupKey(word)))} word={word} from={from} onSay={onSay} onClose={onClose} />
          </FadeInUp>
        ))
      ) : addedId ? null : (
        <FadeInUp index={1}>
          <UnknownWord word={partOfVerb && note ? note.baseForm : word} sentence={sentence} note={note} from={from} showHeader={!match} onSay={onSay} onAdded={setAddedId} />
        </FadeInUp>
      )}
    </View>
  )
}

function WordNote({ word, match, onSay }: { word: string; match: StoryWordMatch; onSay: (text: string) => void }) {
  const { colors, type, spacing, radius, fonts } = useTheme()
  const { code, name } = useLanguage()
  const { note, here } = match
  // A split verb reads and sounds as one: "steigt ... ein".
  const parts = here && note.alsoTap?.length ? [note.word, ...note.alsoTap] : [word]
  const kind = noteKindLine(note, code)
  const baseForm = shownBaseForm(note, word, code)
  const grammar = here ? note.grammar : undefined
  return (
    <View style={{ gap: spacing.md }}>
      <View style={[styles.row, { gap: spacing.md }]}>
        <View style={[styles.grow, { gap: 2 }]}>
          <Text style={[type.title, { color: colors.ink }]}>{parts.join(' … ')}</Text>
          <Meaning text={note.translation} style={[type.section, { color: colors.accentInk }]} />
          <Text style={[type.small, { color: colors.muted }]}>{[kind, baseForm].filter(Boolean).join(' · ')}</Text>
        </View>
        <IconButton icon={Volume2} label={`Play ${name} audio`} variant="raised" onPress={() => onSay(parts.join(' '))} />
      </View>
      {note.meaning ? <Inline text={note.meaning} style={[type.body, { color: colors.ink2 }]} /> : null}
      {!here && note.grammar ? <Text style={[type.small, { color: colors.muted }]}>From another sentence in this story.</Text> : null}
      {grammar ? (
        <View style={{ backgroundColor: colors.raised, borderRadius: radius.block, padding: spacing.lg, gap: spacing.sm }}>
          <Text style={[type.chip, { color: colors.muted }]}>Why this form?</Text>
          <Inline text={grammar.rule} style={[type.bodyMedium, { color: colors.ink, fontFamily: fonts.semibold }]} />
          <Inline text={grammar.why} style={[type.small, { color: colors.ink2 }]} />
          <View style={[styles.row, { gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.sm }]}>
            <View style={styles.grow}>
              <Text style={[type.small, { color: colors.ink, fontFamily: fonts.medium }]}>{grammar.example.text}</Text>
              <Meaning text={grammar.example.translation} style={[type.chip, { color: colors.muted }]} />
            </View>
            <IconButton icon={Volume2} label="Listen to the example" variant="ghost" size={36} onPress={() => onSay(grammar.example.text)} />
          </View>
        </View>
      ) : null}
      {note.tip ? (
        <View style={[styles.row, hasArabic(note.tip) && styles.reverse, { gap: spacing.sm, alignItems: 'flex-start' }]}>
          <Lightbulb size={14} strokeWidth={1.8} color={colors.muted} style={{ marginTop: 2 }} />
          <Inline text={note.tip} style={[type.small, styles.grow, { color: colors.muted }]} />
        </View>
      ) : null}
    </View>
  )
}

function CardBlock({ card, knowledge, isForm, word, from, onSay, onClose }: { card: Card; knowledge: Knowledge; isForm: boolean; word: string; from: WordSource; onSay: (text: string) => void; onClose: () => void }) {
  const { colors, type, spacing, radius } = useTheme()
  const { code, name } = useLanguage()
  const library = useLocalLibrary()
  const router = useRouter()
  const kind = kindLine(card, code)
  const rows = cardForms(card, code, { tenses: false })
  if (card.exampleDe) rows.push(['Example', card.exampleDe])
  const chip = KNOWLEDGE[knowledge]
  return (
    <View style={{ gap: spacing.md }}>
      {isForm ? <Text style={[type.small, { color: colors.muted }]}>{`${word} in the ${from} is a form of:`}</Text> : null}
      <CardPicture card={card} height={140} emojiSize={56} style={{ borderRadius: radius.block }} />
      <View style={[styles.row, { gap: spacing.md }]}>
        <View style={[styles.grow, { gap: 2 }]}>
          <GermanLine card={card} style={[type.title, { fontSize: 24, lineHeight: 30, color: colors.ink }]} />
          <Text style={[type.small, { color: colors.muted }]}>
            <MeaningRun text={card.english} style={type.small} />
            {` · ${kind}`}
          </Text>
        </View>
        <IconButton icon={Volume2} label={`Play ${name} audio`} variant="raised" onPress={() => onSay(cardText(card, code))} />
      </View>
      <View style={[styles.row, { gap: spacing.xs }]}>
        <Badge label={chip.label} tone={chip.tone} />
        {card.tags.includes(INCOMPLETE_TAG) ? <Badge label="Incomplete" tone="neutral" /> : null}
      </View>
      {rows.length ? (
        <View style={{ gap: spacing.sm }}>
          {rows.map(([label, value]) => (
            <View key={label} style={[styles.row, { gap: spacing.md, alignItems: 'flex-start' }]}>
              <Text style={[type.small, { color: colors.muted, width: 84 }]}>{label}</Text>
              <Text style={[type.small, styles.grow, { color: colors.ink }]}>{value}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <Button
        label="Open card"
        variant="soft"
        onPress={() => {
          onClose()
          // The User goes on in the language of the card, so that Cards has it when they come to it.
          setLearningLanguage(library, code)
          router.push(`/card/${card.id}`)
        }}
      />
    </View>
  )
}

function UnknownWord({ word, sentence, note, from, showHeader, onSay, onAdded }: { word: string; sentence: string; note?: PanelNote; from: WordSource; showHeader: boolean; onSay: (text: string) => void; onAdded: (id: string) => void }) {
  const { colors, type, spacing, radius } = useTheme()
  const { code, name, meaning } = useLanguage()
  const meaningInput = useMeaningInputStyle()
  const library = useLocalLibrary()
  const decks = useDecks()
  const canEdit = useCanEditLibrary()
  const [german, setGerman] = useState(note ? noteBaseForm(note) : word)
  const [english, setEnglish] = useState(note?.translation ?? '')
  const [deckId, setDeckId] = useState(decks[0]?.id)
  const ready = !!german.trim() && !!english.trim()
  const add = () => {
    if (!ready) return
    // The word, meaning, gender and Kind from the note; plural, feminine and conjugation stay empty.
    const card = addStoryWord(library, { language: code, german, english, deckId, sentence, ...(note && cardFromNote(note, german)), from })
    haptics.success()
    notice(`Added “${cardText(card, code)}”`)
    onAdded(card.id)
  }
  return (
    <View style={{ gap: spacing.md }}>
      {showHeader ? (
        <View style={[styles.row, { gap: spacing.md }]}>
          <View style={[styles.grow, { gap: 2 }]}>
            <Text style={[type.title, { color: colors.ink }]}>{word}</Text>
            <Text style={[type.small, { color: colors.muted }]}>Not in your decks yet.</Text>
          </View>
          <IconButton icon={Volume2} label={`Play ${name} audio`} variant="raised" onPress={() => onSay(word)} />
        </View>
      ) : null}
      {/* A note from another sentence may mean something else here, so the dictionary stays one tap away. */}
      {!note && code === 'de' ? (
        <Button label="Look it up on LEO" variant="ghost" size="sm" icon={<ExternalLink size={14} strokeWidth={1.8} color={colors.ink} />} onPress={() => void Linking.openURL(`https://dict.leo.org/englisch-deutsch/${encodeURIComponent(word)}`)} style={{ alignSelf: 'flex-start' }} />
      ) : null}
      {/* Adding a card changes the Library, so a Normal user only looks the word up. */}
      {canEdit ? (
        <View style={{ backgroundColor: colors.raised, borderRadius: radius.block, padding: spacing.lg, gap: spacing.md }}>
          <Text style={[type.bodyMedium, { color: colors.ink }]}>Add it to a deck</Text>
          <Field label={code === 'de' ? 'German (the base form, der Hund, gehen)' : name} value={german} onChangeText={setGerman} onCanvas autoCapitalize="none" autoCorrect={false} />
          <Field label={meaning.name} value={english} onChangeText={setEnglish} style={meaningInput} onCanvas placeholder="Meaning" autoCapitalize="none" />
          {decks.length > 1 ? (
            <View style={styles.wrap}>
              {decks.map((d) => (
                <Chip key={d.id} label={d.name} selected={deckId === d.id} onPress={() => setDeckId(d.id)} />
              ))}
            </View>
          ) : null}
          <Text style={[type.chip, { color: colors.muted }]}>
            {`Example from the ${from}: `}
            <Text style={{ color: colors.ink2 }}>{sentence}</Text>
          </Text>
          <Button label="Add card" icon={<Plus size={16} strokeWidth={2} color={colors.onPrimary} />} disabled={!ready} onPress={add} haptic="tap" />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  reverse: { flexDirection: 'row-reverse' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
