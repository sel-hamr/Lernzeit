/*
 * The Settings groups below Account: topics and daily goals, decks, timer, audio, features,
 * appearance and reminders, each a titled white grouped list. Shared settings sync; this device's
 * own (voice, theme, reminders) stay here (DEVICE_SETTING_KEYS), as on the web.
 */
import { describeGoals, uniformGoals } from '@lernzeit/core/goals'
import { formatHM, WEEKDAYS, WEEKDAY_LONG } from '@lernzeit/core/time'
import type { Deck, EndSound, ThemePref, TimerMode, TopicColor, TopicWithGoal, WeekGoals } from '@lernzeit/core/types'
import * as Speech from 'expo-speech'
import { Download, Layers, Plus, Trash2, Volume2 } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { confirmDelete, notice } from '../notice'
import { sayOptions, speak } from '../speech'
import { useDecks } from '../cards/data'
import { directionName } from '../cards/directions'
import { useLanguage } from '../data/learningLanguage'
import { useToday } from '../data/useToday'
import { createPrivateTopic, createTopic, deletePrivateTopic, readTopics, TOPIC_TABLES, updateTopic } from '../data/topics'
import { useSaveSettings, useSettings } from '../data/settings'
import { enabledFeatureIds, FEATURES } from '../features'
import { useCanEditLibrary, useCanMakePrivateTopics } from '../libraryAccess'
import { useLiveQuery, useLocalLibrary } from '../store/live'
import { TOPIC_COLOR_KEYS, useTheme } from '../theme'
import { setUpNotifications } from '../timer/notify'
import { isTime, normalTime } from '../timer/reminders'
import { cancelThorstenDownload, downloadThorsten, removeThorsten, THORSTEN_MB, thorstenStatus, useThorstenStatus } from '../voice/thorsten'
import { Button, Chip, Field, IconButton, Row, Section, SelectRow, Sheet, Stepper, Tile, ToggleRow } from '../ui'

/** The Thorsten choice in the German voice list (phone voices are listed by their identifier). */
const THORSTEN = 'thorsten'

/** A row that does something ("Add a topic"): a soft tile with its icon and the label. */
export function ActionRow({ label, icon, onPress, tone = 'normal', busy, disabled }: { label: string; icon: typeof Plus; onPress: () => void; tone?: 'normal' | 'accent' | 'danger'; busy?: boolean; disabled?: boolean }) {
  const { colors, type } = useTheme()
  const Icon = icon
  const bg = tone === 'accent' ? colors.accentSoft : tone === 'danger' ? colors.dangerSoft : colors.raised
  const fg = tone === 'accent' ? colors.accentInk : tone === 'danger' ? colors.dangerInk : colors.ink
  return (
    <View style={{ opacity: disabled && !busy ? 0.4 : 1 }}>
      <Row
        title={
          <Text style={[type.bodyMedium, { color: tone === 'danger' ? colors.dangerInk : colors.ink }]} numberOfLines={1}>
            {busy ? `${label}…` : label}
          </Text>
        }
        left={
          <Tile bg={bg} size={36}>
            <Icon size={18} strokeWidth={1.8} color={fg} />
          </Tile>
        }
        onPress={disabled || busy ? undefined : onPress}
        accessibilityLabel={label}
      />
    </View>
  )
}

// ---------------------------------------------------------------- Topics

/**
 * The topics with their daily goals. Everyone sets their goals; adding and changing Library Topics is
 * for those who change the Library, and every signed-in User adds, changes and deletes their own
 * Private topics.
 */
