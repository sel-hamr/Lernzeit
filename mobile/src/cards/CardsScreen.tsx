import { cardText } from '@lernzeit/core/wordCards'
import { hasArabic } from '@lernzeit/core/meaning'
import type { LearningLanguage } from '@lernzeit/core/languages'
import { ALL_DIRECTIONS, roundSizes } from '@lernzeit/core/practice'
import type { Card, Direction } from '@lernzeit/core/types'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { CalendarDays, Check, ChevronDown, ChevronRight, Copy, Ellipsis, FolderPlus, History, Play, Plus, Search, SearchX, SlidersHorizontal, Upload, X } from 'lucide-react-native'
import { memo, useCallback, useMemo, useRef, useState, type ComponentRef } from 'react'
import { count } from '@lernzeit/core/text'
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { haptics, listEnter, listExit, listLayout, Pressable } from '../motion'
import { LanguageTabs } from '../components/LanguageTabs'
import { Meaning, useMeaningInputStyle, useMeaningString } from '../components/Meaning'
import { CardListSkeleton } from '../components/Skeletons'
import { useLanguage } from '../data/learningLanguage'
import { usePullToSync } from '../sync/PullToSync'
import { useFirstSync } from '../sync/status'
import { useTabBarSpace } from '../components/BottomBar'
import { useLocalLibrary } from '../store/live'
import { CHROME_FONT_SCALE, numbers, useTheme } from '../theme'
import { Button, Chip, EmptyState, Field, IconButton, OptionRow, Segmented, Sheet, Tile } from '../ui'
import { CardPicture, GermanLine } from './CardPicture'
import { createDeck, INCOMPLETE_TAG, quickAddCard, useCards, useDecks, useReviews } from './data'
import { directionName } from './directions'
import { cardMatches } from './search'
import { useCanEditLibrary } from '../libraryAccess'
import { useReviewStep } from '../practice/due'

type Filter = 'all' | 'incomplete' | 'nopicture'
type Sort = 'newest' | 'oldest' | 'german' | 'english'
const sorts = ({ name, meaning }: LearningLanguage): [Sort, string][] => [
  ['newest', 'Newest'],
  ['oldest', 'Oldest'],
  ['german', `${name} A-Z`],
  ['english', `${meaning.name} A-Z`],
]
const FILTERS: [Filter, string][] = [
  ['all', 'All cards'],
  ['incomplete', 'Incomplete'],
  ['nopicture', 'No picture'],
]

