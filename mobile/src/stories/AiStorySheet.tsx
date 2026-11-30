/*
 * Write a story with AI, as the web's dialog (AiStoryDialog): the app picks a small pool of practice
 * words from the decks you choose and puts them in a prompt, which the phone shares to the Claude
 * app (or opens on claude.ai). Claude saves the story with create_story and it syncs here.
 *
 * The sheet first checks that Claude is connected to the library, since a story can only arrive
 * through the connector, and shows how to connect it if not. Once the prompt is shared it checks
 * the cloud every few seconds, so the story shows up soon after Claude saves it.
 */
import { AI_TAG } from '@lernzeit/core/actions'
import { STORY_LEVELS } from '@lernzeit/core/stories'
import {
  buildStoryPrompt,
  chooseDeckWords,
  chooseStoryWords,
  isPromptWord,
  pickPromptWords,
  practiceCount,
  storyChoices,
  storyWordCount,
  type PromptWords,
  type StoryChoices,
  type StoryLength,
} from '@lernzeit/core/storyPrompt'
import { FEATURED_THEMES, pickTheme, STORY_THEMES, THEME_GROUPS, type ThemeGroup } from '@lernzeit/core/storyThemes'
import { Check, ExternalLink, Share2, Shuffle, Sparkles } from 'lucide-react-native'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import type { Api } from '../api'
import { useCards, useDecks } from '../cards/data'
import { useSettings } from '../data/settings'
import { haptics } from '../motion'
import { createServices } from '../services'
import { useLocalLibrary } from '../store/live'
import { useSyncEngine } from '../sync/engineContext'
import { useTheme } from '../theme'
import { Button, Chip, Field, Sheet } from '../ui'
import { useStories, useVocabulary } from './data'

/** The level and length chosen last time; kept on this phone only. */
const CHOICES_KEY = 'aiStoryChoices'
/** The decks chosen last time, as ids; none means all decks. */
const DECKS_KEY = 'aiStoryDecks'

/** While waiting for Claude's story, the cloud is checked this often… */
export const WAIT_SYNC_EVERY = 8_000
/** …for this long after the prompt was shared. */
export const WAIT_SYNC_FOR = 10 * 60_000

const LENGTHS: { value: StoryLength; label: string }[] = [
  { value: 'short', label: 'Short' },
  { value: 'medium', label: 'Medium' },
  { value: 'long', label: 'Long' },
]

const NO_WORDS: PromptWords = { learning: [], known: [], upcoming: [], all: [] }

/** The first theme tab: the featured ideas, a mix of genres and everyday scenes. */
const POPULAR = 'Popular'
type ThemeTab = typeof POPULAR | ThemeGroup
const THEME_TABS: readonly ThemeTab[] = [POPULAR, ...THEME_GROUPS]

const newSeed = () => Math.floor(Math.random() * 2 ** 32)

/** A new chat on claude.ai with the prompt already typed in. */
export const claudeUrl = (prompt: string) => `https://claude.ai/new?q=${encodeURIComponent(prompt)}`

/** The calls the sheet makes to the cloud: whether Claude is connected, and the address to connect it. */
export type Connector = Pick<Api, 'mcpInfo' | 'connectedApps'>

/** Whether Claude can save a story to this library. */
type Connection = { state: 'checking' } | { state: 'connected'; apps: string[] } | { state: 'missing'; url?: string } | { state: 'unknown' }

function appConnector(): Connector | undefined {
  try {
    return createServices().api
  } catch {
    return undefined
  }
}

export function AiStorySheet({ open, onClose, onRead, connector }: { open: boolean; onClose: () => void; onRead: (storyId: string) => void; connector?: Connector }) {
  // Every opening starts afresh: a new session remounts the form, so the last story's state is gone.
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setSession((s) => s + 1)
  }
  return <AiStorySession key={session} open={open} onClose={onClose} onRead={onRead} connector={connector} />
}

