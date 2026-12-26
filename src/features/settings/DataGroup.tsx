/*
 * Settings → Your data: export a backup, restore one, delete all data, and reset your own Progress.
 * Restoring and deleting act on the shared Library, so only those who change the Library see them:
 * an Admin, and local-only use (never signed in). Every signed-in User can reset their Progress
 * (GLOSSARY.md); the cloud refuses a Normal user's restore or delete either way (docs/cloud.md).
 */
import { useEffect, useRef, useState } from 'react'
import { Download, HardDriveDownload, RotateCcw, Smartphone, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useFeedback } from '@/components/ui/feedback'
import { downloadFile, exportBackup, resetAllData, resetMyProgress, restoreBackup, restoreWarningFor } from '@/data/io'
import { isStandalone, useInstallPrompt } from '@/lib/install'
import { dateKey } from '@lernzeit/core/time'
import { count } from '@lernzeit/core/text'
import { useAccount } from '@/sync/account'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { Group } from './Group'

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

export function DataGroup() {
  const { toast, confirm } = useFeedback()
  const { canInstall, install } = useInstallPrompt()
  const restoreInput = useRef<HTMLInputElement>(null)
  /** A restore or reset is running: the buttons wait. */
  const [busy, setBusy] = useState<'restore' | 'reset' | 'progress' | null>(null)
  const canEdit = useCanEditLibrary()
  const signedIn = !!useAccount()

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
      toast('That file is not a Lernzeit backup', { tone: 'error' })
      return
    }
    setBusy('restore')
    try {
      const warning = await restoreWarningFor(parsed)
      const ok = await confirm({
        title: 'Restore this backup?',
        body: (
          <>
            {warning && <strong className="mb-3 block font-semibold text-red-ink">{warning}</strong>}
            {signedIn
              ? 'This replaces the shared cards, stories and grammar with the backup, for every user, and your own progress with the one in it. The others keep their progress on the cards the backup has.'
              : 'This replaces everything on every device with the backup.'}
          </>
        ),
        confirmLabel: 'Replace my data',
        danger: true,
      })
      if (!ok) return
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
      body: signedIn
        ? 'This deletes the shared topics, decks, cards, stories, questions, grammar and docs for every user, with everyone’s progress on the cards, and all of your own progress. For 7 days, whoever runs the cloud can still bring it back.'
        : 'This deletes everything on every device: cards, progress, sessions, stories, tasks and docs. For 7 days, whoever runs the cloud can still bring it back.',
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

  const resetProgress = async () => {
    const ok = await confirm({
      title: 'Reset your progress?',
      body: 'This deletes your progress on every device: card ratings, answers, scores, study sessions, goals, tasks and settings. The cards, stories and grammar stay.',
      confirmLabel: 'Reset',
      danger: true,
    })
    if (!ok) return
    setBusy('progress')
    try {
      await resetMyProgress()
      toast('Your progress was reset on every device.')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Reset failed', { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <Group title="Your data" description="Lernzeit works offline and keeps a copy of everything in this browser. Back it up now and then.">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={<Download size={15} strokeWidth={1.8} />} onClick={() => void exportData()}>
          Export backup
        </Button>
        {canEdit && (
          <>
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
          </>
        )}
        {canInstall && !isStandalone() && (
          <Button variant="soft" icon={<Smartphone size={15} strokeWidth={1.8} />} onClick={() => void install()}>
            Install app
          </Button>
        )}
      </div>
      <StorageInfo />
      {signedIn && (
        <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
          <span className="text-small text-muted">Start your own practice over. The cards and stories stay.</span>
          <Button variant="outline" size="sm" icon={<RotateCcw size={15} strokeWidth={1.8} />} disabled={busy !== null} onClick={() => void resetProgress()}>
            {busy === 'progress' ? 'Resetting…' : 'Reset my progress'}
          </Button>
        </div>
      )}
      {canEdit && (
        <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
          <span className="text-small text-muted">Remove everything and start fresh.</span>
          <Button variant="danger" size="sm" icon={<Trash2 size={15} strokeWidth={1.8} />} disabled={busy !== null} onClick={() => void reset()}>
            {busy === 'reset' ? 'Resetting…' : 'Delete all data'}
          </Button>
        </div>
      )}
    </Group>
  )
}
