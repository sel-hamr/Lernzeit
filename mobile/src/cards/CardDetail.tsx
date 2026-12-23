import { wordKind } from '@lernzeit/core/german'
import { cardForms, cardText, kindLine } from '@lernzeit/core/wordCards'
import type { Card } from '@lernzeit/core/types'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Pencil, Play, SearchX, Volume2 } from 'lucide-react-native'
import { StyleSheet, Text, View } from 'react-native'
import { Meaning } from '../components/Meaning'
import { Screen } from '../components/Screen'
import { useLanguage } from '../data/learningLanguage'
import { useSettings } from '../data/settings'
import { FadeInUp } from '../motion'
import { sayOptions, speak as speakText } from '../speech'
import { useLiveQuery } from '../store/live'
import { useTheme } from '../theme'
import { Badge, Button, EmptyState, IconButton } from '../ui'
import { CardPicture, GermanLine } from './CardPicture'
import { useCanEditLibrary } from '../libraryAccess'
import { useDecks } from './data'
import { KeepCardLanguage } from './KeepCardLanguage'

/** One card in its own Learning language: picture, the word with its article, its meaning, forms and examples. */
export function CardDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return (
    <KeepCardLanguage cardId={id}>
      <Detail />
    </KeepCardLanguage>
  )
}

function Detail() {
  const { code, meaning } = useLanguage()
  const { id } = useLocalSearchParams<{ id: string }>()
  const card = useLiveQuery(['cards'], (l) => l.get<Card>('cards', String(id)), [id])
  const decks = useDecks()
  const settings = useSettings()
  const router = useRouter()
  const canEdit = useCanEditLibrary()
  const { colors, type, spacing, radius, shadow, fonts } = useTheme()
  if (!card) {
    return (
      <Screen title="Card">
        <EmptyState icon={SearchX} title="This card is gone" body="It was deleted, here or on another device." />
      </Screen>
    )
  }
  const speak = (text: string) => speakText(text, sayOptions(settings))
  const exampleMeaning = `Example, ${meaning.name}`
  const lines = (
    [
      ['Kind', card.type === 'word' ? kindLine(card, code) : wordKind(card)],
      ...cardForms(card, code, { tenses: true }),
      ['Example', card.exampleDe],
      [exampleMeaning, card.exampleEn],
      ['Tags', card.tags.join(', ')],
    ] as [string, string | undefined][]
  ).filter((l): l is [string, string] => !!l[1])
  const deckName = decks.find((d) => d.id === card.deckId)?.name
  return (
    <Screen
      title="Card"
      right={canEdit ? <IconButton icon={Pencil} label="Edit" iconSize={18} onPress={() => router.push({ pathname: '/card/edit', params: { id: card.id } })} /> : undefined}
      footer={
        <View style={[styles.row, { gap: spacing.sm }]}>
          <Button label="Listen" variant="soft" icon={<Volume2 size={17} color={colors.ink} />} onPress={() => speak(cardText(card, code))} style={styles.grow} />
          <Button label="Practise" icon={<Play size={14} color={colors.onPrimary} fill={colors.onPrimary} />} onPress={() => router.push({ pathname: '/practice', params: { card: card.id } })} style={styles.grow} />
        </View>
      }
    >
      <FadeInUp index={0} style={[{ backgroundColor: colors.card, borderRadius: radius.card, padding: spacing.md, gap: spacing.lg }, shadow.card]}>
        <CardPicture card={card} height={220} style={{ borderRadius: radius.block }} />
        <View style={{ gap: spacing.xs, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm }}>
          {deckName ? <Badge label={deckName} tone="accent" /> : null}
          <GermanLine card={card} style={[type.title, { color: colors.ink, paddingTop: spacing.xs }]} />
          <Meaning text={card.english} style={[type.section, { color: colors.muted, fontFamily: fonts.medium }]} />
        </View>
      </FadeInUp>
      {lines.length ? (
        <FadeInUp index={1} style={[{ backgroundColor: colors.card, borderRadius: radius.card, paddingHorizontal: spacing.xl, paddingVertical: spacing.xs }, shadow.card]}>
          {lines.map(([label, value], i) => (
            <View key={label} style={{ paddingVertical: spacing.md, gap: 2, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: colors.line }}>
              <Text style={[type.chip, { color: colors.muted }]}>{label}</Text>
              {label === exampleMeaning ? <Meaning text={value} style={[type.body, { color: colors.ink }]} /> : <Text style={[type.body, { color: colors.ink }]}>{value}</Text>}
            </View>
          ))}
        </FadeInUp>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({ grow: { flex: 1 }, row: { flexDirection: 'row', alignItems: 'center' } })
