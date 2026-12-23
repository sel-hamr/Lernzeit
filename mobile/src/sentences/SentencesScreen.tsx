/*
 * The Sentences page, as the web's (src/features/sentences/SentencesPage.tsx, docs/sentences.md):
 * the User's own Sentences one at a time, in core's study order. Tap a word for its note inside the
 * card; a word with a card has a dotted underline, and its card (or Add to a deck) opens in a sheet.
 * Search narrows which ones Previous and Next go through. Claude adds them: the header's Add with
 * Claude opens it, or shows how to connect it first.
 */
import { languageOf, type LanguageCode } from '@lernzeit/core/languages'
import { annotate } from '@lernzeit/core/reader'
import { matchesSentenceSearch, seenLabel, sentenceOrder, sentencePieces, withArrivals } from '@lernzeit/core/sentences'
import { hasArabic } from '@lernzeit/core/meaning'
import { MINUTE } from '@lernzeit/core/time'
import type { Sentence, SentenceStudy } from '@lernzeit/core/types'
import { ArrowLeft, ArrowRight, Ellipsis, ExternalLink, Search, SearchX, TextQuote, Trash2, Volume2, WandSparkles, X } from 'lucide-react-native'
import { useEffect, useMemo, useState } from 'react'
import { Linking, StyleSheet, Text, TextInput, View } from 'react-native'
import { claudeUrl, ConnectClaude, useClaudeConnection, type ClaudeConnection } from '../claude/connection'
import { LanguageTabs } from '../components/LanguageTabs'
import { Inline } from '../components/RuleText'
import { Screen } from '../components/Screen'
import { KeepLanguage, useLanguage } from '../data/learningLanguage'
import { useSettings } from '../data/settings'
import { useHiddenFeatures } from '../features'
import { useGrammarTopics } from '../grammar/data'
import { FadeInUp, haptics, Pressable } from '../motion'
import { confirmDelete } from '../notice'
import { stopSpeaking, useSay } from '../speech'
import { useLocalLibrary } from '../store/live'
import { defaultStoryTopicId, useVocabulary } from '../stories/data'
import { flowUnits } from '../stories/flow'
import type { Vocabulary } from '../stories/model'
import { WordSheet, type TappedWord } from '../stories/WordSheet'
import { useActiveStudyTime } from '../study/studyTime'
import { useNow } from '../timer/hooks'
import { numbers, useTheme } from '../theme'
import { Button, EmptyState, IconButton, OptionRow, Sheet, Tile } from '../ui'
import { deleteSentence, markSentenceSeen, useSentences, useSentenceStudies } from './data'
import { SentenceNote, TopicLink, type TopicTitles } from './SentenceNote'

/** What Claude opens with. The User finishes it with their sentence, and where they met it if they like. */
const SAVE_SENTENCE_PROMPT = 'Save this German sentence to Lernzeit: '

const openClaude = () => void Linking.openURL(claudeUrl(SAVE_SENTENCE_PROMPT)).catch(() => {})

/**
 * Only the tabs here switch the screen. A switch on another device leaves the open Sentence, and a
 * word being added from it, where they are, and shows once the User comes back.
 */
export function SentencesScreen() {
  const current = useLanguage()
  const [code, setCode] = useState(current.code)
  return (
    <KeepLanguage key={code} language={code}>
      <Sentences onSwitch={setCode} />
    </KeepLanguage>
  )
}

