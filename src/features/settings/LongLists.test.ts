// @vitest-environment jsdom
/* The lists Settings loads from the cloud stay short on the page, with all of them in a drawer. */
import 'fake-indexeddb/auto'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PLUGINS } from '@/app/plugins'
import { db } from '@/db/db'
import { listDevices, listUsers } from '@/sync/api'
import { renderPage, type Screen } from '@/test/screen'
import { AccountGroup } from './AccountGroup'
import { FeaturesGroup } from './FeaturesGroup'
import { UsersGroup } from './UsersGroup'

vi.mock('@/sync/api', async (original) => ({ ...(await original<typeof import('@/sync/api')>()), listDevices: vi.fn(), listUsers: vi.fn() }))

let screen: Screen | undefined
beforeEach(() => db.open())
afterEach(() => {
  screen?.unmount()
  screen = undefined
})
const times = (text: string) => screen!.container.textContent!.split(text).length - 1

describe('long lists in Settings', () => {
  it('shows a few signed-in browsers, this one first, and all of them in the drawer', async () => {
    vi.mocked(listDevices).mockResolvedValue(Array.from({ length: 11 }, (_, i) => ({ id: `d${i}`, name: 'Web browser', kind: 'web' as const, createdAt: 1, lastUsedAt: 1, current: i === 8 })))
    screen = await renderPage(createElement(AccountGroup), { viewer: 'normal' })
    await screen.findText('Show all 11 devices')
    expect(times('Last used')).toBe(4)
    expect(times('This browser')).toBeGreaterThan(0)
    expect(screen.controls().filter((name) => name === 'Remove')).toHaveLength(3)
    await screen.click('Show all 11 devices')
    expect(times('Last used')).toBe(4 + 11)
  })

  it('finds a User in the drawer by email', async () => {
    vi.mocked(listUsers).mockResolvedValue(Array.from({ length: 12 }, (_, i) => ({ id: `u${i}`, email: `user${i}@example.com`, role: 'normal' as const, current: false })))
    screen = await renderPage(createElement(UsersGroup, { role: 'admin' }), { viewer: 'admin' })
    await screen.findText('Show all 12 users')
    await screen.click('Show all 12 users')
    await screen.fill('[aria-label="Find a user"]', 'user11')
    await screen.findText('1 of 12 users')
    expect(times('user11@example.com')).toBeGreaterThan(0)
  })

  it('turns a feature off from the drawer', async () => {
    screen = await renderPage(createElement(FeaturesGroup), { viewer: 'normal' })
    const all = `Show all ${PLUGINS.length} features`
    await screen.findText(all)
    await screen.click(all)
    const switches = () => [...screen!.container.querySelectorAll<HTMLButtonElement>('dialog[open] [role="switch"]')]
    expect(switches()).toHaveLength(PLUGINS.length)
    const last = PLUGINS.length - 1
    expect(switches()[last].getAttribute('aria-checked')).toBe('true')
    switches()[last].click()
    await vi.waitFor(() => expect(switches()[last].getAttribute('aria-checked')).toBe('false'))
  })

  it('shows a short list whole, with no drawer to open', async () => {
    vi.mocked(listUsers).mockResolvedValue([{ id: 'u', email: 'only@example.com', role: 'admin', current: true }])
    screen = await renderPage(createElement(UsersGroup, { role: 'admin' }), { viewer: 'admin' })
    await screen.findText('only@example.com')
    expect(screen.container.textContent).not.toContain('Show all')
  })
})
