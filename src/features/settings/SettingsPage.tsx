import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { Bell, ChevronRight, Compass, Download, HardDriveDownload, Plus, Smartphone, Trash2, Upload, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Chip, Dot, PageHeader } from '@/components/ui/primitives'
import { Field, Input, Segmented, Select, Switch } from '@/components/ui/form'
import { useFeedback } from '@/components/ui/feedback'
import { updateSettings } from '@/db/db'
import type { EndSound, ThemePref } from '@lernzeit/core/types'
import { useCards, useDecks, useLanguage, useSettings, useTopics } from '@/data/hooks'
import { downloadFile, exportBackup, resetAllData, restoreBackup } from '@/data/io'
import { queueTour } from '@/data/tour'
import { DeckDialog } from '@/features/flashcards/DeckDialog'
import { ImportCsvDialog } from '@/features/flashcards/ImportCsvDialog'
import { describeGoals } from '@lernzeit/core/goals'
import { isStandalone, useInstallPrompt } from '@/lib/install'
import { notificationPermission, requestNotificationPermission, showNotification } from '@/lib/notify'
import { END_SOUND_LABEL, playEndSound, unlockAudio } from '@/lib/sound'
import { dateKey, formatHM } from '@lernzeit/core/time'
import { count } from '@lernzeit/core/text'
import { useAccount } from '@/sync/account'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { AccountGroup } from './AccountGroup'
import { ClaudeGroup } from './ClaudeGroup'
import { FeaturesGroup } from './FeaturesGroup'
import { Group } from './Group'
import { LevelGroup } from './LevelGroup'
import { TopicDialog } from './TopicDialog'
import { UsersGroup } from './UsersGroup'
import { VoiceField } from './VoiceField'

/* A list row that opens a dialog: an inset hover surface that leaves the dividers aligned, and a chevron. */
const rowClass =
  'group relative isolate flex items-center gap-3 border-t border-line py-3 text-left first:border-t-0 before:absolute before:-inset-x-3 before:inset-y-1 before:-z-10 before:rounded-row before:bg-field before:opacity-0 before:transition-opacity hover:before:opacity-100'

/* The same row, to look at only. */
const staticRowClass = 'flex items-center gap-3 border-t border-line py-3 first:border-t-0'

function RowChevron() {
  return <ChevronRight size={16} strokeWidth={1.8} aria-hidden className="-mr-1 shrink-0 text-muted transition-colors group-hover:text-ink" />
}

/** The topics with their daily goals. Everyone sets their goals; adding and changing topics is for those who change the Library. */
function TopicsGroup() {
  const topics = useTopics(true)
  const canEdit = useCanEditLibrary()
  const [dialog, setDialog] = useState<{ id: string | null } | null>(null)
  return (
    <Group
      title="Topics and daily goals"
      description="Each topic has a colour and a goal in minutes, which can differ by weekday."
      action={
        canEdit && (
          <Button size="sm" icon={<Plus size={15} strokeWidth={1.8} />} onClick={() => setDialog({ id: null })}>
            Add topic
          </Button>
        )
      }
    >
      <div className="flex flex-col">
        {topics.map((t) => (
          <button key={t.id} type="button" onClick={() => setDialog({ id: t.id })} className={rowClass}>
            <Dot color={t.color} />
            <span className="flex-1 text-body font-medium">{t.name}</span>
            {t.archived && <Chip tone="soft">Archived</Chip>}
            <span className="text-small text-muted tabular-nums">{describeGoals(t.goalMinutes, formatHM)}</span>
            <RowChevron />
          </button>
        ))}
        {topics.length === 0 && <p className="text-small text-muted">No topics yet.</p>}
      </div>
      <TopicDialog open={!!dialog} topicId={dialog?.id ?? null} onClose={() => setDialog(null)} />
    </Group>
  )
}

