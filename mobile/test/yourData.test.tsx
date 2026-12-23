/*
 * Settings → Your data by role: restoring a backup and deleting all data act on the shared Library,
 * so only an Admin sees them; every User can reset their own Progress, which asks first and clears
 * it on this phone and in the cloud. (The phone always has an account: it opens on sign-in without one.)
 */
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import * as DocumentPicker from 'expo-document-picker'
import { Alert, type AlertButton } from 'react-native'
import type { Role } from '@lernzeit/core/roles'
import type { Api } from '../src/api'
import { createAccountService } from '../src/account'
import { createDeck, quickAddCard } from '../src/cards/data'
import { exportBackup } from '../src/data/backup'
import type { Services } from '../src/services'
import { createLocalLibrary, type LocalLibrary } from '../src/store/library'
import { setSyncStatus } from '../src/sync/status'
import { routes } from './routes'
import { nodeSqliteAdapter } from './store/nodeSqlite'
import { createMemoryFiles } from './sync/memoryFiles'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

/** The text of the file the document picker hands back, as expo-file-system reads it. */
let mockPickedText = ''
jest.mock('expo-file-system', () => ({
  ...jest.requireActual('expo-file-system'),
  File: class {
    text = async () => mockPickedText
  },
}))

/** A phone signed in as `role`, with a deck holding one card, a task and a cloud that answers resets. */
function phoneAs(role: Role): { library: LocalLibrary; api: Api; cardId: string } {
  const library = createLocalLibrary(nodeSqliteAdapter())
  library.setMeta('account', { email: 'a@b.c', role })
  library.put('kv', { key: 'timeZone', value: 'Europe/Berlin' })
  const tokens = { get: async () => 'tok', set: async () => {}, clear: async () => {} }
  const api = {
    login: jest.fn(),
    logout: jest.fn(async () => {}),
    authStatus: jest.fn(async () => ({ signedIn: true, role })),
    reset: jest.fn(async () => ({ at: 5_000 })),
    resetProgress: jest.fn(async () => ({ at: 5_000 })),
  } as unknown as Api
  mockServices = { library, account: createAccountService({ library, api, tokens }), api, engine: undefined }
  const deck = createDeck(library, { name: 'Tiere', language: 'de' })
  const card = quickAddCard(library, { english: 'dog', german: 'der Hund', deckId: deck.id })
  library.put('tasks', { id: 'task1', title: 'Vokabeln', priority: 'medium', status: 'todo', order: 0, createdAt: 1 })
  return { library, api, cardId: card.id }
}

const button = (name: string | RegExp) => screen.queryByRole('button', { name })

/** Answers the next questions by pressing the button named `text`, and records them. */
const answerAlert = (text: string) => jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => void (buttons as AlertButton[]).find((b) => b.text === text)?.onPress?.())

beforeEach(() => setSyncStatus({ state: 'idle' }))
afterEach(() => jest.restoreAllMocks())

describe('Settings → Your data', () => {
  it('offers a Normal user Reset my Progress, and no Restore from a backup or Delete all data', async () => {
    phoneAs('normal')
    await renderRouter(routes, { initialUrl: '/settings' })
    expect(await screen.findByRole('button', { name: 'Reset my Progress' })).toBeTruthy()
    expect(button('Restore from a backup')).toBeNull()
    expect(button('Delete all data')).toBeNull()
  })

  it('offers an Admin Restore from a backup, Delete all data and Reset my Progress', async () => {
    phoneAs('admin')
    await renderRouter(routes, { initialUrl: '/settings' })
    expect(await screen.findByRole('button', { name: 'Reset my Progress' })).toBeTruthy()
    expect(button('Restore from a backup')).toBeTruthy()
    expect(button('Delete all data')).toBeTruthy()
  })
})

describe('Restore from a backup', () => {
  it('says which languages it would delete, with counts, before it does, and Cancel deletes nothing', async () => {
    const { library, api } = phoneAs('admin')
    mockPickedText = JSON.stringify(await exportBackup(library, createMemoryFiles()))
    const french = createDeck(library, { name: 'Mots', language: 'fr' })
    quickAddCard(library, { english: 'house', german: 'maison', deckId: french.id })
    jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///backup.json', name: 'backup.json', lastModified: 1 }] } as DocumentPicker.DocumentPickerResult)
    const asked = answerAlert('Cancel')
    await renderRouter(routes, { initialUrl: '/settings' })
    await fireEvent.press(await screen.findByRole('button', { name: 'Restore from a backup' }))
    await waitFor(() => expect(asked).toHaveBeenCalledWith('Restore this backup?', expect.stringMatching(/^This backup has no French\. 1 French card will be deleted for everyone\.\n\n/), expect.any(Array), expect.anything()))
    expect(api.reset).not.toHaveBeenCalled()
    expect(library.count('cards')).toBe(2)
  })

  it("as an Admin names the backup's cards to the cloud, so every User's Progress on them stays", async () => {
    const { library, api, cardId } = phoneAs('admin')
    mockPickedText = JSON.stringify(await exportBackup(library, createMemoryFiles()))
    jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///backup.json', name: 'backup.json', lastModified: 1 }] } as DocumentPicker.DocumentPickerResult)
    answerAlert('Restore')
    await renderRouter(routes, { initialUrl: '/settings' })
    await fireEvent.press(await screen.findByRole('button', { name: 'Restore from a backup' }))
    expect(await screen.findByText(/^Restored 1 card/)).toBeTruthy()
    expect(api.reset).toHaveBeenCalledWith([cardId])
  })
})

describe('Reset my Progress', () => {
  it('asks first, then clears a Normal user’s Progress on this phone and in the cloud, and keeps the Library', async () => {
    const { library, api, cardId } = phoneAs('normal')
    await renderRouter(routes, { initialUrl: '/settings' })

    const cancel = answerAlert('Cancel')
    await fireEvent.press(await screen.findByRole('button', { name: 'Reset my Progress' }))
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('Reset your Progress?', expect.any(String), expect.any(Array), expect.anything()))
    expect(api.resetProgress).not.toHaveBeenCalled()
    expect(library.count('tasks')).toBe(1)

    answerAlert('Reset')
    await fireEvent.press(screen.getByRole('button', { name: 'Reset my Progress' }))
    expect(await screen.findByText('Your Progress was reset on every device.')).toBeTruthy()
    expect(api.resetProgress).toHaveBeenCalledTimes(1)
    expect(api.reset).not.toHaveBeenCalled()
    expect(library.count('tasks')).toBe(0)
    expect(library.count('reviews')).toBe(0)
    expect(library.get('cards', cardId)).toBeDefined()
    expect(library.count('decks')).toBe(1)
    // Nothing of the old Progress waits to go up again.
    expect(library.outbox().filter((entry) => entry.tbl === 'tasks' || entry.tbl === 'reviews')).toEqual([])
  })
})