function Sentences({ onSwitch }: { onSwitch: (code: LanguageCode) => void }) {
  const language = useLanguage()
  const { colors, type, spacing } = useTheme()
  const library = useLocalLibrary()
  const settings = useSettings()
  const sentences = useSentences()
  const studies = useSentenceStudies()
  const claude = useClaudeConnection(true)
  const [connecting, setConnecting] = useState(false)
  const touch = useActiveStudyTime({ kind: 'sentences', id: 'all', topicId: defaultStoryTopicId(library), enabled: settings.countSentenceTime && sentences.length > 0, source: 'sentences', note: 'Sentences' })

  // Always there, so the second Sentence is as easy to add as the first: Claude, or how to connect it.
  const add = () => (claude.state === 'missing' ? setConnecting(true) : openClaude())

  return (
    <Screen title="Sentences" right={<IconButton icon={WandSparkles} label="Add with Claude" onPress={add} />} onTouchStart={touch}>
      <LanguageTabs onSwitch={onSwitch} />
      {sentences.length ? (
        <Study sentences={sentences} studies={studies} />
      ) : (
        <FadeInUp>
          <EmptyState
            icon={TextQuote}
            title={`No ${language.name} sentences yet`}
            body={language.code === 'de' ? 'Give Claude a German sentence and it saves it here, corrected, with a note on every word.' : 'Claude saves only German sentences so far.'}
            action={<ClaudeCheck connection={claude} onConnect={() => setConnecting(true)} />}
          />
        </FadeInUp>
      )}
      <Sheet open={connecting} onClose={() => setConnecting(false)} title="Add with Claude">
        <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.lg }}>
          {claude.state === 'connected' ? (
            <>
              <Text style={[type.body, { color: colors.ink }]}>Claude is connected. It opens with “{SAVE_SENTENCE_PROMPT.trim()}”: finish it with your sentence.</Text>
              <Button
                label="Open Claude"
                icon={<ExternalLink size={15} strokeWidth={1.8} color={colors.onPrimary} />}
                onPress={() => {
                  setConnecting(false)
                  openClaude()
                }}
              />
            </>
          ) : (
            <ConnectClaude url={claude.state === 'missing' ? claude.url : undefined} why="Claude saves your sentences here through the cloud" onRecheck={claude.recheck} testID="sentences-connect" />
          )}
        </View>
      </Sheet>
    </Screen>
  )
}

/** Whether Claude can save a Sentence here, with the way to it: Connect Claude, or Open Claude. The same check as Stories' Write with AI. */
function ClaudeCheck({ connection, onConnect }: { connection: ClaudeConnection; onConnect: () => void }) {
  const { colors, type, spacing, fonts } = useTheme()
  const line = (text: string) => <Text style={[type.small, { color: colors.muted, textAlign: 'center' }]}>{text}</Text>
  const open = <Button label="Open Claude" icon={<ExternalLink size={15} strokeWidth={1.8} color={colors.onPrimary} />} onPress={openClaude} haptic="tap" />
  const connect = (variant: 'primary' | 'ghost') => <Button label="Connect Claude" variant={variant} size={variant === 'ghost' ? 'sm' : 'md'} onPress={onConnect} />
  return (
    <View style={{ alignItems: 'center', gap: spacing.md }}>
      {connection.state === 'missing' ? (
        <>
          {line('Claude is not connected yet, so it cannot save your sentences here. Connect it first; it takes a minute.')}
          {connect('primary')}
        </>
      ) : null}
      {connection.state === 'connected' ? (
        <>
          {open}
          {line(`Claude opens with “${SAVE_SENTENCE_PROMPT.trim()}”. Finish it with your sentence.`)}
        </>
      ) : null}
      {connection.state === 'unknown' ? (
        <>
          {open}
          {line('Claude saves it through the Lernzeit connector, and it shows up here after the next sync.')}
          {connect('ghost')}
        </>
      ) : null}
      <Text style={[type.small, { color: colors.muted, textAlign: 'center' }]}>
        {'In Claude you can also pick the '}
        <Text style={{ color: colors.ink, fontFamily: fonts.semibold }}>save_sentence</Text>
        {' prompt from the connector’s menu.'}
      </Text>
    </View>
  )
}

