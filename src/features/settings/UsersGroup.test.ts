import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FeedbackProvider } from '@/components/ui/feedback'
import type { ManagedUser } from '@/sync/api'
import { newPasswordProblem } from './password'
import { UserRows, UsersGroup, removeQuestion } from './UsersGroup'

const users: ManagedUser[] = [
  { id: 'owner', email: 'owner@example.com', role: 'admin', current: true },
  { id: 'sam', email: 'sam@example.com', role: 'normal', current: false },
]

const render = (element: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(FeedbackProvider, null, element))
const noop = () => {}

describe('Settings → Users', () => {
  it('shows only to an Admin', () => {
    expect(render(createElement(UsersGroup, { role: 'admin' }))).toContain('<h2 class="text-section font-semibold">Users</h2>')
    expect(render(createElement(UsersGroup, { role: 'normal' }))).not.toContain('>Users</h2>')
    // Before the role is known (offline, say) it stays hidden too.
    expect(render(createElement(UsersGroup, { role: undefined }))).not.toContain('>Users</h2>')
  })

  it('lists every User with their role, and marks the Admin looking as You', () => {
    const html = renderToStaticMarkup(createElement(UserRows, { users, onRoleChange: noop, onResetPassword: noop, onRemove: noop }))
    expect(html).toContain('owner@example.com')
    expect(html).toContain('sam@example.com')
    expect(html).toMatch(/<select[^>]*aria-label="Role of sam@example.com"/)
    expect(html).toMatch(/aria-label="Role of sam@example.com"[^>]*>.*<option value="normal" selected="">Normal user<\/option>/)
    expect(html).toContain('>You<')
  })

  it('offers Reset password and Remove for other Users, not for yourself', () => {
    const html = renderToStaticMarkup(createElement(UserRows, { users, onRoleChange: noop, onResetPassword: noop, onRemove: noop }))
    expect(html).toContain('aria-label="Remove sam@example.com"')
    expect(html).toContain('aria-label="Reset the password of sam@example.com"')
    expect(html).not.toContain('aria-label="Remove owner@example.com"')
    expect(html).not.toContain('aria-label="Reset the password of owner@example.com"')
    expect(html).not.toContain('aria-label="Role of owner@example.com"')
  })
})

describe('removing a User', () => {
  it('asks first, naming the person and saying their Progress goes', () => {
    const question = removeQuestion(users[1])
    expect(question.title).toBe('Remove sam@example.com?')
    expect(question.body).toContain('sam@example.com is signed out')
    expect(question.body).toContain('Progress is deleted')
    expect(question).toMatchObject({ confirmLabel: 'Remove', danger: true })
  })
})

describe('a new password', () => {
  it('needs 10 characters, typed the same twice', () => {
    expect(newPasswordProblem('123456789')).toBe('The password needs at least 10 characters.')
    expect(newPasswordProblem('long enough 1', 'long enough 2')).toBe('The two new passwords do not match.')
    expect(newPasswordProblem('long enough')).toBeUndefined()
  })
})
