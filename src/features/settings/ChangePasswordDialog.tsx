import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/form'
import { useFeedback } from '@/components/ui/feedback'
import { failureMessage } from '@/sync/account'
import { changePassword } from '@/sync/api'
import { MIN_PASSWORD_LENGTH, newPasswordProblem } from './password'

/** Changes the signed-in User's own password. This browser stays signed in. */
export function ChangePasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  // Mounted only while open, so every opening starts with empty fields.
  return open ? <OpenChangePasswordDialog onClose={onClose} /> : null
}

function OpenChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const { toast } = useFeedback()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    const problem = newPasswordProblem(next, again)
    if (problem) return setError(problem)
    setSaving(true)
    try {
      await changePassword(current, next)
      toast('Password changed. Your other browsers and phones were signed out.')
      onClose()
    } catch (err) {
      setError(failureMessage(err))
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      locked={saving}
      title="Change password"
      description="Your other browsers and phones are signed out, and so is Claude if it is connected. This browser stays signed in."
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="change-password" disabled={saving || !current || !next || !again}>
            Change password
          </Button>
        </>
      }
    >
      <form id="change-password" className="flex flex-col gap-4" onSubmit={(e) => void save(e)}>
        <Field label="Current password" htmlFor="current-password">
          <Input id="current-password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} autoFocus />
        </Field>
        <Field label="New password" htmlFor="new-password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
          <Input id="new-password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label="New password again" htmlFor="new-password-again" error={error}>
          <Input id="new-password-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  )
}