/** One Sentence at a time, in study order, with a search that narrows which ones Previous and Next go through. */
function Study({ sentences, studies }: { sentences: Sentence[]; studies: SentenceStudy[] }) {
  const { colors, type, spacing, radius, shadow } = useTheme()
  const { name } = useLanguage()
  const library = useLocalLibrary()
  const now = useNow(true, MINUTE)
  // The order is fixed on arrival, so seeing a Sentence does not move it; Sentences Claude saves meanwhile join it.
  const [order, setOrder] = useState(() => sentenceOrder(sentences, studies).map((s) => s.id))
  const [currentId, setCurrentId] = useState<string | undefined>(order[0])
  const [search, setSearch] = useState('')
  const nextOrder = withArrivals(order, sentences, currentId)
  if (nextOrder !== order) setOrder(nextOrder)

  const byId = useMemo(() => new Map(sentences.map((s) => [s.id, s])), [sentences])
  const studyById = useMemo(() => new Map(studies.map((s) => [s.id, s])), [studies])
  const list = useMemo(() => nextOrder.flatMap((id) => byId.get(id) ?? []).filter((s) => matchesSentenceSearch(s, search)), [nextOrder, byId, search])
  // A search that leaves out the current Sentence shows its first match; clearing it goes back.
  const found = list.findIndex((s) => s.id === currentId)
  const position = found === -1 ? 0 : found
  const sentence = list[position] as Sentence | undefined

  // The study record as it was before this showing, so a Sentence seen for the first time says "New".
  const [studyBefore, setStudyBefore] = useState<{ id: string; study?: SentenceStudy }>()
  if (sentence && studyBefore?.id !== sentence.id) setStudyBefore({ id: sentence.id, study: studyById.get(sentence.id) })
  const shownId = sentence?.id
  useEffect(() => {
    if (shownId) markSentenceSeen(library, shownId)
  }, [library, shownId])

  // Speech started here stops when you leave the page.
  useEffect(() => stopSpeaking, [])

  const step = (by: number) => {
    if (list.length < 2) return
    setCurrentId(list[(position + by + list.length) % list.length]!.id)
  }

  const remove = (target: Sentence) =>
    confirmDelete('Delete this sentence?', 'How often you saw it is deleted too. Claude can save it again.', () => {
      // The next one, as Next would show it: after the last comes the first.
      const at = list.findIndex((s) => s.id === target.id)
      const next = list[(at + 1) % list.length]!
      setCurrentId(next.id === target.id ? undefined : next.id)
      deleteSentence(library, target.id)
      haptics.success()
    })

  const positionLabel = search.trim() ? `${position + 1} of ${list.length} matching` : `${position + 1} of ${list.length}`

  return (
    <>
      <View style={[styles.row, { gap: spacing.md }]}>
        <View style={[styles.search, styles.grow, { backgroundColor: colors.card, borderRadius: radius.pill, paddingLeft: spacing.lg, paddingRight: spacing.md, gap: spacing.sm }, shadow.card]}>
          <Search size={18} strokeWidth={1.8} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search sentences"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Search sentences"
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
        {list.length ? (
          <Text style={[type.small, numbers, { color: colors.muted }]} accessibilityLiveRegion="polite">
            {positionLabel}
          </Text>
        ) : null}
      </View>

      {sentence ? (
        <SentenceCard
          key={sentence.id}
          sentence={sentence}
          seen={seenLabel(studyBefore?.id === sentence.id ? studyBefore.study : studyById.get(sentence.id), now)}
          canStep={list.length > 1}
          onPrevious={() => step(-1)}
          onNext={() => step(1)}
          onDelete={() => remove(sentence)}
        />
      ) : (
        <EmptyState icon={SearchX} title="No sentences match" body={`Search looks in the ${name} and the translation.`} />
      )}
    </>
  )
}

/** A word of the Sentence as shown: its piece of the German, its note and the cards it is a form of. */
interface ShownWord {
  text: string
  start: number
  /** A word, rather than the spaces and punctuation between words. */
  word: boolean
  note?: number
  cardIds: string[]
}