export function TopicsGroup() {
  const library = useLocalLibrary()
  const { topics: palettes } = useTheme()
  const today = useToday()
  const topics = useLiveQuery(TOPIC_TABLES, readTopics, [])
  const [editing, setEditing] = useState<TopicWithGoal | 'new' | 'newPrivate'>()
  const canEdit = useCanEditLibrary()
  const canMakePrivate = useCanMakePrivateTopics()
  const fmt = (m: number) => formatHM(m)
  const topic = typeof editing === 'object' ? editing : undefined
  const isPrivate = topic ? !!topic.private : editing === 'newPrivate'
  return (
    <>
      <Section animate title="Topics and daily goals" hint="Study time is logged against a topic; each has a goal per weekday.">
        {[
          ...topics.map((t) => (
            <View key={t.id} style={{ opacity: t.archived ? 0.55 : 1 }}>
              <Row
                title={t.name + (t.private ? ' (private)' : '') + (t.archived ? ' (archived)' : '')}
                subtitle={describeGoals(t.goalMinutes, fmt)}
                left={<View style={[styles.dot, { backgroundColor: (palettes[t.color] ?? palettes.stone).dot }]} />}
                chevron
                onPress={() => setEditing(t)}
                accessibilityLabel={canEdit || t.private ? `Edit ${t.name}` : `Daily goal for ${t.name}`}
              />
            </View>
          )),
          ...(canEdit ? [<ActionRow key="add" label="Add a topic" icon={Plus} tone="accent" onPress={() => setEditing('new')} />] : []),
          ...(canMakePrivate ? [<ActionRow key="addPrivate" label="New private topic" icon={Plus} onPress={() => setEditing('newPrivate')} />] : []),
        ]}
      </Section>
      {editing ? (
        <TopicSheet
          topic={topic}
          isPrivate={isPrivate}
          goalOnly={!!topic && !canEdit && !isPrivate}
          onClose={() => setEditing(undefined)}
          onSave={(input) => {
            // The goals are the User's own Goal; a Normal user changes nothing else of a Library Topic.
            if (!topic) (isPrivate ? createPrivateTopic : createTopic)(library, input, today)
            else if (!canEdit && !isPrivate) updateTopic(library, topic.id, { goals: input.goals }, today)
            else updateTopic(library, topic.id, input, today)
            setEditing(undefined)
          }}
          onDelete={
            topic && isPrivate
              ? () => {
                  deletePrivateTopic(library, topic.id)
                  setEditing(undefined)
                }
              : undefined
          }
        />
      ) : null}
    </>
  )
}

/**
 * Adds or edits a topic. `goalOnly`: a Normal user's Library Topic, whose daily goals they set and
 * leave the rest as it is. `isPrivate`: one of the User's Private topics, which `onDelete` deletes.
 */
function TopicSheet({
  topic,
  isPrivate,
  goalOnly,
  onClose,
  onSave,
  onDelete,
}: {
  topic?: TopicWithGoal
  isPrivate?: boolean
  goalOnly?: boolean
  onClose: () => void
  onSave: (input: { name: string; color: TopicColor; goals: WeekGoals; archived: boolean }) => void
  onDelete?: () => void
}) {
  const { colors, type, spacing, radius, topics: palettes } = useTheme()
  const [name, setName] = useState(topic?.name ?? '')
  const [color, setColor] = useState<TopicColor>(topic?.color ?? 'sage')
  const [goals, setGoals] = useState<WeekGoals>(topic?.goalMinutes ?? uniformGoals(60))
  const [archived, setArchived] = useState(topic?.archived ?? false)
  return (
    <Sheet
      open
      onClose={onClose}
      title={goalOnly && topic ? `Daily goal for ${topic.name}` : `${topic ? 'Edit' : 'New'} ${isPrivate ? 'private topic' : 'topic'}`}
      footer={
        <View style={[styles.row, { gap: spacing.sm }]}>
          <Button label="Cancel" variant="soft" onPress={onClose} style={styles.grow} />
          <Button label="Save" haptic="success" disabled={!name.trim() && !topic} onPress={() => onSave({ name: name.trim(), color, goals, archived })} style={styles.grow} />
        </View>
      }
    >
      <View style={{ gap: spacing.md, paddingHorizontal: spacing.md, paddingBottom: spacing.md }}>
        {goalOnly ? null : (
          <>
            <Field label="Name" value={name} onChangeText={setName} placeholder="German" />
            <View style={[styles.wrap, { gap: spacing.sm }]}>
              {TOPIC_COLOR_KEYS.map((c) => (
                <Chip key={c} label={c} selected={color === c} color={palettes[c].dot} onPress={() => setColor(c)} />
              ))}
            </View>
          </>
        )}
        <Text style={[type.small, { color: colors.muted, paddingHorizontal: 4 }]}>Daily goal per weekday</Text>
        <View style={{ backgroundColor: colors.raised, borderRadius: radius.block, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs }}>
          {WEEKDAYS.map((d) => (
            <Stepper key={d} label={WEEKDAY_LONG[d]} value={goals[d]} step={15} max={720} onChange={(v) => setGoals({ ...goals, [d]: v })} />
          ))}
        </View>
        <Button label="Same as Monday every day" variant="soft" size="sm" onPress={() => setGoals(uniformGoals(goals.mon))} />
        {topic && !goalOnly ? <ToggleRow label="Archived" hint="Leaves Today and the timer; its history stays." value={archived} onChange={setArchived} /> : null}
        {isPrivate ? <Text style={[type.small, { color: colors.muted, paddingHorizontal: 4 }]}>Only you see a private topic.</Text> : null}
        {topic && onDelete ? (
          <Button
            label="Delete topic"
            variant="soft"
            size="sm"
            icon={<Trash2 size={16} strokeWidth={1.8} color={colors.dangerInk} />}
            onPress={() => confirmDelete(`Delete “${topic.name}”?`, 'All of its study sessions are deleted too. To keep the history, archive the topic instead.', onDelete)}
          />
        ) : null}
      </View>
    </Sheet>
  )
}

