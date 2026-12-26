// @vitest-environment jsdom
/*
 * What each address shows to a signed-out visitor, a User and the installed app. It renders the whole
 * app at a real address, loaded again for each test, as the router reads the address when it starts. It
 * waits for what shows instead of using act: the app keeps working in the background.
 */
import 'fake-indexeddb/auto'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestServer, type TestServer } from '@/test/syncServer'

const laptopLoads = vi.hoisted(() => ({ count: 0 }))
vi.mock('@/features/welcome/laptop', () => {
  laptopLoads.count++
  return { createLaptop: () => undefined }
})

// Loading the whole app again takes a few seconds on a busy computer.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const LANDING = 'What could you say in German'
const SIGN_IN = 'Sign in to carry on learning.'

let root: Root | undefined
let container: HTMLElement
let server: TestServer
let standalone: boolean
/** Every text the page showed, to catch a page that shows for a moment only. */
let seen: string[]

const db = async () => (await import('@/db/db')).db

async function open(path: string) {
  window.history.replaceState(null, '', path)
  const { setFetch } = await import('@/sync/api')
  setFetch(server.fetch)
  const { App } = await import('./App')
  container = document.createElement('div')
  document.body.append(container)
  new MutationObserver(() => seen.push(container.textContent ?? '')).observe(container, { childList: true, subtree: true, characterData: true })
  root = createRoot(container)
  root.render(createElement(App))
}

/** This browser has signed in and merged before, and its User picked a language. */
async function signedInBefore() {
  const { meta, kv } = await db()
  await meta.bulkPut([{ key: 'account', value: { email: server.email, role: 'admin' } }, { key: 'merged', value: true }])
  await kv.put({ key: 'learningLanguage', value: 'de' })
}

const findText = (text: string) =>
  vi.waitFor(() => {
    if (!container.textContent?.includes(text)) throw new Error(`"${text}" is not on the page: ${container.textContent?.slice(0, 200)}`)
  }, 30_000)
const appOpens = () =>
  vi.waitFor(() => {
    if (!container.querySelector('nav a[href="/settings"], a[href="/settings"]')) throw new Error('The app did not open')
  }, 30_000)
const address = () => window.location.pathname
const linksTo = (href: string) => [...container.querySelectorAll<HTMLAnchorElement>(`a[href="${href}"]`)]

async function signIn() {
  const type = (selector: string, value: string) => {
    const field = container.querySelector<HTMLInputElement>(selector)!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
  type('#login-email', server.email)
  type('#login-password', server.password)
  container.querySelector<HTMLButtonElement>('button[type="submit"]')!.click()
}

beforeEach(async () => {
  vi.resetModules()
  laptopLoads.count = 0
  standalone = false
  seen = []
  server = createTestServer()
  window.matchMedia = ((query: string) => ({
    matches: standalone && query === '(display-mode: standalone)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
  window.scrollTo = () => {}
  Element.prototype.scrollIntoView = () => {}
  HTMLCanvasElement.prototype.getContext = () => null
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load: async () => [] } })
  const Observer = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
  await (await db()).open()
})

afterEach(async () => {
  root?.unmount()
  root = undefined
  container.remove()
  const { setSyncStatus } = await import('@/sync/status')
  setSyncStatus({ state: 'idle' })
  const database = await db()
  await Promise.all(database.tables.map((table) => table.clear()))
  database.close()
})

describe('signed out', () => {
  it('shows the landing page at /, and its Log in leads to the sign-in page', async () => {
    await open('/')
    await findText(LANDING)
    expect(container.querySelector('#login-email')).toBeNull()
    const login = linksTo('/login')
    expect(login.length).toBeGreaterThan(1)
    login[0].click()
    await findText(SIGN_IN)
    expect(address()).toBe('/login')
  })

  it('links the landing page only to the sign-in page and to its own parts', async () => {
    await open('/')
    await findText(LANDING)
    for (const link of container.querySelectorAll('a')) {
      const href = link.getAttribute('href')!
      if (href !== '/login') expect(container.querySelector(`[id="${href.slice(1)}"]`), href).not.toBeNull()
    }
  })

  it('shows the sign-in page at /login, with a way back to the landing page', async () => {
    await open('/login')
    await findText(SIGN_IN)
    linksTo('/welcome')[0].click()
    await findText(LANDING)
  })

  it('shows the sign-in page at a deep link and keeps its address', async () => {
    await open('/stories/x?from=mail')
    await findText(SIGN_IN)
    expect(address() + window.location.search).toBe('/stories/x?from=mail')
    expect(seen.join()).not.toContain(LANDING)
    expect(laptopLoads.count).toBe(0)
  })

  it('goes straight to the sign-in page in the installed app', async () => {
    standalone = true
    await open('/')
    await findText(SIGN_IN)
    expect(seen.join()).not.toContain(LANDING)
  })

  it('explains at / that the session ended, instead of showing the landing page', async () => {
    await signedInBefore()
    server.signOut()
    await open('/')
    await findText('Your session has ended.')
    expect(seen.join()).not.toContain(LANDING)
  })
})

describe('signing in', () => {
  it('from /login ends on Today', async () => {
    await (await db()).kv.put({ key: 'learningLanguage', value: 'de' })
    await open('/login')
    await findText(SIGN_IN)
    await signIn()
    await appOpens()
    expect(address()).toBe('/')
    expect(seen.join()).not.toContain(LANDING)
  })

  it('at a deep link stays there', async () => {
    await (await db()).kv.put({ key: 'learningLanguage', value: 'de' })
    await open('/history')
    await findText(SIGN_IN)
    await signIn()
    await appOpens()
    expect(address()).toBe('/history')
  })

  it('given up while the library loads goes back to the sign-in page, not the landing page', async () => {
    await (await db()).meta.put({ key: 'account', value: { email: server.email, role: 'admin' } })
    server.offline = true
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true
    }
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false
    }
    await open('/')
    await findText('Back to sign-in')
    const back = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Back to sign-in')!
    back.click()
    await findText(SIGN_IN)
    expect(address()).toBe('/login')
  })
})

describe('signed in', () => {
  it.each([[true], [false]])('opens Today at / with no landing or sign-in page before it (offline: %s)', async (offline) => {
    server.offline = offline
    await signedInBefore()
    await open('/')
    await appOpens()
    expect(address()).toBe('/')
    expect(seen.join()).not.toContain(LANDING)
    expect(seen.join()).not.toContain(SIGN_IN)
    expect(laptopLoads.count).toBe(0)
  })

  it('goes from /login to Today', async () => {
    await signedInBefore()
    await open('/login')
    await appOpens()
    expect(address()).toBe('/')
    expect(seen.join()).not.toContain(SIGN_IN)
  })

  it('still opens the landing page at /welcome', async () => {
    await signedInBefore()
    await open('/welcome')
    await findText(LANDING)
  })
})
