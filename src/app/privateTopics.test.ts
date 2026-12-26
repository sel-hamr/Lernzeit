// @vitest-environment jsdom
/*
 * Private topics on the web screens. Sam, a Normal user, made a Private topic on another browser;
 * after a sync it shows next to the Library's Topics wherever a Topic is picked for Study sessions,
 * Goals and Tasks, and in none of the pickers that attach a Library item (a Deck, a story) to a
 * Topic. Making, renaming and deleting a Private topic is open to every signed-in User.
 */
import 'fake-indexeddb/auto'
import { act, createElement, type ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, LernzeitDB } from '@/db/db'
import { uniformGoals } from '@lernzeit/core/goals'
import { signedIn } from '@/test/cloud'
import { createTestServer, type TestServer } from '@/test/syncServer'
import { renderPage, type Screen, type Viewer } from '@/test/screen'
import { createPrivateTopic, createTopic } from '@/data/topics'
import { setFetch } from '@/sync/api'
import { syncNow } from '@/sync/engine'
import { TimerPage } from '@/features/timer/TimerPage'
import { LogTimeDialog } from '@/features/today/LogTimeDialog'
import { TaskEditorDialog } from '@/features/board/TaskEditor'
import { DeckDialog } from '@/features/flashcards/DeckDialog'
import { StoryEditorDialog } from '@/features/stories/StoryEditor'
import SettingsPage from '@/features/settings/SettingsPage'

let server: TestServer
let other: LernzeitDB
let screen: Screen | undefined
let counter = 0

/** Syncs this browser (`db`) as `user`. */
async function syncHere(user: 'owner' | 'sam') {
  server.signInAs(user, user === 'owner' ? 'admin' : 'normal')
  await signedIn(db)
  await syncNow(db)
}

beforeEach(async () => {
  server = createTestServer()
  setFetch(server.fetch)
  await db.open()
  // The Admin's browser puts a Topic in the Library; Sam's other browser makes a Private topic.
  const admin = new LernzeitDB(`pickers-admin-${counter}`)
  other = new LernzeitDB(`pickers-sam-${counter++}`)
  await createTopic({ name: 'Deutsch', color: 'blue', goals: uniformGoals(30) }, admin)
  server.signInAs('owner', 'admin')
  await signedIn(admin)
  await syncNow(admin)
  await admin.delete()
  await createPrivateTopic({ name: 'Gym', color: 'clay', goals: uniformGoals(20) }, other)
  server.signInAs('sam', 'normal')
  await signedIn(other)
  await syncNow(other)
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  setFetch()
  await other.delete()
  await Promise.all(db.tables.map((table) => table.clear()))
})

const show = async (page: ReactElement, viewer: Viewer) => {
  screen = await renderPage(page, { viewer })
  return screen
}

/** The names a picker labelled `label` offers. */
function options(page: Screen, label: string): string[] {
  const forId = [...page.container.ownerDocument.querySelectorAll('label')].find((el) => el.textContent?.trim() === label)?.htmlFor
  const select = forId ? page.container.ownerDocument.getElementById(forId) : null
  if (!(select instanceof HTMLSelectElement)) throw new Error(`No picker labelled "${label}"`)
  return [...select.options].map((option) => option.textContent?.trim() ?? '')
}

const noop = () => {}

describe('picking a Topic for Study sessions, Goals and Tasks', () => {
  beforeEach(() => syncHere('sam'))

  it('the timer offers the Private topic next to the Library Topic', async () => {
    const page = await show(createElement(TimerPage), 'normal')
    await page.findText('Deutsch')
    await vi.waitFor(() => expect(options(page, 'Topic')).toEqual(['Deutsch', 'Gym']))
  })

  it('logging time offers it', async () => {
    const page = await show(createElement(LogTimeDialog, { request: {}, onClose: noop }), 'normal')
    await vi.waitFor(() => expect(options(page, 'Topic')).toEqual(['Deutsch', 'Gym']))
  })

  it('a task offers it', async () => {
    const page = await show(createElement(TaskEditorDialog, { request: {}, onClose: noop }), 'normal')
    await vi.waitFor(() => expect(options(page, 'Topic')).toEqual(expect.arrayContaining(['Deutsch', 'Gym'])))
  })

  it('Settings lists it with the Library Topic, to set its Goal', async () => {
    const page = await show(createElement(SettingsPage), 'normal')
    await page.findText('Gym')
    expect(page.controls().some((name) => name.startsWith('Deutsch'))).toBe(true)
    expect(page.controls().some((name) => name.startsWith('Gym'))).toBe(true)
  })
})