// ---------------------------------------------------------------- Decks

export function DecksGroup() {
  const library = useLocalLibrary()
  const { colors } = useTheme()
  const { name } = useLanguage()
  const decks = useDecks()
  const [editing, setEditing] = useState<Deck>()
  const canEdit = useCanEditLibrary()
  if (decks.length === 0) return null
  return (
    <>
      <Section title="Decks" hint={`Your ${name} decks. Switch the language in Cards. Name, daily limits and which directions are practised.`}>
        {decks.map((d) => (
          <Row
            key={d.id}
            title={d.name}
            subtitle={`${d.newPerDay} new, ${d.reviewsPerDay} reviews a day`}
            left={
              <Tile bg={colors.raised} size={36}>
                <Layers size={18} strokeWidth={1.8} color={colors.ink} />
              </Tile>
            }
            chevron={canEdit}
            onPress={canEdit ? () => setEditing(d) : undefined}
            accessibilityLabel={canEdit ? `Edit deck ${d.name}` : undefined}
          />
        ))}
      </Section>
      {editing && canEdit ? <DeckSheet deck={editing} onClose={() => setEditing(undefined)} onSave={(next) => (library.put('decks', next), setEditing(undefined))} /> : null}
    </>
  )
}

function DeckSheet({ deck, onClose, onSave }: { deck: Deck; onClose: () => void; onSave: (deck: Deck) => void }) {
  const { colors, spacing, radius } = useTheme()
  const language = useLanguage()
  const word = language.name
  const meaning = language.meaning.name
  const [name, setName] = useState(deck.name)
  const [newPerDay, setNew] = useState(deck.newPerDay)
  const [reviews, setReviews] = useState(deck.reviewsPerDay)
  const [dirs, setDirs] = useState(deck.directions)
  const toggles: { key: keyof Deck['directions']; label: string; hint: string }[] = [
    { key: 'imageToDe', label: directionName('imageToDe', language), hint: 'See the picture, say the word.' },
    { key: 'enToDe', label: directionName('enToDe', language), hint: `See the ${meaning}, recall the ${word}.` },
    { key: 'deToEn', label: directionName('deToEn', language), hint: `See the ${word}, recall the ${meaning}.` },
  ]
  return (
    <Sheet
      open
      onClose={onClose}
      title="Edit deck"
      footer={
        <View style={[styles.row, { gap: spacing.sm }]}>
          <Button label="Cancel" variant="soft" onPress={onClose} style={styles.grow} />
          <Button label="Save" haptic="success" onPress={() => onSave({ ...deck, name: name.trim() || deck.name, newPerDay, reviewsPerDay: reviews, directions: dirs })} style={styles.grow} />
        </View>
      }
    >
      <View style={{ gap: spacing.md, paddingHorizontal: spacing.md, paddingBottom: spacing.md }}>
        <Field label="Name" value={name} onChangeText={setName} />
        <View style={{ backgroundColor: colors.raised, borderRadius: radius.block, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs }}>
          <Stepper label="New cards a day" value={newPerDay} step={5} max={500} unit="" onChange={setNew} />
          <Stepper label="Reviews a day" value={reviews} step={25} max={5000} unit="" onChange={setReviews} />
        </View>
        {toggles.map((t) => (
          <ToggleRow key={t.key} label={t.label} hint={t.hint} value={dirs[t.key]} onChange={(on) => setDirs({ ...dirs, [t.key]: on })} />
        ))}
      </View>
    </Sheet>
  )
}

// ---------------------------------------------------------------- Timer

const END_SOUND_LABEL: Record<EndSound, string> = { bell: 'Bell', chime: 'Chime', none: 'Silent' }