/** The decks. Only those who change the Library open a deck's settings, add one or import cards; others see the list. */
function DecksGroup() {
  const decks = useDecks()
  const cards = useCards()
  const topics = useTopics(true)
  const canEdit = useCanEditLibrary()
  const [dialog, setDialog] = useState<{ id: string | null } | null>(null)
  const [importOpen, setImportOpen] = useState(false)

  return (
    <Group
      title="Decks"
      description="Daily limits and practice directions are set per deck."
      action={
        canEdit && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" icon={<Upload size={15} strokeWidth={1.8} />} onClick={() => setImportOpen(true)}>
              Import
            </Button>
            <Button size="sm" icon={<Plus size={15} strokeWidth={1.8} />} onClick={() => setDialog({ id: null })}>
              New deck
            </Button>
          </div>
        )
      }
    >
      <div className="flex flex-col">
        {decks.map((d) => {
          const topic = topics.find((t) => t.id === d.topicId)
          const cardCount = cards?.filter((c) => c.deckId === d.id).length ?? 0
          const content = (
            <>
              <Dot color={topic?.color} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body font-medium">{d.name}</span>
                <span className="text-chip text-muted">{count(cardCount, 'card')}</span>
              </span>
              <span className="hidden text-small text-muted sm:block">{topic ? `Counts toward ${topic.name}` : 'No topic'}</span>
            </>
          )
          return canEdit ? (
            <button key={d.id} type="button" onClick={() => setDialog({ id: d.id })} className={rowClass}>
              {content}
              <RowChevron />
            </button>
          ) : (
            <div key={d.id} className={staticRowClass}>
              {content}
            </div>
          )
        })}
        {decks.length === 0 && <p className="text-small text-muted">No decks yet.</p>}
      </div>
      {canEdit && (
        <>
          <DeckDialog open={!!dialog} deckId={dialog?.id ?? null} onClose={() => setDialog(null)} />
          <ImportCsvDialog open={importOpen} onClose={() => setImportOpen(false)} />
        </>
      )}
    </Group>
  )
}

function ReminderTimes({ times, onChange }: { times: string[]; onChange: (t: string[]) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {times.map((t, i) => (
        <div key={i} className="flex items-center gap-1">
          <Input
            type="time"
            aria-label={`Reminder ${i + 1}`}
            value={t}
            onChange={(e) => onChange(times.map((x, j) => (j === i ? e.target.value || x : x)).sort())}
            className="w-30"
          />
          {times.length > 1 && (
            <Button variant="ghost" size="sm" iconOnly aria-label="Remove reminder" onClick={() => onChange(times.filter((_, j) => j !== i))}>
              <Trash2 size={15} strokeWidth={1.8} />
            </Button>
          )}
        </div>
      ))}
      {times.length < 4 && (
        <Button variant="ghost" size="sm" icon={<Plus size={15} strokeWidth={1.8} />} onClick={() => onChange([...times, '20:00'].sort())}>
          Add time
        </Button>
      )}
    </div>
  )
}

function StorageInfo() {
  const [estimate, setEstimate] = useState<{ usage: number; persisted: boolean } | null>(null)
  const { toast } = useFeedback()
  useEffect(() => {
    void (async () => {
      if (!navigator.storage?.estimate) return
      const e = await navigator.storage.estimate()
      const persisted = (await navigator.storage.persisted?.()) ?? false
      setEstimate({ usage: e.usage ?? 0, persisted })
    })()
  }, [])
  if (!estimate) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-row bg-field px-4 py-3 text-small">
      <span className="text-ink-2">
        Using {(estimate.usage / 1024 / 1024).toFixed(1)} MB on this device.{' '}
        {estimate.persisted ? 'Storage is protected from automatic clean-up.' : 'The browser may clear it when space runs low.'}
      </span>
      {!estimate.persisted && navigator.storage?.persist && (
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            const ok = await navigator.storage.persist()
            setEstimate((e) => (e ? { ...e, persisted: ok } : e))
            toast(ok ? 'Storage is now protected' : 'The browser declined. Installing the app usually helps.')
          }}
        >
          Protect storage
        </Button>
      )}
    </div>
  )
}