/** The Cards tab: the Learning language tabs, the deck card, search with a filter button (show and sort in a sheet), one grouped card list and the floating Extra practice and Review today’s words buttons (adding cards is in the ⋯ menu). */
export function CardsScreen() {
  const { colors, type, spacing, radius, shadow, fonts, sizes } = useTheme()
  const router = useRouter()
  const library = useLocalLibrary()
  const language = useLanguage()
  const barSpace = useTabBarSpace()
  const fabBottom = useTabBarSpace(spacing.lg)
  const decks = useDecks()
  const cards = useCards()
  // Today's carousel opens a deck here with `?deck=<id>&at=<when>`, so a second tap on it opens it again.
  const { deck: deckParam, at } = useLocalSearchParams<{ deck?: string; at?: string }>()
  const [deckId, setDeckId] = useState(deckParam ?? 'all')
  const opening = deckParam && `${deckParam}:${at ?? ''}`
  const [opened, setOpened] = useState(opening)
  const [newDeck, setNewDeck] = useState(false)
  const canEdit = useCanEditLibrary()
  const refresh = usePullToSync()
  const [deckSheet, setDeckSheet] = useState(false)
  const [filterSheet, setFilterSheet] = useState(false)
  const [menu, setMenu] = useState(false)
  const [practise, setPractise] = useState(false)
  const [add, setAdd] = useState(false)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('newest')
  // Nothing of the language you leave stays: its open deck, search, filter and sort.
  const [pickedIn, setPickedIn] = useState(language)
  if (pickedIn !== language) {
    setPickedIn(language)
    setDeckId('all')
    setSearch('')
    setFilter('all')
    setSort('newest')
  }
  if (opening !== opened) {
    setOpened(opening)
    if (deckParam) setDeckId(deckParam)
  }

  const deck = decks.find((d) => d.id === deckId)
  const due = useReviewStep(deck?.id).total
  const firstSync = useFirstSync()
  const openCard = useCallback((id: string) => router.push(`/card/${id}`), [router])
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const c of cards) m.set(c.deckId, (m.get(c.deckId) ?? 0) + 1)
    return m
  }, [cards])
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = cards.filter((c) => {
      if (deck && c.deckId !== deck.id) return false
      if (filter === 'incomplete' && !c.tags.includes(INCOMPLETE_TAG)) return false
      if (filter === 'nopicture' && (c.imageId || c.emoji)) return false
      return cardMatches(c, q, language.code)
    })
    const by: Record<Sort, (a: Card, b: Card) => number> = {
      newest: (a, b) => b.createdAt - a.createdAt,
      oldest: (a, b) => a.createdAt - b.createdAt,
      german: (a, b) => a.german.localeCompare(b.german, language.code),
      english: (a, b) => a.english.localeCompare(b.english, language.meaning.code),
    }
    return list.sort(by[sort])
  }, [cards, deck, filter, language, search, sort])

  const total = deck ? (counts.get(deck.id) ?? 0) : cards.length
  const targetDeck = deck?.id ?? decks[0]?.id ?? ''
  const sortLabel = sorts(language).find(([s]) => s === sort)?.[1] ?? 'Newest'
  const filterLabel = FILTERS.find(([f]) => f === filter)?.[1] ?? 'All cards'
  const filtered = filter !== 'all' || sort !== 'newest'
  const countLine = `${shown.length === total ? count(total, 'card') : `${shown.length} of ${count(total, 'card')}`}${sort === 'newest' ? '' : ` · ${sortLabel}`}${due ? ` · ${count(due, 'question')} to review today` : ''}`
  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.md }}>
      <LanguageTabs />
      <View style={[styles.row, { gap: spacing.sm }]}>
        <View style={[styles.deckCard, { backgroundColor: colors.card, borderRadius: radius.block + 4, paddingRight: spacing.sm }, shadow.card]}>
          <Pressable
            onPress={() => setDeckSheet(true)}
            scaleTo={0.98}
            accessibilityRole="button"
            accessibilityLabel={`Deck: ${deck?.name ?? 'All decks'}, ${count(total, 'card')}`}
            style={[styles.row, styles.grow, { alignSelf: 'stretch', paddingLeft: spacing.lg, gap: spacing.xs }]}
          >
            <View style={[styles.grow, { gap: 1 }]}>
              <View style={[styles.row, { gap: 4 }]}>
                <Text style={[type.bodyMedium, { color: colors.ink, fontFamily: fonts.semibold, flexShrink: 1 }]} numberOfLines={1}>
                  {deck?.name ?? 'All decks'}
                </Text>
                <ChevronDown size={16} strokeWidth={2} color={colors.muted} />
              </View>
              <Text style={[type.small, numbers, { color: colors.muted }]} numberOfLines={1}>
                {count(total, 'card')}
              </Text>
            </View>
          </Pressable>
        </View>
        <IconButton icon={Ellipsis} label="More" onPress={() => setMenu(true)} />
      </View>
      <View style={[styles.row, { gap: spacing.sm }]}>
        <View style={[styles.search, styles.grow, { backgroundColor: colors.card, borderRadius: radius.pill, paddingLeft: spacing.lg, paddingRight: spacing.md, gap: spacing.sm }, shadow.card]}>
          <Search size={18} strokeWidth={1.8} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search cards"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Search cards"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            selectionColor={colors.ink}
            cursorColor={colors.ink}
            style={[type.body, styles.grow, { color: colors.ink, paddingVertical: 0 }]}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} scaleTo={0.85} accessibilityRole="button" accessibilityLabel="Clear the search" hitSlop={12}>
              <X size={18} strokeWidth={1.8} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <IconButton icon={SlidersHorizontal} label={filtered ? `Filter and sort: ${filterLabel}, ${sortLabel}` : 'Filter and sort'} size={48} badge={filtered ? colors.accent : undefined} onPress={() => setFilterSheet(true)} />
      </View>
      {filter !== 'all' ? (
        <Animated.View entering={listEnter} exiting={listExit} style={styles.chipWrap}>
        <Pressable
          onPress={() => setFilter('all')}
          haptic="select"
          scaleTo={0.95}
          accessibilityRole="button"
          accessibilityLabel={`Remove the filter ${filterLabel}`}
          hitSlop={6}
          style={[styles.row, styles.chip, { backgroundColor: colors.primary, borderRadius: radius.pill, gap: 6 }]}
        >
          <Text style={[type.chip, { color: colors.onPrimary, fontFamily: fonts.semibold }]}>{filterLabel}</Text>
          <X size={14} strokeWidth={2.2} color={colors.onPrimary} />
        </Pressable>
        </Animated.View>
      ) : null}
      {shown.length ? <Text style={[type.small, numbers, { color: colors.muted, paddingHorizontal: 4, paddingTop: spacing.xs }]}>{countLine}</Text> : null}
    </View>
  )

  return (
    <View style={[styles.grow, { backgroundColor: colors.canvas }]}>
      <Animated.FlatList
        data={shown}
        keyExtractor={cardKey}
        ListHeaderComponent={header}
        ListEmptyComponent={
          cards.length === 0 && firstSync ? (
            <CardListSkeleton />
          ) : cards.length === 0 ? (
            <EmptyState
              icon={Copy}
              title={decks.length ? 'No cards yet' : `No ${language.name} decks yet`}
              body={
                !canEdit
                  ? 'An Admin adds the cards. Once they are here, practise them.'
                  : decks.length
                    ? 'Add your first word, or bring a list in from a CSV.'
                    : 'A deck holds cards you practise together, like “Food” or “Verbs”.'
              }
              action={
                !canEdit ? undefined : decks.length ? (
                  <View style={[styles.row, { gap: spacing.sm }]}>
                    <Button label="Add a card" size="sm" icon={<Plus size={15} strokeWidth={2} color={colors.onPrimary} />} onPress={() => setAdd(true)} />
                    <Button label="Import a CSV" variant="soft" size="sm" icon={<Upload size={15} color={colors.ink} />} onPress={() => router.push({ pathname: '/import-csv', params: { deckId: targetDeck, language: language.code } })} />
                  </View>
                ) : (
                  <Button label="New deck" size="sm" icon={<FolderPlus size={15} strokeWidth={1.8} color={colors.onPrimary} />} onPress={() => setNewDeck(true)} />
                )
              }
            />
          ) : total === 0 ? (
            <EmptyState
              icon={Copy}
              title="This deck is empty"
              body={canEdit ? 'Add its first card, or bring a list in from a CSV.' : 'An Admin adds its cards.'}
              action={canEdit ? <Button label="Add a card" size="sm" icon={<Plus size={15} strokeWidth={2} color={colors.onPrimary} />} onPress={() => setAdd(true)} /> : undefined}
            />
          ) : (
            <EmptyState
              icon={SearchX}
              title="No cards match"
              body="Try another word, filter or deck."
              action={
                search || filter !== 'all' ? (
                  <Button
                    label="Clear search and filter"
                    variant="soft"
                    size="sm"
                    onPress={() => {
                      setSearch('')
                      setFilter('all')
                    }}
                  />
                ) : undefined
              }
            />
          )
        }
        contentContainerStyle={{ paddingHorizontal: spacing.pageX, paddingTop: spacing.xs, paddingBottom: barSpace + sizes.fab * (due ? 2 : 1) }}
        refreshControl={refresh}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        // A card added or deleted slides the rows around it; not while typing a search, where every key would reshuffle the list.
        itemLayoutAnimation={search ? undefined : listLayout}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={9}
        removeClippedSubviews={Platform.OS === 'android'}
        renderItem={({ item, index }) => <CardRow card={item} first={index === 0} last={index === shown.length - 1} onOpen={openCard} />}
      />
      <View pointerEvents="box-none" style={[styles.row, styles.fabs, { left: spacing.pageX, right: spacing.pageX, bottom: fabBottom, gap: spacing.sm }]}>
      <Pressable
        onPress={() => setPractise(true)}
        disabled={total === 0}
        haptic="tap"
        scaleTo={0.94}
        accessibilityRole="button"
        accessibilityLabel={`Extra practice: ${deck?.name ?? 'all decks'}`}
        accessibilityState={{ disabled: total === 0 }}
        style={[styles.fab, { height: sizes.fab, backgroundColor: due ? colors.card : colors.accent, opacity: total ? 1 : 0.4, gap: spacing.sm }, shadow.float]}
      >
        {due ? null : <Play size={18} color={colors.onAccent} fill={colors.onAccent} />}
        <Text style={[type.button, { color: due ? colors.ink : colors.onAccent, fontFamily: fonts.semibold }]} maxFontSizeMultiplier={CHROME_FONT_SCALE}>
          Extra practice
        </Text>
      </Pressable>
      {due ? (
        <Pressable
          onPress={() => router.push({ pathname: '/practice', params: { language: language.code, ...(deck ? { decks: deck.id } : {}) } })}
          haptic="tap"
          scaleTo={0.94}
          accessibilityRole="button"
          accessibilityLabel={`Review today’s words: ${deck?.name ?? 'all decks'}, ${count(due, 'question')}`}
          style={[styles.fab, { height: sizes.fab, backgroundColor: colors.accent, gap: spacing.sm }, shadow.float]}
        >
          <Play size={18} color={colors.onAccent} fill={colors.onAccent} />
          <Text style={[type.button, { color: colors.onAccent, fontFamily: fonts.semibold }]} maxFontSizeMultiplier={CHROME_FONT_SCALE}>
            Review today’s words
          </Text>
        </Pressable>
      ) : null}
      </View>

      <Sheet open={deckSheet} onClose={() => setDeckSheet(false)} title="Deck">
        {[{ id: 'all', name: 'All decks', count: cards.length }, ...decks.map((d) => ({ id: d.id, name: d.name, count: counts.get(d.id) ?? 0 }))].map((d) => (
          <OptionRow
            key={d.id}
            label={d.name}
            detail={`${d.count}`}
            selected={d.id === deckId}
            onPress={() => {
              setDeckId(d.id)
              setDeckSheet(false)
            }}
          />
        ))}
      </Sheet>

      <Sheet
        open={filterSheet}
        onClose={() => setFilterSheet(false)}
        title="Filter"
        footer={
          <View style={[styles.row, { gap: spacing.sm }]}>
            {filtered ? (
              <Button
                label="Reset"
                variant="soft"
                onPress={() => {
                  setFilter('all')
                  setSort('newest')
                }}
                style={styles.grow}
              />
            ) : null}
            <Button label="Done" onPress={() => setFilterSheet(false)} style={styles.grow} />
          </View>
        }
      >
        <Text style={[type.small, styles.group, { color: colors.muted, paddingHorizontal: spacing.lg }]}>Show</Text>
        {FILTERS.map(([f, label]) => (
          <OptionRow key={f} label={label} selected={filter === f} onPress={() => setFilter(f)} />
        ))}
        <Text style={[type.small, styles.group, { color: colors.muted, paddingHorizontal: spacing.lg, paddingTop: spacing.lg }]}>Sort</Text>
        {sorts(language).map(([s, label]) => (
          <OptionRow key={s} label={label} selected={sort === s} onPress={() => setSort(s)} />
        ))}
      </Sheet>

      <Sheet open={menu} onClose={() => setMenu(false)} title="Cards">
        {canEdit && (
          <>
            <MenuRow
              icon={<Plus size={20} strokeWidth={1.8} color={colors.ink} />}
              label="Quick add a card"
              onPress={() => {
                setMenu(false)
                setAdd(true)
              }}
            />
            <MenuRow
              icon={<Plus size={20} strokeWidth={1.8} color={colors.ink} />}
              label="New card with every field"
              accessibilityLabel="New card"
              onPress={() => {
                setMenu(false)
                router.push({ pathname: '/card/edit', params: { deckId: targetDeck, language: language.code } })
              }}
            />
            <MenuRow
              icon={<FolderPlus size={20} strokeWidth={1.8} color={colors.ink} />}
              label="New deck"
              onPress={() => {
                setMenu(false)
                setNewDeck(true)
              }}
            />
          </>
        )}
        <MenuRow
          icon={<CalendarDays size={20} strokeWidth={1.8} color={colors.ink} />}
          label="Practice days"
          onPress={() => {
            setMenu(false)
            router.push('/practice-days')
          }}
        />
        <MenuRow
          icon={<History size={20} strokeWidth={1.8} color={colors.ink} />}
          label="Practice history"
          onPress={() => {
            setMenu(false)
            router.push('/practice-history')
          }}
        />
        {canEdit && (
          <MenuRow
            icon={<Upload size={20} strokeWidth={1.8} color={colors.ink} />}
            label="Import cards from a CSV"
            accessibilityLabel="Import cards from a CSV"
            onPress={() => {
              setMenu(false)
              router.push({ pathname: '/import-csv', params: { deckId: targetDeck, language: language.code } })
            }}
          />
        )}
      </Sheet>

      <QuickAddSheet key={language.code} open={canEdit && add} onClose={() => setAdd(false)} deckId={deck?.id ?? decks[0]?.id} onAdd={(input) => quickAddCard(library, input)} deckName={(deck ?? decks[0])?.name}
        onFull={
          targetDeck
            ? () => {
                setAdd(false)
                router.push({ pathname: '/card/edit', params: { deckId: targetDeck, language: language.code } })
              }
            : undefined
        }
      />
      <NewDeckSheet
        open={canEdit && newDeck}
        onClose={() => setNewDeck(false)}
        onCreate={(name) => {
          const made = createDeck(library, { name, language: language.code })
          setDeckId(made.id)
          setNewDeck(false)
        }}
      />
      <PractiseSheet open={practise} onClose={() => setPractise(false)} deckId={deck?.id} />
    </View>
  )
}

