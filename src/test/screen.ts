/*
 * Renders a page of the app in a test, as a browser would: in jsdom (put
 * `// @vitest-environment jsdom` at the top of the test file), on the app's own
 * database (fake-indexeddb), inside the providers the app puts around every page,
 * signed in as an Admin or a Normal user.
 */
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { FeedbackProvider } from '@/components/ui/feedback'
import { UIProvider } from '@/app/ui'
import { LibraryAccessProvider } from '@/app/libraryAccess'
import { LearningLanguageProvider } from '@/app/learningLanguage'
import type { Account } from '@/sync/account'
import type { Role } from '@lernzeit/core/roles'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

/** What jsdom lacks and the pages use: media queries, resize observers, modal dialogs and scrolling. */
function stubBrowser() {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.scrollIntoView ??= function () {}
  // jsdom has one that only reports it is not implemented.
  window.scrollTo = () => {}
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
  }
}

export interface Screen {
  container: HTMLElement
  /** The names of the buttons and links on the page now (their text, or their aria-label). */
  controls(): string[]
  /** Waits until `text` shows on the page. */
  findText(text: string): Promise<void>
  /** Clicks the first button or link named `name`. */
  click(name: string): Promise<void>
  /** Types `value` into the field `selector` finds, as a person would (React hears the input). */
  fill(selector: string, value: string): Promise<void>
  unmount(): void
}

/** Who is looking: an Admin, a Normal user, or nobody signed in (local-only). */
export type Viewer = Role | 'local'

const accountOf = (viewer: Viewer): Account | null => (viewer === 'local' ? null : { email: 'someone@lernzeit.test', merged: true, role: viewer })

/** Renders `page` at `path` (matched by `route`, such as /docs/:docId) as `viewer`. */
export async function renderPage(page: ReactElement, { viewer, path = '/', route = '*' }: { viewer: Viewer; path?: string; route?: string }): Promise<Screen> {
  stubBrowser()
  const container = document.createElement('div')
  document.body.append(container)
  // Inside the router, as in the app, so the editors UIProvider opens can link to pages too.
  const element = createElement(
    LibraryAccessProvider,
    { account: accountOf(viewer) },
    createElement(LearningLanguageProvider, null, createElement(FeedbackProvider, null, createElement(UIProvider, null, page))),
  )
  const router = createMemoryRouter([{ path: route, element }], { initialEntries: [path] })
  const tree = createElement(RouterProvider, { router })
  let root: Root | undefined
  await act(async () => {
    root = createRoot(container)
    root.render(tree)
  })
  // Nothing is there until the providers have read the current Learning language.
  await vi.waitFor(() => {
    if (!container.childElementCount) throw new Error('The page did not open')
  })
  const controls = () => [...container.querySelectorAll<HTMLElement>('button, a, [role="button"]')]
  const nameOf = (el: HTMLElement) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim()
  return {
    container,
    controls() {
      return controls().map(nameOf).filter(Boolean)
    },
    async click(name) {
      const target = controls().find((el) => nameOf(el) === name)
      if (!target) throw new Error(`No control named "${name}"`)
      await act(async () => target.click())
    },
    async fill(selector, value) {
      const field = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)
      if (!field) throw new Error(`No field ${selector}`)
      // React tracks the value it last set, so the change goes through the element's own setter.
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!
      await act(async () => {
        setter.call(field, value)
        field.dispatchEvent(new Event('input', { bubbles: true }))
      })
    },
    async findText(text) {
      await vi.waitFor(() => {
        if (!container.textContent?.includes(text)) throw new Error(`"${text}" is not on the page`)
      })
    },
    unmount() {
      act(() => root?.unmount())
      container.remove()
    },
  }
}
