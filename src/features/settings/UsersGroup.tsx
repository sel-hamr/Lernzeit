import { useEffect, useState, type FormEvent } from 'react'
import clsx from 'clsx'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { LongList } from '@/components/ui/LongList'
import { Chip } from '@/components/ui/primitives'
import { Field, Input, Select } from '@/components/ui/form'
import { useFeedback } from '@/components/ui/feedback'
import { failureMessage } from '@/sync/account'
import type { Role } from '@lernzeit/core/roles'
import { addUser, listUsers, removeUser, resetUserPassword, setUserRole, type ManagedUser } from '@/sync/api'
import { Group } from './Group'
import { newPasswordProblem } from './password'

export const USERS_ID = 'users'

const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', normal: 'Normal user' }

/** What Remove asks first. It names the person, since removing them cannot be undone. */
// eslint-disable-next-line react-refresh/only-export-components
export function removeQuestion(user: ManagedUser) {
  return {
    title: `Remove ${user.email}?`,
    body: `${user.email} is signed out on every browser, phone and connected app, and all of their progress is deleted: ratings, answers, study sessions, goals and tasks. This cannot be undone.`,
    confirmLabel: 'Remove',
    danger: true,
  }
}

/** Settings → Users, for Admins only: who can sign in, and adding, changing and removing them. */
export function UsersGroup({ role }: { role: Role | undefined }) {
  return role === 'admin' ? <ManageUsers /> : null
}

function ManageUsers() {
  const { toast, confirm } = useFeedback()
  const [users, setUsers] = useState<ManagedUser[]>()
  const [error, setError] = useState<string>()
  // Bumped to load the list again.
  const [version, setVersion] = useState(0)
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState<ManagedUser | null>(null)
  const reload = () => setVersion((v) => v + 1)

  useEffect(() => {
    let current = true
    listUsers().then(
      (list) => {
        if (!current) return
        setUsers(list)
        setError(undefined)
      },
      (err: unknown) => current && setError(failureMessage(err)),
    )
    return () => {
      current = false
    }
  }, [version])

  const changeRole = async (user: ManagedUser, role: Role) => {
    try {
      await setUserRole(user.id, role)
      toast(`${user.email} is now ${role === 'admin' ? 'an Admin' : 'a Normal user'}, from their next sync`)
    } catch (err) {
      toast(failureMessage(err), { tone: 'error' })
    }
    reload()
  }

  const remove = async (user: ManagedUser) => {
    if (!(await confirm(removeQuestion(user)))) return
    try {
      await removeUser(user.id)
      toast(`${user.email} was removed`)
    } catch (err) {
      toast(failureMessage(err), { tone: 'error' })
    }
    reload()
  }

  return (
    <Group
      id={USERS_ID}
      title="Users"
      description="Everyone who can sign in here. Admins change the shared cards, stories and grammar, and manage users. Normal users study them. Each has their own progress."
      action={
        <Button size="sm" icon={<Plus size={15} strokeWidth={1.8} />} onClick={() => setAdding(true)}>
          Add user
        </Button>
      }
    >
      {error && <p className="text-small text-muted">Users could not be loaded. {error}</p>}
      {users && (
        <LongList items={users} title="Users" noun="user" labelOf={(user) => user.email}>
          {(list) => <UserRows users={list} onRoleChange={(user, role) => void changeRole(user, role)} onResetPassword={setResetting} onRemove={(user) => void remove(user)} />}
        </LongList>
      )}
      {adding && (
        <AddUserDialog
          onClose={() => setAdding(false)}
          onAdded={(user) => {
            setAdding(false)
            toast(`${user.email} can sign in now`)
            reload()
          }}
        />
      )}
      {resetting && <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />}
    </Group>
  )
}

/** One row per User. Your own row has no controls: your password is under Account. */
export function UserRows({
  users,
  onRoleChange,
  onResetPassword,
  onRemove,
}: {
  users: ManagedUser[]
  onRoleChange: (user: ManagedUser, role: Role) => void
  onResetPassword: (user: ManagedUser) => void
  onRemove: (user: ManagedUser) => void
}) {
  return (
    <div className="@container flex flex-col">
      {users.map((user) => (
        <div key={user.id} className="flex flex-wrap items-center gap-2 border-t border-line py-3 first:border-t-0">
          {/* Where it is narrow, as in the drawer, the email has a line of its own, above the controls. */}
          <span className={clsx('flex min-w-0 items-center gap-2 truncate text-body', user.current ? 'flex-1' : 'basis-full @xl:flex-1')}>
            {user.email}
            {user.current && <Chip tone="sage">You</Chip>}
          </span>
          {user.current ? (
            <span className="text-small text-muted">{ROLE_LABEL[user.role]}</span>
          ) : (
            <>
              <Select aria-label={`Role of ${user.email}`} value={user.role} onChange={(e) => onRoleChange(user, e.target.value as Role)} className="min-w-0 flex-[1_1_128px] @xl:w-40 @xl:flex-none">
                {(Object.keys(ROLE_LABEL) as Role[]).map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABEL[role]}
                  </option>
                ))}
              </Select>
              <Button size="sm" variant="ghost" aria-label={`Reset the password of ${user.email}`} onClick={() => onResetPassword(user)}>
                Reset password
              </Button>
              <Button size="sm" variant="ghost" aria-label={`Remove ${user.email}`} onClick={() => onRemove(user)}>
                Remove
              </Button>
            </>
          )}
        </div>
      ))}
    </div>
  )
}

const PASSWORD_HINT = 'Tell them this password. They can change it under Settings → Account.'

function AddUserDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (user: ManagedUser) => void }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('normal')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    const problem = newPasswordProblem(password)
    if (problem) return setError(problem)
    setSaving(true)
    try {
      onAdded(await addUser({ email: email.trim(), role, password }))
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
      title="Add a user"
      description="They sign in with this email and password, on the web or on their phone."
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="add-user" disabled={saving || !email.trim() || !password}>
            Add user
          </Button>
        </>
      }
    >
      <form id="add-user" className="flex flex-col gap-4" onSubmit={(e) => void save(e)}>
        <Field label="Email" htmlFor="add-user-email">
          <Input id="add-user-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </Field>
        <Field label="Role" htmlFor="add-user-role">
          <Select id="add-user-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="First password" htmlFor="add-user-password" hint={PASSWORD_HINT} error={error}>
          <Input id="add-user-password" type="text" autoComplete="off" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  )
}

function ResetPasswordDialog({ user, onClose }: { user: ManagedUser; onClose: () => void }) {
  const { toast } = useFeedback()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    const problem = newPasswordProblem(password)
    if (problem) return setError(problem)
    setSaving(true)
    try {
      await resetUserPassword(user.id, password)
      toast(`New password set. ${user.email} was signed out everywhere.`)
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
      title={`Reset the password of ${user.email}`}
      description="They are signed out on every browser, phone and connected app, and sign in again with the new password."
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="reset-password" disabled={saving || !password}>
            Set password
          </Button>
        </>
      }
    >
      <form id="reset-password" onSubmit={(e) => void save(e)}>
        <Field label="New password" htmlFor="reset-password-input" hint={PASSWORD_HINT} error={error}>
          <Input id="reset-password-input" type="text" autoComplete="off" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </Field>
      </form>
    </Dialog>
  )
}