const cardKey = (c: Card) => c.id

/** One row of the card list, which reads as one white grouped list: the picture, the word with a coloured article, its meaning. */
const CardRow = memo(function CardRow({ card, first, last, onOpen }: { card: Card; first: boolean; last: boolean; onOpen: (id: string) => void }) {
  const { colors, type, spacing, radius, topics, fonts } = useTheme()
  const { code } = useLanguage()
  const meaningString = useMeaningString()
  const incomplete = card.tags.includes(INCOMPLETE_TAG)
  const r = radius.block + 4
  return (
    <Pressable
      onPress={() => onOpen(card.id)}
      scaleTo={1}
      android_ripple={{ color: colors.line }}
      accessibilityRole="button"
      accessibilityLabel={`${cardText(card, code)}, ${meaningString(card.english)}`}
      style={[
        styles.row,
        styles.clip,
        { backgroundColor: colors.card, paddingVertical: 10, paddingLeft: spacing.md, paddingRight: spacing.md, gap: spacing.md },
        first && { borderTopLeftRadius: r, borderTopRightRadius: r, paddingTop: 12 },
        last && { borderBottomLeftRadius: r, borderBottomRightRadius: r, paddingBottom: 12 },
      ]}
    >
      {first ? null : <View style={[styles.rowLine, { backgroundColor: colors.line, left: spacing.md + 52 + spacing.md }]} />}
      <CardPicture card={card} height={52} emojiSize={26} style={{ width: 52, borderRadius: 14 }} />
      <View style={[styles.grow, { gap: 2 }]}>
        <GermanLine card={card} numberOfLines={2} style={[type.bodyMedium, { color: colors.ink }]} />
        {hasArabic(card.english) ? (
          // An Arabic meaning sits at the right end of the row (docs/languages.md, "Arabic meanings").
          <View style={[styles.row, { gap: spacing.sm }]}>
            {incomplete ? <Text style={[type.small, { color: topics.sand.ink, fontFamily: fonts.semibold }]}>Incomplete</Text> : null}
            <Meaning text={card.english} numberOfLines={1} style={[type.small, styles.grow, { color: colors.muted }]} />
          </View>
        ) : (
          <Text style={[type.small, { color: colors.muted }]} numberOfLines={1}>
            {card.english}
            {incomplete ? <Text style={{ color: topics.sand.ink, fontFamily: fonts.semibold }}>{'  ·  Incomplete'}</Text> : null}
          </Text>
        )}
      </View>
      <ChevronRight size={18} strokeWidth={1.8} color={colors.muted} />
    </Pressable>
  )
})