describe('a Private topic holds no Library items', () => {
  // An Admin's own Private topic, made on another browser of theirs.
  beforeEach(async () => {
    await createPrivateTopic({ name: 'Chess', color: 'stone', goals: uniformGoals(15) }, other)
    server.signInAs('owner', 'admin')
    await syncNow(other)
    await syncHere('owner')
  })

  it('a Deck cannot count toward it', async () => {
    const page = await show(createElement(DeckDialog, { deckId: null, open: true, onClose: noop }), 'admin')
    await page.findText('Deutsch')
    expect(options(page, 'Review time counts toward')).not.toContain('Chess')
    expect(options(page, 'Review time counts toward')).toContain('Deutsch')
  })

  it('a story cannot belong to it', async () => {
    const page = await show(createElement(StoryEditorDialog, { open: true, onClose: noop }), 'admin')
    await vi.waitFor(() => expect(options(page, 'Reading time counts toward')).toContain('Deutsch'))
    expect(options(page, 'Reading time counts toward')).not.toContain('Chess')
  })
})

describe('making, renaming and deleting Private topics', () => {
  it('a Normal user adds one in Settings, and it goes into their Progress, not the Library', async () => {
    await syncHere('sam')
    const page = await show(createElement(SettingsPage), 'normal')
    await page.findText('Deutsch')
    expect(page.controls()).not.toContain('Add topic')
    await page.click('New private topic')
    await page.fill('#topic-name', 'Piano')
    await page.click('Add private topic')
    await vi.waitFor(async () => expect((await db.privateTopics.toArray()).map((t) => t.name).sort()).toEqual(['Gym', 'Piano']))
    expect((await db.topics.toArray()).map((t) => t.name)).toEqual(['Deutsch'])
  })

  it('a Normal user renames and deletes their own Private topic, and a Library Topic still opens to its Goal only', async () => {
    await syncHere('sam')
    const page = await show(createElement(SettingsPage), 'normal')
    await page.findText('Gym')
    await page.click(page.controls().find((name) => name.startsWith('Gym'))!)
    await page.fill('#topic-name', 'Fitness')
    await page.click('Save')
    await vi.waitFor(async () => expect((await db.privateTopics.toArray()).map((t) => t.name)).toEqual(['Fitness']))

    await page.findText('Fitness')
    await page.click(page.controls().find((name) => name.startsWith('Fitness'))!)
    expect(page.controls()).toContain('Delete topic')
    await page.click('Delete topic')
    // The confirmation asks again, with a button of the same name.
    await page.findText('Delete “Fitness”?')
    const confirmButton = [...page.container.querySelectorAll('button')].filter((el) => el.textContent?.trim() === 'Delete topic').at(-1)!
    await act(async () => confirmButton.click())
    await vi.waitFor(async () => expect(await db.privateTopics.count()).toBe(0))

    await page.click(page.controls().find((name) => name.startsWith('Deutsch'))!)
    await page.findText('Every day')
    expect(page.container.querySelector('#topic-name')).toBeNull()
  })

  it('an Admin adds Library Topics and Private topics', async () => {
    await syncHere('owner')
    const page = await show(createElement(SettingsPage), 'admin')
    await page.findText('Deutsch')
    expect(page.controls()).toEqual(expect.arrayContaining(['Add topic', 'New private topic']))
    await page.click('New private topic')
    await page.fill('#topic-name', 'Chess')
    await page.click('Add private topic')
    await vi.waitFor(async () => expect((await db.privateTopics.toArray()).map((t) => t.name)).toEqual(['Chess']))
    expect((await db.topics.toArray()).map((t) => t.name)).toEqual(['Deutsch'])
  })

  it('local-only use has no Private topics to make: its Topics are its own already', async () => {
    const page = await show(createElement(SettingsPage), 'local')
    await page.findText('Settings')
    expect(page.controls()).toContain('Add topic')
    expect(page.controls()).not.toContain('New private topic')
  })
})
