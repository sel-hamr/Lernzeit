import { cardText } from '@lernzeit/core/wordCards'
import { count } from '@lernzeit/core/text'
import type { Card, Doc, Story } from '@lernzeit/core/types'
import { useRouter } from 'expo-router'
import { BookOpen, ChevronLeft, ChevronRight, FileText, Search, SearchX, X, type LucideIcon } from 'lucide-react-native'
import { useMemo, useState, type ReactNode } from 'react'
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { CardPicture, GermanLine } from '../src/cards/CardPicture'
import { useCards, useDecks } from '../src/cards/data'
import { MeaningRun, useMeaningString } from '../src/components/Meaning'
import { cardMatches } from '../src/cards/search'
import { KeepLanguage, useLanguage } from '../src/data/learningLanguage'
import { useDocs } from '../src/docs/data'
import { useHiddenFeatures } from '../src/features'
import { FadeInUp, Pressable } from '../src/motion'
import { useStories } from '../src/stories/data'
import { useTheme } from '../src/theme'
import { EmptyState, IconButton, Tile } from '../src/ui'

/** At most this many hits per kind, so a one-letter query stays quick. */
const LIMIT = 40

type Item =
  | { kind: 'header'; key: string; label: string }
  | { kind: 'card'; key: string; card: Card }
  | { kind: 'story'; key: string; story: Story; line: string }
  | { kind: 'doc'; key: string; doc: Doc; line: string }

/** A found card's meaning, isolated so an Arabic one keeps its direction, and its deck. Nothing when it has neither. */
function CardLine({ meaning, deck }: { meaning: string; deck?: string }) {
  const { type } = useTheme()
  if (!meaning && !deck) return null
  return (
    <>
      {meaning ? <MeaningRun text={meaning} style={type.small} /> : null}
      {meaning && deck ? ' · ' : ''}
      {deck}
    </>
  )
}

/** The words around the first hit in a long text, on one line: "…am Meer und der Hund…". */