export function TimerGroup() {
  const settings = useSettings()
  const save = useSaveSettings()
  return (
    <Section title="Timer" hint="Used by the Timer tab. The end of a session rings as a notification, also with the app closed.">
      <SelectRow<TimerMode>
        inline
        label="Default mode"
        value={settings.defaultTimerMode}
        options={[
          { value: 'countdown', label: 'Countdown' },
          { value: 'pomodoro', label: 'Pomodoro' },
          { value: 'free', label: 'Free (count up)' },
        ]}
        onChange={(v) => save({ defaultTimerMode: v })}
      />
      <Stepper label="Pomodoro focus" value={settings.pomodoroFocus} step={5} min={5} max={120} onChange={(v) => save({ pomodoroFocus: v })} />
      <Stepper label="Pomodoro break" value={settings.pomodoroBreak} step={1} min={1} max={60} onChange={(v) => save({ pomodoroBreak: v })} />
      <SelectRow<EndSound>
        inline
        label="At the end"
        value={settings.endSound}
        options={(Object.keys(END_SOUND_LABEL) as EndSound[]).map((s) => ({ value: s, label: END_SOUND_LABEL[s] }))}
        onChange={(v) => save({ endSound: v })}
      />
      <ToggleRow label="Count review time" hint="Flashcard practice counts toward the topic goal." value={settings.countReviewTime} onChange={(v) => save({ countReviewTime: v })} />
    </Section>
  )
}

// ---------------------------------------------------------------- Audio