/** Each word of the German with its note, and the cards found the way the story reader finds them. */
function shownWords(sentence: Sentence, vocabulary: Vocabulary): ShownWord[] {
  const reader = annotate(sentence.german, vocabulary.lexicon).filter((p) => p.words)
  return sentencePieces(sentence.german, sentence.words, languageOf(sentence)).map((piece) => {
    if (!piece.word) return { ...piece, cardIds: [] }
    // "zu Hause" is one piece for the reader: both its words take its cards.
    const cards = reader.find((p) => p.start <= piece.start && piece.start < p.start + p.text.length)
    return { ...piece, cardIds: cards?.cardIds ?? [] }
  })
}

function SentenceCard({
  sentence,
  seen,
  canStep,
  onPrevious,
  onNext,
  onDelete,
}: {
  sentence: Sentence
  seen: string
  canStep: boolean
  onPrevious: () => void
  onNext: () => void
  onDelete: () => void
}) {
  const theme = useTheme()
  const { colors, type, spacing, radius, shadow } = theme
  const { name } = useLanguage()
  const vocabulary = useVocabulary()
  const grammarTopics = useGrammarTopics()
  const hidden = useHiddenFeatures()
  const say = useSay('sentence')
  const [selected, setSelected] = useState<number>()
  // The note can be closed while its word stays selected.
  const [noteClosed, setNoteClosed] = useState(false)
  // The card opens from the note, in a sheet, because there is no room for both.
  const [cardOpen, setCardOpen] = useState(false)
  const [menu, setMenu] = useState(false)

  const words = useMemo(() => shownWords(sentence, vocabulary), [sentence, vocabulary])
  const word = words.find((w) => w.start === selected)
  const note = word?.note !== undefined ? sentence.words[word.note] : undefined
  // Links to grammar topics show only while the topic is there and Grammar is on.
  const topics: TopicTitles = useMemo(() => new Map(hidden.includes('grammar') ? [] : grammarTopics.map((t) => [t.id, t.title])), [hidden, grammarTopics])
  // A separable verb's parts light up together: "steigt … ein".
  const isOn = (w: ShownWord) => w.start === selected || (note !== undefined && w.note === word?.note)
  const units = useMemo(() => flowUnits(words.map((w) => ({ text: w.text, start: w.start, words: w.word ? 1 : 0, cardIds: w.cardIds }))), [words])
  const byStart = useMemo(() => new Map(words.map((w) => [w.start, w])), [words])

  const select = (start: number) => {
    haptics.select()
    setSelected(start)
    setNoteClosed(false)
    setCardOpen(false)
  }
  const close = () => {
    setSelected(undefined)
    setCardOpen(false)
  }

  // A word with no note opens its card straight away, as there is nothing to show in the card.
  const tapped: TappedWord | null = word && (!note || cardOpen) ? { word: word.text, sentence: sentence.german, cardIds: word.cardIds, note, from: 'sentence' } : null

  return (
    <FadeInUp>
      <View style={[{ backgroundColor: colors.card, borderRadius: radius.card, padding: spacing.xl, gap: spacing.lg }, shadow.card]}>
        <View style={[styles.row, { gap: spacing.md, justifyContent: 'space-between' }]}>
          <Text style={[type.small, styles.grow, { color: colors.muted }]}>{sentence.source ?? ''}</Text>
          <IconButton icon={Ellipsis} label="More" variant="raised" size={36} onPress={() => setMenu(true)} />
        </View>

        <View style={{ gap: spacing.sm }}>
          <View style={[styles.row, { gap: spacing.md, alignItems: 'flex-start' }]}>
            <View style={[styles.flow, styles.grow]}>
              {units.map((unit) => (
                <View key={unit.key} style={styles.unit}>
                  {unit.pieces.map((piece) => {
                    const w = byStart.get(piece.start)
                    if (!w || !piece.words)
                      return (
                        <Text key={piece.start} style={[styles.word, { fontFamily: theme.fonts.medium, color: colors.ink }]}>
                          {piece.text}
                        </Text>
                      )
                    const on = isOn(w)
                    return (
                      <View key={piece.start} style={[styles.box, on && { backgroundColor: colors.accent, marginHorizontal: -3, paddingHorizontal: 3 }]}>
                        <Text
                          onPress={() => select(w.start)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                          accessibilityHint={w.cardIds.length ? 'In your decks. Tap for its note.' : 'Tap for its note.'}
                          style={[styles.word, { fontFamily: theme.fonts.medium, color: on ? colors.onAccent : colors.ink }]}
                        >
                          {w.text}
                        </Text>
                        {w.cardIds.length && !on ? <View pointerEvents="none" style={[styles.mark, { borderColor: colors.muted }]} /> : null}
                      </View>
                    )
                  })}
                  {unit.space ? <Text style={styles.word}> </Text> : null}
                </View>
              ))}
            </View>
            <IconButton icon={Volume2} label={`Play the ${name} sentence`} variant="raised" onPress={() => say(sentence.german)} />
          </View>
          <Inline text={sentence.translation} style={[type.body, { color: colors.ink2 }]} />
        </View>

        {sentence.grammar.length ? (
          <View style={{ gap: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.lg }}>
            {sentence.grammar.map((point, i) => (
              <View key={i} style={[styles.row, hasArabic(point.rule + point.why) && styles.reverse, { gap: spacing.md, alignItems: 'flex-start' }]}>
                <View style={[styles.dot, { backgroundColor: colors.accentInk }]} />
                <View style={[styles.grow, { gap: 2 }]}>
                  <Inline text={point.rule} style={[type.bodyMedium, { color: colors.ink }]} />
                  <Inline text={point.why} style={[type.small, { color: colors.ink2 }]} />
                  <TopicLink id={point.grammarTopicId} topics={topics} />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {note && word && !noteClosed && !cardOpen ? (
          <SentenceNote word={word.text} note={note} topics={topics} onSpeak={say} onClose={() => setNoteClosed(true)}>
            <Button label={word.cardIds.length ? 'Show card' : 'Add to a deck'} variant="soft" size="sm" onPress={() => setCardOpen(true)} />
          </SentenceNote>
        ) : null}

        <View style={{ gap: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.lg }}>
          <Text style={[type.small, numbers, { color: colors.muted }]}>{seen}</Text>
          <View style={[styles.row, { gap: spacing.md, justifyContent: 'space-between' }]}>
            <Button label="Previous" variant="soft" disabled={!canStep} icon={<ArrowLeft size={16} strokeWidth={1.8} color={colors.ink} />} onPress={onPrevious} />
            <Button label="Next" disabled={!canStep} icon={<ArrowRight size={16} strokeWidth={1.8} color={colors.onPrimary} />} onPress={onNext} haptic="tap" />
          </View>
        </View>
      </View>

      <WordSheet tapped={tapped} vocabulary={vocabulary} onClose={close} onSay={say} />

      <Sheet open={menu} onClose={() => setMenu(false)} title="Sentence">
        <OptionRow
          label="Delete"
          icon={
            <Tile bg={colors.dangerSoft}>
              <Trash2 size={18} strokeWidth={1.8} color={colors.dangerInk} />
            </Tile>
          }
          onPress={() => {
            setMenu(false)
            onDelete()
          }}
        />
      </Sheet>
    </FadeInUp>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  reverse: { flexDirection: 'row-reverse' },
  search: { height: 48, flexDirection: 'row', alignItems: 'center' },
  flow: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 4 },
  unit: { flexDirection: 'row', alignItems: 'flex-end' },
  box: { borderRadius: 6 },
  word: { fontSize: 22, lineHeight: 32 },
  mark: { position: 'absolute', left: 0, right: 0, bottom: 1, height: 2, borderWidth: 1, borderStyle: 'dotted', borderRadius: 1, opacity: 0.8 },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 8 },
})