function snippet(text: string, q: string, around = 40): string {
  const flat = text.replace(/[#*_>`[\]()!]/g, '').replace(/\s+/g, ' ').trim()
  const at = flat.toLowerCase().indexOf(q.toLowerCase())
  if (at < 0) return flat.slice(0, around * 2)
  const start = Math.max(0, at - around)
  return `${start > 0 ? '…' : ''}${flat.slice(start, at + q.length + around)}${at + q.length + around < flat.length ? '…' : ''}`
}

const has = (q: string, ...texts: (string | undefined)[]) => texts.some((t) => !!t && t.toLowerCase().includes(q))

/** Search, in the Learning language it opened in: its cards and stories, and your docs, as you type; a tap opens the one you want. */
export default function SearchPage() {
  return (
    <KeepLanguage>
      <SearchScreen />
    </KeepLanguage>
  )
}

function SearchScreen() {
  const { code, name, meaning } = useLanguage()
  const { colors, type, spacing, radius, shadow } = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const cards = useCards()
  const decks = useDecks()
  const stories = useStories()
  const docs = useDocs()
  const hidden = useHiddenFeatures()
  const [query, setQuery] = useState('')
  const q = query.trim()
  const deckNames = useMemo(() => new Map(decks.map((d) => [d.id, d.name])), [decks])

  const { items, total } = useMemo(() => {
    if (!q) return { items: [] as Item[], total: 0 }
    const lower = q.toLowerCase()
    const foundCards = hidden.includes('flashcards') ? [] : cards.filter((c) => cardMatches(c, q, code)).sort((a, b) => a.german.localeCompare(b.german, code))
    const foundStories = hidden.includes('stories') ? [] : stories.filter((s) => has(lower, s.title, s.text, s.translation, s.tags.join(' ')))
    const foundDocs = hidden.includes('docs') ? [] : docs.filter((d) => has(lower, d.title, d.body, d.tags.join(' ')))
    const list: Item[] = []
    const section = (label: string, n: number) => list.push({ kind: 'header', key: `h-${label}`, label: n > LIMIT ? `${label} · first ${LIMIT} of ${n}` : `${label} · ${n}` })
    if (foundCards.length) {
      section('Cards', foundCards.length)
      for (const card of foundCards.slice(0, LIMIT)) list.push({ kind: 'card', key: `c-${card.id}`, card })
    }
    if (foundStories.length) {
      section('Stories', foundStories.length)
      for (const story of foundStories.slice(0, LIMIT)) list.push({ kind: 'story', key: `s-${story.id}`, story, line: has(lower, story.title) ? snippet(story.text, '', 40) : snippet(story.text + ' ' + (story.translation ?? ''), q) })
    }
    if (foundDocs.length) {
      section('Docs', foundDocs.length)
      for (const doc of foundDocs.slice(0, LIMIT)) list.push({ kind: 'doc', key: `d-${doc.id}`, doc, line: has(lower, doc.title) ? snippet(doc.body, '', 40) : snippet(doc.body, q) })
    }
    return { items: list, total: foundCards.length + foundStories.length + foundDocs.length }
  }, [q, cards, stories, docs, hidden, code])

  const meaningString = useMeaningString()
  const what = [!hidden.includes('flashcards') && 'cards', !hidden.includes('stories') && 'stories', !hidden.includes('docs') && 'docs'].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1')

  const row = (onPress: () => void, label: string, left: ReactNode, title: ReactNode, line: ReactNode) => (
    <Pressable
      onPress={onPress}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.row, { backgroundColor: colors.card, borderRadius: radius.block, padding: spacing.sm, paddingRight: spacing.md, gap: spacing.md }, shadow.card]}
    >
      {left}
      <View style={[styles.grow, { gap: 2 }]}>
        {title}
        {line ? (
          <Text style={[type.small, { color: colors.muted }]} numberOfLines={1}>
            {line}
          </Text>
        ) : null}
      </View>
      <ChevronRight size={18} strokeWidth={1.8} color={colors.muted} />
    </Pressable>
  )
  const plainTitle = (text: string) => (
    <Text style={[type.bodyMedium, { color: colors.ink }]} numberOfLines={2}>
      {text}
    </Text>
  )
  const tile = (Icon: LucideIcon) => (
    <View style={styles.tileBox}>
      <Tile bg={colors.raised} size={44}>
        <Icon size={20} strokeWidth={1.8} color={colors.ink2} />
      </Tile>
    </View>
  )

  const render = (item: Item): ReactNode => {
    switch (item.kind) {
      case 'header':
        return (
          <Text style={[type.small, { color: colors.muted, paddingHorizontal: 4, paddingTop: spacing.md }]} accessibilityRole="header">
            {item.label}
          </Text>
        )
      case 'card':
        return row(
          () => router.push(`/card/${item.card.id}`),
          `Card: ${cardText(item.card, code)}, ${meaningString(item.card.english)}`,
          <CardPicture card={item.card} height={56} emojiSize={28} style={{ width: 56, borderRadius: 14 }} />,
          <GermanLine card={item.card} numberOfLines={2} style={[type.bodyMedium, { color: colors.ink }]} />,
          item.card.english || deckNames.get(item.card.deckId) ? <CardLine meaning={item.card.english} deck={deckNames.get(item.card.deckId)} /> : null,
        )
      case 'story':
        return row(() => router.push(`/story/${item.story.id}`), `Story: ${item.story.title}`, tile(BookOpen), plainTitle(item.story.title), item.line)
      case 'doc':
        return row(() => router.push(`/doc/${item.doc.id}`), `Doc: ${item.doc.title || 'Untitled'}`, tile(FileText), plainTitle(item.doc.title || 'Untitled'), item.line)
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.page, { backgroundColor: colors.canvas, paddingTop: insets.top }]}>
      <View style={[styles.header, { paddingHorizontal: spacing.pageX - 4, gap: spacing.sm }]}>
        <IconButton icon={ChevronLeft} label="Back" iconSize={22} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        <View style={[styles.field, { backgroundColor: colors.card, borderRadius: radius.pill, paddingHorizontal: spacing.lg, gap: spacing.sm }, shadow.card]}>
          <Search size={18} strokeWidth={1.8} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={`Search your ${what || 'library'}`}
            placeholderTextColor={colors.muted}
            selectionColor={colors.ink}
            cursorColor={colors.ink}
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel="Search"
            style={[type.body, styles.input, { color: colors.ink }]}
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} scaleTo={0.85} accessibilityRole="button" accessibilityLabel="Clear the search" hitSlop={12}>
              <X size={18} strokeWidth={1.8} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <FlatList
        data={items}
        keyExtractor={(i) => i.key}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: spacing.pageX, paddingTop: spacing.xs, paddingBottom: insets.bottom + spacing.xxl, gap: spacing.sm }}
        ListEmptyComponent={
          <FadeInUp style={{ paddingTop: spacing.sm }}>
            {q ? (
              <EmptyState icon={SearchX} title="Nothing found" body={`Nothing in your ${what || 'library'} has “${q}” in it. Check the spelling, or try the ${meaning.name} word.`} />
            ) : (
              <EmptyState icon={Search} title="Search everything" body={cards.length || stories.length || docs.length ? `Type a word in ${name} or ${meaning.name} to look through your ${what}.` : 'Once you add cards, stories or docs, you can find them here.'} />
            )}
          </FadeInUp>
        }
        accessibilityLabel={q ? `${count(total, 'result')}` : undefined}
        initialNumToRender={12}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        renderItem={({ item, index }) => (
          // Only the first screenful rises in; results further down just show.
          <FadeInUp index={index} still={index >= 8}>
            {render(item)}
          </FadeInUp>
        )}
      />
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  header: { height: 64, flexDirection: 'row', alignItems: 'center' },
  field: { flex: 1, height: 48, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, height: 48, paddingVertical: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  tileBox: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
})