function AiStorySession({ open, onClose, onRead, connector }: { open: boolean; onClose: () => void; onRead: (storyId: string) => void; connector?: Connector }) {
  const { colors, type, spacing, radius } = useTheme()
  const library = useLocalLibrary()
  const engine = useSyncEngine()
  const settings = useSettings()
  const decks = useDecks()
  const cards = useCards()
  const vocabulary = useVocabulary()
  const stories = useStories()
  const [openedAt] = useState(() => Date.now())
  const [deckIds, setDeckIds] = useState<string[]>(() => savedDecks(library.getMeta(DECKS_KEY)))
  const [showDecks, setShowDecks] = useState(false)
  // Last time's level and length; the first time, the highest level you installed.
  const [choices, setChoices] = useState(() => storyChoices(library.getMeta(CHOICES_KEY), settings.levels))
  const { level, length } = choices
  const [theme, setTheme] = useState('')
  const [themeTab, setThemeTab] = useState<ThemeTab>(POPULAR)
  const [seed, setSeed] = useState(newSeed)
  const [sharedAt, setSharedAt] = useState<number>()
  const [showPrompt, setShowPrompt] = useState(false)
  const connection = useConnection(open, connector)

  // Decks deleted since they were chosen drop out; none left means all decks.
  const chosen = useMemo(() => deckIds.filter((id) => decks.some((d) => d.id === id)), [deckIds, decks])
  const perDeck = useMemo(() => {
    const m = new Map<string, number>()
    if (open) for (const c of cards) if (isPromptWord(c)) m.set(c.deckId, (m.get(c.deckId) ?? 0) + 1)
    return m
  }, [cards, open])
  const all = useMemo(() => {
    if (!open) return NO_WORDS
    const ids = new Set(chosen)
    return pickPromptWords(
      cards.filter((c) => !ids.size || ids.has(c.deckId)),
      (id) => vocabulary.knowledge.get(id),
    )
  }, [cards, chosen, vocabulary, open])
  // Decks you picked: the story uses every word of them. All decks: a mix of practice words.
  const useAll = chosen.length > 0
  const words = useMemo(() => (useAll ? chooseDeckWords(all) : chooseStoryWords(all, level, seed)), [useAll, all, level, seed])
  const mustUse = useAll ? words.practice.length : 0
  const prompt = buildStoryPrompt({ level, length, theme, words })
  const arrived = stories.find((s) => s.createdAt >= openedAt && s.tags.includes(AI_TAG))
  const wordCount = all.all.length
  const canShuffle = !useAll && (all.learning.length > words.practice.length || all.known.length > words.known.length)
  const chosenNames = decks.filter((d) => chosen.includes(d.id)).map((d) => d.name)
  const waiting = sharedAt !== undefined && !arrived

  // Waiting for Claude: check the cloud every few seconds rather than the usual minute.
  useEffect(() => {
    if (!open || !waiting || !engine) return
    const until = sharedAt + WAIT_SYNC_FOR
    const timer = setInterval(() => {
      if (Date.now() > until) clearInterval(timer)
      else engine.syncNow().catch(() => {})
    }, WAIT_SYNC_EVERY)
    return () => clearInterval(timer)
  }, [open, waiting, engine, sharedAt])

  // A buzz when the story lands.
  const buzzed = useRef(false)
  useEffect(() => {
    if (arrived && !buzzed.current) {
      buzzed.current = true
      haptics.success()
    }
  }, [arrived])

  const choose = (patch: Partial<StoryChoices>) => {
    const next = { ...choices, ...patch }
    setChoices(next)
    library.setMeta(CHOICES_KEY, next)
  }
  // A random idea other than the current one, shown under its own genre tab.
  const surprise = () => {
    const others = STORY_THEMES.filter((t) => t.scene !== theme.trim())
    const idea = others[Math.floor(Math.random() * others.length)]
    setTheme(idea.scene)
    setThemeTab(idea.group)
    haptics.select()
  }
  const pickDecks = (ids: string[]) => {
    setDeckIds(ids)
    library.setMeta(DECKS_KEY, ids)
  }
  const toggleDeck = (id: string) => pickDecks(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id])

  const share = async () => {
    try {
      const result = await Share.share({ message: prompt })
      if (result.action !== Share.dismissedAction) {
        setSharedAt(Date.now())
        haptics.success()
      }
    } catch {
      // Nothing was shared; the button stays.
    }
  }
  const openClaude = () => {
    Linking.openURL(claudeUrl(prompt)).then(
      () => setSharedAt(Date.now()),
      () => {},
    )
  }

  const label = (text: string) => <Text style={[type.small, { color: colors.muted, paddingHorizontal: 4 }]}>{text}</Text>
  const link = (text: string, onPress: () => void, testID?: string) => (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" testID={testID}>
      <Text style={[type.small, { color: colors.ink, textDecorationLine: 'underline' }]}>{text}</Text>
    </Pressable>
  )

  const footer = arrived ? (
    <Button
      label={`Read ${arrived.title}`}
      testID="ai-story-read"
      onPress={() => {
        onClose()
        onRead(arrived.id)
      }}
    />
  ) : (
    <View style={{ gap: spacing.sm }}>
      <Button label={sharedAt ? 'Share again' : 'Share prompt to Claude'} icon={<Share2 size={16} strokeWidth={1.8} color={colors.onPrimary} />} onPress={() => void share()} haptic="tap" testID="ai-story-share" />
      <Button label="Open claude.ai instead" variant="ghost" size="sm" icon={<ExternalLink size={15} strokeWidth={1.8} color={colors.ink} />} onPress={openClaude} testID="ai-story-open" />
    </View>
  )

  return (
    <Sheet open={open} onClose={onClose} title="Write a story with AI" footer={open ? footer : undefined}>
      {open ? (
        <View style={{ gap: spacing.lg, paddingHorizontal: spacing.md, paddingBottom: spacing.md }}>
          <ConnectionNote connection={connection} />
          {sharedAt !== undefined || arrived ? (
            <View style={{ gap: spacing.md, backgroundColor: colors.raised, borderRadius: radius.block, padding: spacing.lg }} testID="ai-story-progress">
              <Step n={1} done text="Prompt sent to Claude." />
              <Step n={2} done={!!arrived} text={arrived ? `${arrived.title} is in your library.` : 'Send it in Claude. Writing the story and its notes takes about a minute.'} busy={waiting} />
              {waiting ? <Text style={[type.small, { color: colors.muted }]}>Keep this open or come back: the story shows up here once Claude has saved it.</Text> : null}
            </View>
          ) : (
            <Text style={[type.body, { color: colors.muted }]}>Claude writes a short story around the words you are learning, with notes on every word that needs one.</Text>
          )}
          <View style={{ gap: spacing.sm }}>
            {label('Level')}
            <View style={styles.wrap}>
              {STORY_LEVELS.map((l) => (
                <Chip key={l} label={l} selected={level === l} onPress={() => choose({ level: l })} />
              ))}
            </View>
          </View>
          <View style={{ gap: spacing.sm }}>
            {label('Length in words')}
            <View style={styles.wrap}>
              {LENGTHS.map((l) => (
                <Chip key={l.value} label={`${l.label} · ${storyWordCount(level, l.value, mustUse)}`} selected={length === l.value} onPress={() => choose({ length: l.value })} />
              ))}
            </View>
          </View>
          <View style={{ gap: spacing.sm }}>
            <Field label="Theme (optional)" value={theme} onChangeText={setTheme} multiline maxLength={400} placeholder="Leave empty and Claude picks one that fits your words" />
            {/* Genres as tabs that scroll sideways, then the ideas of the chosen one. */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.sm }} testID="ai-story-theme-groups">
              {THEME_TABS.map((g) => (
                <Chip key={g} label={g} selected={themeTab === g} onPress={() => setThemeTab(g)} />
              ))}
            </ScrollView>
            <View style={styles.wrap}>
              <Chip label="Surprise me" icon={<Sparkles size={14} strokeWidth={2} color={colors.ink} />} onPress={surprise} testID="ai-story-surprise" />
              {(themeTab === POPULAR ? FEATURED_THEMES : STORY_THEMES.filter((t) => t.group === themeTab)).map((t) => (
                <Chip key={t.name} label={t.name} selected={theme.trim() === t.scene} onPress={() => setTheme(pickTheme(theme, t.scene))} />
              ))}
            </View>
          </View>
          <View style={{ gap: spacing.sm }}>
            <View style={[styles.row, { justifyContent: 'space-between', gap: spacing.sm }]}>
              <View style={styles.grow}>{label(useAll && words.practice.length ? `Your words · Claude uses all ${words.practice.length}` : words.practice.length ? `Practice words · ${words.practice.length > practiceCount(level) ? `Claude uses as many as fit, at least ${practiceCount(level)}` : 'Claude uses all it can'}` : 'Practice words')}</View>
              {canShuffle ? (
                <Pressable onPress={() => setSeed(newSeed())} hitSlop={10} accessibilityRole="button" style={[styles.row, { gap: 4 }]} testID="ai-story-shuffle">
                  <Shuffle size={14} strokeWidth={2} color={colors.ink} />
                  <Text style={[type.small, { color: colors.ink }]}>Other words</Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={[type.body, styles.box, { color: words.practice.length ? colors.ink : colors.muted, backgroundColor: colors.raised, borderRadius: radius.block, padding: spacing.md }]} testID="ai-story-practice">
              {words.practice.length ? words.practice.join(', ') : 'These decks have no words yet, so Claude writes freely at your level.'}
            </Text>
            <View style={[styles.row, styles.wrap, { paddingHorizontal: 4 }]}>
              <Text style={[type.small, { color: colors.muted }]}>
                From {chosenNames.length ? chosenNames.join(', ') : 'all decks'} · {wordCount} {wordCount === 1 ? 'word' : 'words'}
              </Text>
              {link(showDecks ? 'Done' : 'Change', () => setShowDecks((v) => !v), 'ai-story-decks')}
            </View>
            {showDecks ? (
              <View style={styles.wrap}>
                <Chip label="All decks" selected={chosen.length === 0} onPress={() => pickDecks([])} />
                {decks.map((d) => (
                  <Chip key={d.id} label={`${d.name} · ${perDeck.get(d.id) ?? 0}`} selected={chosen.includes(d.id)} onPress={() => toggleDeck(d.id)} />
                ))}
              </View>
            ) : null}
          </View>
          <View style={{ gap: spacing.sm }}>
            <View style={{ paddingHorizontal: 4, alignSelf: 'flex-start' }}>{link(showPrompt ? 'Hide the prompt' : 'See the prompt', () => setShowPrompt((v) => !v), 'ai-story-see-prompt')}</View>
            {showPrompt ? (
              <Text selectable style={[type.small, styles.box, { color: colors.muted, backgroundColor: colors.raised, borderRadius: radius.block, padding: spacing.md }]} testID="ai-story-prompt">
                {prompt}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </Sheet>
  )
}

/** The saved deck ids, if they are a list of strings. */
function savedDecks(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
}

/** Asks the cloud whether Claude is connected, once per opening, and again on demand. */
function useConnection(open: boolean, connector: Connector | undefined): Connection & { recheck: () => void } {
  // Each opening is a new session (see AiStorySheet), so the client is looked up once per opening.
  const [api] = useState(() => connector ?? appConnector())
  const [connection, setConnection] = useState<Connection>(() => (api ? { state: 'checking' } : { state: 'unknown' }))
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!open || !api) return
    let current = true
    api.connectedApps().then(
      (apps) => {
        if (!current) return
        if (apps.length) return setConnection({ state: 'connected', apps: apps.map((a) => a.clientName) })
        setConnection({ state: 'missing' })
        api.mcpInfo().then(
          ({ url }) => current && setConnection({ state: 'missing', url }),
          () => {},
        )
      },
      () => current && setConnection({ state: 'unknown' }),
    )
    return () => {
      current = false
    }
  }, [open, api, version])
  const recheck = () => {
    setConnection({ state: 'checking' })
    setVersion((v) => v + 1)
  }
  return { ...connection, recheck }
}

/**
 * Whether Claude is connected. Connected or unknown (offline): one quiet line. Not connected: how
 * to connect it, with the address to paste, since without it the story never arrives.
 */
function ConnectionNote({ connection }: { connection: Connection & { recheck: () => void } }) {
  const { colors, type, spacing, radius } = useTheme()
  if (connection.state === 'checking') return null
  if (connection.state === 'connected')
    return (
      <View style={[styles.row, { gap: 6, paddingHorizontal: 4 }]} testID="ai-story-connected">
        <Check size={14} strokeWidth={2.4} color={colors.accent} />
        <Text style={[type.small, { color: colors.muted }]}>Claude is connected to your library.</Text>
      </View>
    )
  if (connection.state === 'unknown')
    return <Text style={[type.small, { color: colors.muted, paddingHorizontal: 4 }]}>Claude saves the story through the Lernzeit connector. If you have not added it in Claude yet, do that first (Settings → Connectors).</Text>
  const { url } = connection
  return (
    <View style={{ gap: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.block, padding: spacing.lg }} testID="ai-story-connect">
      <Text style={[type.section, { color: colors.ink }]}>Connect Claude first</Text>
      <Text style={[type.body, { color: colors.muted }]}>Claude saves the story straight into your library, so it needs the Lernzeit connector. It takes a minute, once:</Text>
      <Text style={[type.body, { color: colors.ink }]}>1. In the Claude app, open Settings → Connectors → Add custom connector.</Text>
      <Text style={[type.body, { color: colors.ink }]}>2. Paste this address:</Text>
      {url ? (
        <Text selectable style={[type.small, styles.box, { color: colors.ink, backgroundColor: colors.raised, borderRadius: radius.block, padding: spacing.md }]} testID="ai-story-connector-url">
          {url}
        </Text>
      ) : null}
      <Text style={[type.body, { color: colors.ink }]}>3. Sign in with your Lernzeit email and password.</Text>
      <View style={[styles.row, { gap: spacing.sm }]}>
        {url ? <Button label="Share address" variant="soft" size="sm" onPress={() => void Share.share({ message: url }).catch(() => {})} /> : null}
        <Button label="Check again" variant="outline" size="sm" onPress={connection.recheck} testID="ai-story-recheck" />
      </View>
    </View>
  )
}

function Step({ n, text, done, busy }: { n: number; text: string; done?: boolean; busy?: boolean }) {
  const { colors, type, spacing } = useTheme()
  return (
    <View style={[styles.row, { gap: spacing.md }]}>
      <View style={[styles.step, { backgroundColor: done ? colors.accent : colors.card }]}>
        {done ? <Check size={14} strokeWidth={2.6} color={colors.onAccent} /> : busy ? <ActivityIndicator size="small" color={colors.ink} /> : <Text style={[type.chip, { color: colors.ink }]}>{n}</Text>}
      </View>
      <Text style={[type.body, styles.grow, { color: colors.ink }]}>{text}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  box: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  step: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
})
