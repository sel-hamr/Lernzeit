import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CircleAlert } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { failureMessage, removeBrowserData, unsyncedHere, type OtherAccountError } from '@/sync/account'
import { removalWarning } from '@/sync/owner'

/**
 * Under the sign-in fields when this browser still holds another User's data: says whose, and offers
 * to remove it, after a confirmation that says what would be lost. For data an older app kept no name
 * for, the person can also say it is theirs.
 */
export function OtherAccountNotice({ refused, busy, onMine, onRemoved }: { refused: OtherAccountError; busy: boolean; onMine: () => void; onRemoved: () => void }) {
  const [asking, setAsking] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string>()
  const unsynced = useLiveQuery(() => unsyncedHere(), [])
  const { owner } = refused

  const remove = async () => {
    setRemoving(true)
    setError(undefined)
    try {
      await removeBrowserData()
      onRemoved()
    } catch (err) {
      setError(failureMessage(err))
      setRemoving(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-row border border-line bg-soft p-3.5 text-small text-ink-2">
      <div role="alert" className="flex items-start gap-2">
        <CircleAlert size={16} strokeWidth={1.8} aria-hidden className="mt-0.5 shrink-0 text-red-ink" />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-medium break-words text-ink">{refused.message}</p>
          <p>{owner ? 'If that is you, sign in with that email. If not, remove their data first.' : 'If it is yours, keep it and sign in. If not, remove it first.'}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {!owner && (
          <Button className="h-10!" disabled={busy} onClick={onMine}>
            It’s mine, sign in
          </Button>
        )}
        <Button className="h-10!" disabled={busy} onClick={() => setAsking(true)}>
          Remove the data…
        </Button>
      </div>
      <Dialog
        open={asking}
        locked={removing}
        onClose={() => {
          if (!removing) setAsking(false)
        }}
        size="sm"
        title="Remove the data from this browser?"
        footer={
          <>
            <Button variant="ghost" className="h-10!" disabled={removing} onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button variant="danger" className="h-10!" disabled={removing || unsynced === undefined} onClick={() => void remove()}>
              {removing ? 'Removing…' : 'Remove data'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2 text-body text-ink-2">
          {owner && <p>It belongs to {owner}.</p>}
          {unsynced !== undefined && <p>{removalWarning(unsynced)}</p>}
          {error && (
            <p role="alert" className="text-red-ink">
              {error}
            </p>
          )}
        </div>
      </Dialog>
    </div>
  )
}
