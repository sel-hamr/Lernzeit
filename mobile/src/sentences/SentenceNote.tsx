/*
 * Claude's note on a tapped word of a Sentence, inside the card (the web's SentenceNote): what it
 * means, why it has this form, why it sits where it does, its forms, a tip and the grammar topic it
 * belongs to.
 */
import { GENDER_LABEL } from '@lernzeit/core/german'
import { lookupKey } from '@lernzeit/core/reader'
import { baseFormText } from '@lernzeit/core/storyWords'
import type { SentenceWord } from '@lernzeit/core/types'
import { useRouter } from 'expo-router'
import { ArrowRight, Lightbulb, Volume2, X } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Inline } from '../components/RuleText'
import { useLanguage } from '../data/learningLanguage'
import { FadeInUp, Pressable } from '../motion'
import { useTheme } from '../theme'
import { IconButton } from '../ui'

/** The grammar topics a Sentence may link to, by id. A deleted topic is missing, and its link is not shown. */
export type TopicTitles = Map<string, string>

/** A link to a Library grammar topic, or nothing when the topic is gone or Grammar is turned off. */
export function TopicLink({ id, topics }: { id?: string; topics: TopicTitles }) {
  const { colors, type, fonts } = useTheme()
  const router = useRouter()
  const title = id && topics.get(id)
  if (!id || !title) return null
  return (
    <Pressable onPress={() => router.push(`/grammar/${id}`)} accessibilityRole="link" accessibilityLabel={title} hitSlop={8} style={[styles.row, { gap: 4, alignSelf: 'flex-start' }]}>
      <ArrowRight size={13} strokeWidth={2} color={colors.accentInk} />
      <Text style={[type.small, { color: colors.accentInk, fontFamily: fonts.semibold }]}>{title}</Text>
    </Pressable>
  )
}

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
  /** Below the note, beside the topic link: Show card or Add to a deck. */
  children?: ReactNode
}) {
  const { colors, type, spacing, radius } = useTheme()
  const { name } = useLanguage()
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
    <FadeInUp>
      <View accessibilityLabel={`Note on ${parts.join(' … ')}`} style={{ backgroundColor: colors.raised, borderRadius: radius.block, padding: spacing.lg, gap: spacing.md }}>
        <View style={[styles.row, { gap: spacing.sm, alignItems: 'flex-start' }]}>
          <View style={[styles.grow, { gap: 2 }]}>
            <Text style={[type.headline, { color: colors.ink }]}>{parts.join(' … ')}</Text>
            <Text style={[type.bodyMedium, { color: colors.accentInk }]}>{note.translation}</Text>
            <Text style={[type.chip, { color: colors.muted }]}>{[kind, !isBaseForm && baseFormText(note)].filter(Boolean).join(' · ')}</Text>
          </View>
          <IconButton icon={Volume2} label={`Play ${name} audio`} variant="ghost" size={36} onPress={() => onSpeak(parts.join(' '))} />
          <IconButton icon={X} label="Close the note" variant="ghost" size={36} onPress={onClose} />
        </View>

        <Inline text={note.meaning} style={[type.body, { color: colors.ink2 }]} />

        <View style={{ gap: spacing.sm }}>
          {rows.map(([label, value]) => (
            <View key={label} style={[styles.row, { gap: spacing.md, alignItems: 'flex-start' }]}>
              <Text style={[type.small, { color: colors.muted, width: 64 }]}>{label}</Text>
              <Inline text={value} style={[type.small, styles.grow, { color: colors.ink2 }]} />
            </View>
          ))}
        </View>

        {note.tip ? (
          <View style={[styles.row, { gap: spacing.sm, alignItems: 'flex-start' }]}>
            <Lightbulb size={14} strokeWidth={1.8} color={colors.muted} style={{ marginTop: 2 }} />
            <Inline text={note.tip} style={[type.chip, styles.grow, { color: colors.muted }]} />
          </View>
        ) : null}

        <View style={[styles.row, styles.wrap, { gap: spacing.md, justifyContent: 'space-between' }]}>
          <TopicLink id={note.whyHere.grammarTopicId} topics={topics} />
          {children}
        </View>
      </View>
    </FadeInUp>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
})