export default function SettingsPage() {
  const settings = useSettings()
  const language = useLanguage()
  const { toast, confirm } = useFeedback()
  const { canInstall, install } = useInstallPrompt()
  const [permission, setPermission] = useState(notificationPermission())
  const restoreInput = useRef<HTMLInputElement>(null)
  /** A restore or reset is running: both buttons wait. */
  const [busy, setBusy] = useState<'restore' | 'reset' | null>(null)
  const { hash } = useLocation()
  const role = useAccount()?.role
  const canEdit = useCanEditLibrary()

  // Links such as /settings#claude open on that card. The cards above it grow as
  // their data loads, so it is kept in view until the layout settles.
  useEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : null
    if (!target) return
    const scroll = () => target.scrollIntoView({ block: 'start' })
    scroll()
    const observer = new ResizeObserver(scroll)
    observer.observe(document.body)
    const settle = setTimeout(() => observer.disconnect(), 1000)
    return () => {
      clearTimeout(settle)
      observer.disconnect()
    }
  }, [hash])

  const exportData = async () => {
    const backup = await exportBackup()
    downloadFile(`lernzeit-backup-${dateKey()}.json`, JSON.stringify(backup))
    toast(`Backup saved: ${count(backup.cards.length, 'card')}, ${count(backup.sessions.length, 'session')}, ${count(backup.tasks.length, 'task')}`)
  }

  const restoreData = async (file: File) => {
    let parsed: unknown
    try {
      parsed = JSON.parse(await file.text())
    } catch {
      toast('That file is not valid JSON', { tone: 'error' })
      return
    }
    const ok = await confirm({
      title: 'Restore this backup?',
      body: 'This replaces your library on every device with the backup.',
      confirmLabel: 'Replace my data',
      danger: true,
    })
    if (!ok) return
    setBusy('restore')
    try {
      const result = await restoreBackup(parsed)
      toast(`Restored ${count(result.cards, 'card')}, ${count(result.sessions, 'session')} and ${count(result.tasks, 'task')}. Uploading to your other devices…`)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Restore failed', { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const reset = async () => {
    const ok = await confirm({
      title: 'Delete all data?',
      body: 'This deletes your whole library on every device: cards, progress, sessions, stories, tasks and docs. Cloudflare can restore the last 7 days (see docs/cloud.md).',
      confirmLabel: 'Delete everything',
      danger: true,
      requireText: 'reset',
    })
    if (!ok) return
    setBusy('reset')
    try {
      await resetAllData()
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Reset failed', { tone: 'error' })
      setBusy(null)
      return
    }
    window.location.assign('/')
  }

  const toggleReminders = async (on: boolean) => {
    if (on) {
      const result = await requestNotificationPermission()
      setPermission(result)
      if (result !== 'granted') {
        toast(result === 'unsupported' ? 'This browser does not support notifications' : 'Notifications are blocked for this site', { tone: 'error' })
        return
      }
    }
    await updateSettings({ remindersEnabled: on })
  }

  return (
    <>
      <PageHeader title="Settings" subtitle="Goals, decks, timer, audio, your data and your account." />

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          {canEdit && <LevelGroup />}
          <TopicsGroup />
          <DecksGroup />

          <Group title="Focus timer">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Pomodoro focus (minutes)" htmlFor="pomo-focus">
                <Input id="pomo-focus" type="number" inputMode="numeric" min={5} max={120} value={settings.pomodoroFocus} onChange={(e) => void updateSettings({ pomodoroFocus: Math.max(1, Math.min(180, Number(e.target.value) || 25)) })} />
              </Field>
              <Field label="Pomodoro break (minutes)" htmlFor="pomo-break">
                <Input id="pomo-break" type="number" inputMode="numeric" min={1} max={60} value={settings.pomodoroBreak} onChange={(e) => void updateSettings({ pomodoroBreak: Math.max(1, Math.min(60, Number(e.target.value) || 5)) })} />
              </Field>
              <Field label="Sound at the end" htmlFor="end-sound">
                <div className="flex gap-2">
                  <Select id="end-sound" className="flex-1" value={settings.endSound} onChange={(e) => void updateSettings({ endSound: e.target.value as EndSound })}>
                    {(Object.keys(END_SOUND_LABEL) as EndSound[]).map((s) => (
                      <option key={s} value={s}>
                        {END_SOUND_LABEL[s]}
                      </option>
                    ))}
                  </Select>
                  <Button
                    variant="outline"
                    iconOnly
                    aria-label="Play sound"
                    disabled={settings.endSound === 'none'}
                    onClick={() => {
                      unlockAudio()
                      playEndSound(settings.endSound)
                    }}
                  >
                    <Volume2 size={17} strokeWidth={1.8} />
                  </Button>
                </div>
              </Field>
            </div>
            <Switch
              label="Count flashcard reviews as study time"
              description={`Review time goes to the deck's topic, for example ${language.name}.`}
              checked={settings.countReviewTime}
              onChange={(v) => void updateSettings({ countReviewTime: v })}
            />
            <Switch
              label="Count story reading as study time"
              description="Active reading time goes to the story's topic, unless a timer is already running for it."
              checked={settings.countReadingTime}
              onChange={(v) => void updateSettings({ countReadingTime: v })}
            />
            <Switch
              label="Count question practice as study time"
              description={`Active practice time goes to the first deck's topic, for example ${language.name}, unless a timer is already running for it.`}
              checked={settings.countQuestionTime}
              onChange={(v) => void updateSettings({ countQuestionTime: v })}
            />
            <Switch
              label="Count grammar practice as study time"
              description={`Active practice time goes to the first deck's topic, for example ${language.name}, unless a timer is already running for it.`}
              checked={settings.countGrammarTime}
              onChange={(v) => void updateSettings({ countGrammarTime: v })}
            />
          </Group>

          <ClaudeGroup />
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Group id="flashcards-audio" title="Flashcards and audio">
            <VoiceField />
            <Field label={`Speaking speed · ${settings.speechRate.toFixed(2)}×`} htmlFor="rate">
              <input
                id="rate"
                type="range"
                min={0.6}
                max={1.3}
                step={0.05}
                value={settings.speechRate}
                onChange={(e) => void updateSettings({ speechRate: Number(e.target.value) })}
                className="accent-button-dark"
              />
            </Field>
            <Switch label="Play audio when the answer is shown" checked={settings.autoPlayAudio} onChange={(v) => void updateSettings({ autoPlayAudio: v })} />
            <Switch label="Typing mode" description="Type each answer. Small slips such as a missing accent are accepted." checked={settings.typingMode} onChange={(v) => void updateSettings({ typingMode: v })} />
            <Switch label="Listening mode" description={`Hear the ${language.name} and type what you heard.`} checked={settings.listeningMode} onChange={(v) => void updateSettings({ listeningMode: v })} />
          </Group>

          <FeaturesGroup />

          <Group title="Appearance">
            <Segmented<ThemePref>
              label="Theme"
              value={settings.theme}
              onChange={(v) => void updateSettings({ theme: v })}
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
                { value: 'system', label: 'System' },
              ]}
              className="self-start"
            />
          </Group>

          <Group title="Reminders" description={`A notification if a goal is still open at these times, for example “You still have 1:00 h of ${language.name} today”.`}>
            <Switch
              label="Goal reminders"
              description={
                permission === 'denied'
                  ? 'Notifications are blocked. Allow them in the browser site settings.'
                  : permission === 'unsupported'
                    ? 'This browser does not support notifications.'
                    : 'Works while Lernzeit is open or installed and running in the background.'
              }
              checked={settings.remindersEnabled && permission === 'granted'}
              onChange={(v) => void toggleReminders(v)}
              disabled={permission === 'unsupported'}
            />
            {settings.remindersEnabled && permission === 'granted' && (
              <div className="flex flex-col gap-3">
                <ReminderTimes times={settings.reminderTimes} onChange={(t) => void updateSettings({ reminderTimes: t })} />
                <Button size="sm" variant="ghost" className="self-start" icon={<Bell size={15} strokeWidth={1.8} />} onClick={() => void showNotification('Lernzeit', 'Reminders are on. This is how they look.', 'lernzeit-test')}>
                  Send a test
                </Button>
              </div>
            )}
          </Group>

          <Group
            id="tour"
            title="Tour"
            description="A two-minute walk through Lernzeit: each part, and why it helps you remember."
            action={
              <Button size="sm" icon={<Compass size={15} strokeWidth={1.8} />} onClick={() => void queueTour()}>
                Take the tour
              </Button>
            }
          />

          <Group title="Your data" description="Lernzeit works offline and keeps a copy of your library in this browser. Back it up now and then.">
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" icon={<Download size={15} strokeWidth={1.8} />} onClick={() => void exportData()}>
                Export backup
              </Button>
              <Button variant="outline" icon={<HardDriveDownload size={15} strokeWidth={1.8} />} disabled={busy !== null} onClick={() => restoreInput.current?.click()}>
                {busy === 'restore' ? 'Restoring…' : 'Restore backup'}
              </Button>
              <input
                ref={restoreInput}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void restoreData(file)
                  e.target.value = ''
                }}
              />
              {canInstall && !isStandalone() && (
                <Button variant="soft" icon={<Smartphone size={15} strokeWidth={1.8} />} onClick={() => void install()}>
                  Install app
                </Button>
              )}
            </div>
            <StorageInfo />
            <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
              <span className="text-small text-muted">Remove everything and start fresh.</span>
              <Button variant="danger" size="sm" icon={<Trash2 size={15} strokeWidth={1.8} />} disabled={busy !== null} onClick={() => void reset()}>
                {busy === 'reset' ? 'Resetting…' : 'Delete all data'}
              </Button>
            </div>
          </Group>

          <AccountGroup />
          <UsersGroup role={role} />
        </div>
      </div>
    </>
  )
}
