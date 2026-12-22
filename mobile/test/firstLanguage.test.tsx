/*
 * "What do you want to learn?" (docs/languages.md, "The first sign-in") on the phone: who sees it,
 * when, and what a pick does. The phone syncs with the in-memory cloud by the app's own triggers.
 */
import type { SyncChange } from '@lernzeit/core/sync'
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import type { Services } from '../src/services'
import { setSyncStatus } from '../src/sync/status'
import { routes } from './routes'
import { createCloud, createPhone, type Cloud, type Phone } from './sync/phone'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

const QUESTION = 'What do you want to learn?'

let cloud: Cloud
let phone: Phone

/** Starts the app on `p`, syncing. Unlike the app's own engine this one waits, when `held`, until the test lets it go. */
async function start(p: Phone, { url = '/', held = false } = {}) {
  let release = () => {}
  const gate = held ? new Promise<void>((resolve) => (release = resolve)) : Promise.resolve()
  mockServices = { library: p.library, account: p.account, api: p.api, engine: { syncNow: () => gate.then(() => p.engine.syncNow()) } }
  await renderRouter(routes, { initialUrl: url })
  return { release }
}

const change = (tbl: SyncChange['tbl'], id: string, data: object): SyncChange => ({ tbl, id, data: { id, ...data }, updatedAt: 1, deleted: false })
const picked = (p: Phone) => p.library.get<{ value?: unknown }>('kv', 'learningLanguage')?.value
const today = () => screen.findByTestId('page-title')

beforeEach(async () => {
  setSyncStatus({ state: 'idle' })
  cloud = createCloud()
  phone = createPhone(cloud)
  await cloud.push([
    change('topics', 't1', { name: 'German', color: 'sage', archived: false, order: 0, createdAt: 1 }),
    change('decks', 'd1', { name: 'Tiere', topicId: 't1', order: 0, createdAt: 1 }),
    change('cards', 'c1', { deckId: 'd1', type: 'word', english: 'dog', german: 'Hund', tags: [], createdAt: 1 }),
    change('stories', 's1', { title: 'Au parc', text: 'Mon chien joue.', language: 'fr', tags: [], createdAt: 1, updatedAt: 1 }),
  ])
})

it('asks after the first sync with what the Library holds, and a pick opens Today and the walkthrough in that language', async () => {
  const { release } = await start(phone, { url: '/settings', held: true })
  expect(await screen.findByText('Getting your library ready…')).toBeTruthy()
  expect(screen.queryByText(QUESTION)).toBeNull()

  await act(async () => release())
  expect(await screen.findByText(QUESTION)).toBeTruthy()
  expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
    'German: explained in English, 1 card',
    'French: explained in English, 1 story',
    'English: explained in Arabic, No material yet',
  ])
  expect(screen.getByText('You can switch any time.')).toBeTruthy()

  await fireEvent.press(screen.getByRole('button', { name: /^French/ }))
  await today()
  expect(screen).toHavePathname('/')
  expect(picked(phone)).toBe('fr')
  await fireEvent.press(await screen.findByRole('button', { name: 'Next' }))
  expect(await screen.findByText(/^Your French flashcards by deck/)).toBeTruthy()
})

it('does not ask on a second phone once the first has picked', async () => {
  phone.library.put('kv', { key: 'learningLanguage', value: 'en' })
  await phone.engine.syncNow()

  const second = createPhone(cloud)
  const { release } = await start(second, { held: true })
  expect(await screen.findByText('Getting your library ready…')).toBeTruthy()
  await act(async () => release())
  await today()
  expect(screen.queryByText(QUESTION)).toBeNull()
  expect(picked(second)).toBe('en')
})

it('goes away by itself when another device picks', async () => {
  await start(phone)
  expect(await screen.findByText(QUESTION)).toBeTruthy()
  await act(async () => {
    await cloud.push([{ tbl: 'kv', id: 'learningLanguage', data: { key: 'learningLanguage', value: 'de' }, updatedAt: 2, deleted: false }])
    await phone.engine.syncNow()
  })
  await today()
})

it('does not ask a User who has studied, whose Progress is still in the cloud', async () => {
  await cloud.push([change('reviewLogs', 'l1', { reviewId: 'c1:enToDe', cardId: 'c1', deckId: 'd1', direction: 'enToDe', rating: 3, reviewedAt: 1, day: '2026-12-01' })])
  await start(phone)
  await today()
  expect(screen.queryByText(QUESTION)).toBeNull()
  expect(picked(phone)).toBeUndefined()
})

it('opens at once, where asked, for a User who studied here, without the cloud', async () => {
  phone.library.put('sessions', { id: 's1', topicId: 't1', start: 1, end: 60_001, minutes: 1, date: '2026-12-01', source: 'timer' })
  await start(phone, { url: '/settings', held: true })
  expect(await screen.findByRole('button', { name: 'Export a backup' })).toBeTruthy()
})

it('opens the app offline and leaves whoever is in it alone; the next start asks', async () => {
  cloud.server.offline = true
  await start(phone)
  await today()
  cloud.server.offline = false
  await act(async () => void (await phone.engine.syncNow()))
  await waitFor(() => expect(phone.library.count('cards')).toBe(1))
  expect(screen.queryByText(QUESTION)).toBeNull()
  await screen.unmount()

  // A start after an earlier sync asks only once this start has synced too.
  setSyncStatus({ state: 'idle' })
  jest.advanceTimersByTime(1000)
  const { release } = await start(phone, { held: true })
  expect(await screen.findByText('Getting your library ready…')).toBeTruthy()
  await act(async () => release())
  expect(await screen.findByText(QUESTION)).toBeTruthy()
})

it('waits after a sign-in too, whatever the sync before it ended in', async () => {
  const signedOut = createPhone(cloud, { token: null })
  setSyncStatus({ state: 'offline' })
  const { release } = await start(signedOut, { held: true })
  await act(async () => void (await signedOut.account.signIn(cloud.server.email, cloud.server.password)))
  expect(await screen.findByText('Getting your library ready…')).toBeTruthy()
  await act(async () => release())
  expect(await screen.findByText(QUESTION)).toBeTruthy()
})