function MenuRow({ icon, label, onPress, accessibilityLabel }: { icon: React.ReactNode; label: string; onPress: () => void; accessibilityLabel?: string }) {
  const { colors, type, spacing, radius } = useTheme()
  return (
    <Pressable onPress={onPress} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} style={[styles.row, { minHeight: 60, paddingHorizontal: spacing.md, gap: spacing.md, borderRadius: radius.row }]}>
      <Tile bg={colors.raised}>{icon}</Tile>
      <Text style={[type.bodyMedium, styles.grow, { color: colors.ink }]}>{label}</Text>
      <ChevronRight size={18} strokeWidth={1.8} color={colors.muted} />
    </Pressable>
  )
}

function QuickAddSheet({ open, onClose, deckId, deckName, onAdd, onFull }: { open: boolean; onClose: () => void; deckId?: string; deckName?: string; onAdd: (input: { english: string; german: string; deckId: string }) => void; onFull?: () => void }) {
  const { spacing, colors, type } = useTheme()
  const { name, meaning, code } = useLanguage()
  const meaningInput = useMeaningInputStyle()
  const [english, setEnglish] = useState('')
  const [german, setGerman] = useState('')
  // The last card added, so you see it went in while the fields clear for the next.
  const [added, setAdded] = useState<string>()
  const [error, setError] = useState<string>()
  if (!open && added) setAdded(undefined)
  const englishRef = useRef<ComponentRef<typeof TextInput>>(null)
  const germanRef = useRef<ComponentRef<typeof TextInput>>(null)
  const submit = () => {
    if (!deckId || !english.trim() || !german.trim()) return
    try {
      onAdd({ english, german, deckId })
    } catch (e) {
      // A card that does not fit its language, such as an English one without its Arabic meaning.
      setError(e instanceof Error ? e.message : 'Could not add the card.')
      return
    }
    setError(undefined)
    haptics.success()
    setAdded(german.trim())
    setEnglish('')
    setGerman('')
    // Straight on to the next word.
    englishRef.current?.focus()
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Quick add"
      footer={
        <View style={[styles.row, { gap: spacing.sm }]}>
          <Button label="Add" onPress={submit} haptic="tap" disabled={!english.trim() || !german.trim()} style={styles.grow} />
          <Button label="Done" variant="soft" onPress={onClose} style={styles.grow} />
        </View>
      }
    >
      <View style={{ gap: spacing.md, paddingHorizontal: spacing.md, paddingBottom: spacing.xs }}>
        <Text style={[type.small, { color: colors.muted }]}>{`Goes into ${deckName ?? 'your deck'}, marked incomplete. Add the rest later.`}</Text>
        {added ? (
          <Animated.View key={added} entering={listEnter} style={[styles.row, { gap: spacing.xs }]}>
            <Check size={15} strokeWidth={2.2} color={colors.accentInk} />
            <Text style={[type.small, { color: colors.ink2, flexShrink: 1 }]} numberOfLines={1} accessibilityLiveRegion="polite">{`Added «${added}»`}</Text>
          </Animated.View>
        ) : null}
        {error ? (
          <Text style={[type.small, { color: colors.dangerInk }]} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Field ref={englishRef} label={meaning.name} value={english} onChangeText={setEnglish} style={meaningInput} autoCapitalize="none" autoFocus returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => germanRef.current?.focus()} />
        <Field ref={germanRef} label={code === 'de' ? 'German (with article if a noun)' : code === 'fr' ? 'French (with article if a noun)' : name} value={german} onChangeText={setGerman} autoCapitalize="none" returnKeyType="done" submitBehavior="submit" onSubmitEditing={submit} />
        {onFull ? (
          <Pressable onPress={onFull} scaleTo={0.97} accessibilityRole="button" accessibilityLabel="Open the full editor" hitSlop={8} style={{ alignSelf: 'flex-start' }}>
            <Text style={[type.small, { color: colors.ink2, textDecorationLine: 'underline' }]}>Need a picture or forms? Open the full editor</Text>
          </Pressable>
        ) : null}
      </View>
    </Sheet>
  )
}

/** Name a new deck; it opens in the list right away. */
function NewDeckSheet({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (name: string) => void }) {
  const { spacing, colors, type } = useTheme()
  const { meaning } = useLanguage()
  const [name, setName] = useState('')
  if (!open && name) setName('')
  const create = () => {
    if (!name.trim()) return
    haptics.success()
    onCreate(name.trim())
  }
  return (
    <Sheet open={open} onClose={onClose} title="New deck" footer={<Button label="Create deck" size="lg" disabled={!name.trim()} onPress={create} />}>
      <View style={{ gap: spacing.md, paddingHorizontal: spacing.md, paddingBottom: spacing.xs }}>
        <Text style={[type.small, { color: colors.muted }]}>{`Practised from pictures and from ${meaning.name}. Change the directions on the web.`}</Text>
        <Field label="Name" value={name} onChangeText={setName} autoFocus returnKeyType="done" onSubmitEditing={create} maxLength={60} />
      </View>
    </Sheet>
  )
}

type Length = '20' | '50' | 'all'

/** Extra practice: cards of a deck (or of all), due or not, in the directions and the length you pick. */
function PractiseSheet({ open, onClose, deckId }: { open: boolean; onClose: () => void; deckId?: string }) {
  const { spacing, colors, type } = useTheme()
  const router = useRouter()
  const language = useLanguage()
  const decks = useDecks()
  const cards = useCards()
  const reviews = useReviews()
  // Questions per direction, as the round counts them. A direction no card practises is left out.
  const counts = useMemo(() => {
    const here = new Set(cards.map((c) => c.id))
    const map = new Map<Direction, number>()
    for (const r of reviews) if ((!deckId || r.deckId === deckId) && here.has(r.cardId)) map.set(r.direction, (map.get(r.direction) ?? 0) + 1)
    return map
  }, [cards, reviews, deckId])
  const available = ALL_DIRECTIONS.filter((d) => counts.has(d))
  const [off, setOff] = useState<Direction[]>([])
  const picked = available.filter((d) => !off.includes(d))
  const total = picked.reduce((n, d) => n + (counts.get(d) ?? 0), 0)
  const sizes = roundSizes(total)
  // The length chosen, kept while the directions change what there is to ask. Every opening starts at 20.
  const [chosen, setChosen] = useState<Length>('20')
  if (!open && chosen !== '20') setChosen('20')
  const size = chosen === 'all' ? total : Math.min(Number(chosen), total)
  const start = () => {
    onClose()
    const params: Record<string, string> = { cards: 'all', language: language.code }
    if (deckId) params.decks = deckId
    if (picked.length < available.length) params.dirs = picked.join(',')
    if (size < total) params.size = String(size)
    router.push({ pathname: '/practice', params })
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Extra practice: ${deckId ? (decks.find((d) => d.id === deckId)?.name ?? 'deck') : 'all decks'}`}
      footer={<Button label={total ? `Start ${count(size, 'question')}` : 'Start'} size="lg" icon={<Play size={15} color={colors.onPrimary} fill={colors.onPrimary} />} disabled={!total} onPress={start} haptic="tap" />}
    >
      <View style={{ gap: spacing.md, paddingHorizontal: spacing.md }}>
        <Text style={[type.small, { color: colors.muted }]}>More questions, also about words that are not due today.</Text>
        <View style={[styles.row, { flexWrap: 'wrap', gap: spacing.sm }]}>
          {available.map((d) => (
            <Chip key={d} label={directionName(d, language)} selected={!off.includes(d)} onPress={() => setOff(off.includes(d) ? off.filter((x) => x !== d) : [...off, d])} />
          ))}
        </View>
        {sizes.length > 1 ? (
          <View style={{ gap: spacing.sm }}>
            <Text style={[type.small, { color: colors.muted }]}>How many questions?</Text>
            <Segmented<Length> value={size === total ? 'all' : chosen} onChange={setChosen} options={sizes.map((n) => (n === total ? ['all', `All ${total}`] : [n === 20 ? '20' : '50', String(n)]) as [Length, string])} />
          </View>
        ) : null}
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  deckCard: { flex: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center' },
  search: { height: 48, flexDirection: 'row', alignItems: 'center' },
  clip: { overflow: 'hidden' },
  chipWrap: { alignSelf: 'flex-start' },
  chip: { height: 32, paddingLeft: 14, paddingRight: 10 },
  group: { paddingBottom: 4 },
  rowLine: { position: 'absolute', top: 0, right: 0, height: StyleSheet.hairlineWidth },
  // Side by side where both fit; on a narrow phone Review goes below, nearest the thumb.
  fabs: { position: 'absolute', flexWrap: 'wrap', justifyContent: 'flex-end' },
  fab: { paddingHorizontal: 20, borderRadius: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
})
