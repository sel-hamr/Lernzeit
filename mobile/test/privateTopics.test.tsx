/*
 * Private topics on the Android screens, as on the web (src/app/privateTopics.test.ts). A User made
 * a Private topic on another phone; after a sync it shows next to the Library's Topics where a
 * Topic is picked for Study sessions and Goals, and not where a Library item (a story) is attached
 * to a Topic. Making, renaming and deleting a Private topic is open to every signed-in User; a phone
 * with no account offers none, as the web.
 */
import { uniformGoals } from '@lernzeit/core/goals'
import type { Topic } from '@lernzeit/core/types'
import { render } from '@testing-library/react-native'
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import { Alert, type AlertButton } from 'react-native'
import { createPrivateTopic, createTopic } from '../src/data/topics'
import type { Services } from '../src/services'
import { TopicsGroup } from '../src/settings/groups'
import { createLocalLibrary } from '../src/store/library'
import { LocalLibraryProvider } from '../src/store/live'
import { setSyncStatus } from '../src/sync/status'
import { routes } from './routes'
import { nodeSqliteAdapter } from './store/nodeSqlite'
import { createCloud, createPhone, type Phone } from './sync/phone'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

const TODAY = '2026-12-01'

/**
 * The phone of `user` (a Normal user unless an Admin), synced with a cloud whose Library holds the
 * Topic "Deutsch" and where `user` made the Private topic `privateName` on another phone.
 */
async function phoneOf(role: 'admin' | 'normal', privateName: string): Promise<Phone> {
  const cloud = createCloud()
  const admin = createPhone(cloud, { user: { id: 'owner', role: 'admin' } })
  createTopic(admin.library, { name: 'Deutsch', color: 'blue', goals: uniformGoals(30) }, TODAY)
  await admin.engine.syncNow()
  const user = role === 'admin' ? { id: 'owner', role } : { id: 'sam', role }
  const other = createPhone(cloud, { user })
  createPrivateTopic(other.library, { name: privateName, color: 'clay', goals: uniformGoals(20) }, TODAY)
  await other.engine.syncNow()
  const phone = createPhone(cloud, { user })
  await phone.engine.syncNow()
  phone.library.put('kv', { key: 'starterOffer', value: 'done' })
  phone.library.put('kv', { key: 'timeZone', value: 'Europe/Berlin' })
  mockServices = { library: phone.library, account: phone.account, engine: undefined }
  return phone
}

const button = (name: string | RegExp) => screen.queryByRole('button', { name })
const privateNames = (phone: Phone) => phone.library.list<Topic>('privateTopics').map((t) => t.name).sort()

beforeEach(() => setSyncStatus({ state: 'idle' }))
afterEach(() => jest.restoreAllMocks())

describe('picking a Topic for Study sessions and Goals', () => {
  it('the timer offers the Private topic next to the Library Topic', async () => {
    await phoneOf('normal', 'Gym')
    await renderRouter(routes, { initialUrl: '/timer' })
    await fireEvent.press(await screen.findByRole('button', { name: /^Topic: / }))
    expect(await screen.findByRole('button', { name: 'Gym' })).toBeTruthy()
    expect(button('Deutsch')).toBeTruthy()
  })

  it('Settings lists it with the Library Topic, to set its Goal', async () => {
    await phoneOf('normal', 'Gym')
    await renderRouter(routes, { initialUrl: '/settings' })
    expect(await screen.findByRole('button', { name: 'Daily goal for Deutsch' })).toBeTruthy()
    expect(button('Edit Gym')).toBeTruthy()
  })
})

describe('a Private topic holds no Library items', () => {
  it('a story cannot belong to it', async () => {
    await phoneOf('admin', 'Chess')
    await renderRouter(routes, { initialUrl: '/story/edit' })
    await fireEvent.press(await screen.findByRole('button', { name: /^Reading time counts toward: / }))
    expect(await screen.findByRole('button', { name: 'Deutsch' })).toBeTruthy()
    expect(button('Chess')).toBeNull()
  })
})

describe('making, renaming and deleting Private topics', () => {
  it('a Normal user adds one in Settings, and it goes into their Progress, not the Library', async () => {
    const phone = await phoneOf('normal', 'Gym')
    await renderRouter(routes, { initialUrl: '/settings' })
    await fireEvent.press(await screen.findByRole('button', { name: 'New private topic' }))
    expect(button('Add a topic')).toBeNull()
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Piano')
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(privateNames(phone)).toEqual(['Gym', 'Piano']))
    expect(phone.library.list<Topic>('topics').map((t) => t.name)).toEqual(['Deutsch'])
  })

  it('a Normal user renames and deletes their own Private topic', async () => {
    const phone = await phoneOf('normal', 'Gym')
    await renderRouter(routes, { initialUrl: '/settings' })
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit Gym' }))
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Fitness')
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(privateNames(phone)).toEqual(['Fitness']))

    // The phone asks before deleting; the User says Delete.
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => void (buttons as AlertButton[]).find((b) => b.text === 'Delete')?.onPress?.())
    await fireEvent.press(await screen.findByRole('button', { name: 'Edit Fitness' }))
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete topic' }))
    await waitFor(() => expect(privateNames(phone)).toEqual([]))
    expect(phone.library.outbox().every((entry) => entry.tbl !== 'topics')).toBe(true)
  })

  it('an Admin adds Library Topics and Private topics', async () => {
    await phoneOf('admin', 'Chess')
    await renderRouter(routes, { initialUrl: '/settings' })
    expect(await screen.findByRole('button', { name: 'Add a topic' })).toBeTruthy()
    expect(button('New private topic')).toBeTruthy()
  })

  it('a phone with no account offers none, as the web: its Topics are its own already', async () => {
    const library = createLocalLibrary(nodeSqliteAdapter())
    createTopic(library, { name: 'Deutsch', color: 'blue', goals: uniformGoals(30) }, TODAY)
    await render(
      <LocalLibraryProvider library={library}>
        <TopicsGroup />
      </LocalLibraryProvider>,
    )
    expect(await screen.findByRole('button', { name: 'Add a topic' })).toBeTruthy()
    expect(button('New private topic')).toBeNull()
  })
})