export function AudioGroup() {
  const { colors } = useTheme()
  const settings = useSettings()
  const save = useSaveSettings()
  const thorsten = useThorstenStatus()
  const [voices, setVoices] = useState<{ identifier: string; name: string }[]>([])
  useEffect(() => {
    let live = true
    Speech.getAvailableVoicesAsync()
      .then((all) => live && setVoices(all.filter((v) => v.language?.toLowerCase().startsWith('de')).map((v) => ({ identifier: v.identifier, name: v.name }))))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  const usingThorsten = settings.voiceEngine === 'thorsten'
  const value = usingThorsten ? THORSTEN : (settings.voiceURI ?? '')
  const display = usingThorsten ? 'Thorsten' : (voices.find((v) => v.identifier === settings.voiceURI)?.name ?? 'Phone default')

  const download = async () => {
    if (await downloadThorsten()) {
      save({ voiceEngine: 'thorsten' })
      notice('Thorsten is ready')
    } else {
      const now = thorstenStatus()
      if (now.state === 'error') Alert.alert('The Thorsten voice did not download', `${now.message}

The phone voice speaks until it does.`)
    }
  }
  const choose = (v: string) => {
    if (v !== THORSTEN) return save({ voiceEngine: 'browser', voiceURI: v || undefined })
    if (thorsten.state === 'ready') return save({ voiceEngine: 'thorsten' })
    if (thorsten.state === 'downloading') return
    Alert.alert('Download the Thorsten voice?', `A natural German voice that works offline. It is ${THORSTEN_MB} MB, downloaded once; Wi-Fi is best.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Download', onPress: () => void download() },
    ])
  }
  const remove = () =>
    confirmDelete('Remove the Thorsten voice?', 'The voice and its saved audio are deleted from this phone. The phone voice speaks instead.', () => {
      save({ voiceEngine: 'browser' })
      void removeThorsten()
    })

  return (
    <Section title="Audio" hint="German is read aloud by Thorsten, an offline voice, or by a voice on this phone.">
      <SelectRow
        inline
        label="German voice"
        value={value}
        display={display}
        options={[{ value: THORSTEN, label: thorsten.state === 'ready' ? 'Thorsten' : `Thorsten (download, ${THORSTEN_MB} MB)` }, { value: '', label: 'Phone default' }, ...voices.map((v) => ({ value: v.identifier, label: v.name }))]}
        onChange={choose}
      />
      {thorsten.state === 'downloading' ? (
        <Row
          title={`Downloading Thorsten… ${Math.round(thorsten.progress * 100)}%`}
          subtitle="The phone voice speaks until it is ready."
          left={
            <Tile bg={colors.accentSoft} size={36}>
              <Download size={18} strokeWidth={1.8} color={colors.accentInk} />
            </Tile>
          }
          right={<Button label="Cancel" variant="soft" size="sm" onPress={cancelThorstenDownload} />}
        />
      ) : null}
      <Stepper label="Speed" value={Math.round(settings.speechRate * 100)} step={5} min={50} max={150} unit="%" onChange={(v) => save({ speechRate: v / 100 })} />
      <ToggleRow label="Play audio on reveal" hint="Say the German word when the answer shows." value={settings.autoPlayAudio} onChange={(v) => save({ autoPlayAudio: v })} />
      <ActionRow label="Test voice" icon={Volume2} onPress={() => speak('Guten Tag, wie geht es dir?', sayOptions(settings))} />
      {thorsten.state === 'ready' ? <ActionRow label="Remove Thorsten voice" icon={Trash2} tone="danger" onPress={remove} /> : null}
    </Section>
  )
}

// ---------------------------------------------------------------- Features

export function FeaturesGroup() {
  const settings = useSettings()
  const save = useSaveSettings()
  const on = enabledFeatureIds(settings.hiddenFeatures)
  return (
    <Section title="Features" hint="Turn off what you do not use. It leaves the bars, and nothing you saved is deleted.">
      {FEATURES.map((f) => (
        <ToggleRow
          key={f.id}
          label={f.label}
          hint={f.required ? 'Always on.' : f.description}
          value={on.includes(f.id)}
          onChange={(v) => {
            if (f.required) return
            const hidden = settings.hiddenFeatures.filter((id) => id !== f.id)
            save({ hiddenFeatures: v ? hidden : [...hidden, f.id] })
          }}
        />
      ))}
    </Section>
  )
}

// ---------------------------------------------------------------- Appearance

export function AppearanceGroup() {
  const device = useLiveQuery(['kv'], (l) => l.get<{ value?: { theme?: ThemePref } }>('kv', 'deviceSettings')?.value?.theme, [])
  const save = useSaveSettings()
  return (
    <Section title="Appearance">
      <SelectRow<ThemePref>
        inline
        label="Theme"
        value={device ?? 'system'}
        options={[
          { value: 'system', label: 'Follow the phone' },
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
        onChange={(v) => {
          save({ theme: v })
        }}
      />
    </Section>
  )
}

// ---------------------------------------------------------------- Reminders

export function RemindersGroup() {
  const { colors, type, spacing } = useTheme()
  const settings = useSettings()
  const save = useSaveSettings()
  const [draft, setDraft] = useState('')
  const [note, setNote] = useState<string>()
  const toggle = async (on: boolean) => {
    if (on && !(await setUpNotifications())) {
      setNote('Notifications are off for Lernzeit. Allow them in the phone settings.')
      return
    }
    setNote(undefined)
    save({ remindersEnabled: on })
  }
  const add = () => {
    if (!isTime(draft)) return setNote('Use a time like 18:30.')
    const t = normalTime(draft)
    save({ reminderTimes: [...new Set([...settings.reminderTimes, t])].sort() })
    setDraft('')
    setNote(undefined)
  }
  const rows = [<ToggleRow key="on" label="Goal reminders" value={settings.remindersEnabled} onChange={(v) => void toggle(v)} />]
  if (settings.remindersEnabled) {
    for (const t of settings.reminderTimes) {
      rows.push(
        <Row
          key={t}
          title={<Text style={[type.bodyMedium, { color: colors.ink, fontVariant: ['tabular-nums'] }]}>{t}</Text>}
          right={<IconButton icon={Trash2} label={`Remove ${t}`} variant="ghost" size={40} iconSize={18} haptic="tap" onPress={() => save({ reminderTimes: settings.reminderTimes.filter((x) => x !== t) })} />}
        />,
      )
    }
    rows.push(
      <View key="add" style={[styles.row, { gap: spacing.sm, paddingVertical: spacing.md }]}>
        <View style={styles.grow}>
          <Field value={draft} onChangeText={setDraft} placeholder="18:30" accessibilityLabel="Add a time" keyboardType="numbers-and-punctuation" onSubmitEditing={add} />
        </View>
        <Button label="Add" variant="soft" onPress={add} />
      </View>,
    )
  }
  if (note)
    rows.push(
      <Text key="note" style={[type.small, { color: colors.dangerInk, paddingVertical: spacing.md }]} accessibilityRole="alert">
        {note}
      </Text>,
    )
  return (
    <Section title="Reminders" hint="A notification at these times if a goal is still open. Skipped once today's goals are met.">
      {rows}
    </Section>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  dot: { width: 12, height: 12, borderRadius: 6, marginHorizontal: 12 },
})
