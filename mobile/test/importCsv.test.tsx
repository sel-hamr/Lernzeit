/*
 * Import cards from a CSV file on Android: the file is in the current Learning language, and the
 * screen and its template say so. A file for another language imports nothing, and a row that does
 * not fit is listed with its line and the reason.
 */
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library'
import * as DocumentPicker from 'expo-document-picker'
import * as Sharing from 'expo-sharing'
import type { Card } from '@lernzeit/core/types'
import { createAccountService } from '../src/account'
import { createDeck } from '../src/cards/data'
import type { Services } from '../src/services'
import { createLocalLibrary, type LocalLibrary } from '../src/store/library'
import { setSyncStatus } from '../src/sync/status'
import { routes } from './routes'
import { nodeSqliteAdapter } from './store/nodeSqlite'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

/** The text of the file the document picker hands back, and the last file the screen wrote. */
let mockPickedText = ''
let mockWritten: { name: string; text: string } | undefined
jest.mock('expo-file-system', () => ({
  ...jest.requireActual('expo-file-system'),
  File: class {
    name: string
    uri: string
    exists = false
    constructor(...parts: unknown[]) {
      this.name = String(parts[parts.length - 1])
      this.uri = parts.join('/')
    }
    text = async () => mockPickedText
    create() {}
    write(text: string) {
      mockWritten = { name: this.name, text }
    }
  },
}))

/** An Admin's phone learning French, with one French deck. */
function frenchPhone(): LocalLibrary {
  const library = createLocalLibrary(nodeSqliteAdapter())
  library.setMeta('account', { email: 'a@b.c', role: 'admin' })
  library.put('kv', { key: 'timeZone', value: 'Europe/Berlin' })
  library.put('kv', { key: 'learningLanguage', value: 'fr' })
  const tokens = { get: async () => 'tok', set: async () => {}, clear: async () => {} }
  const api = { login: jest.fn(), logout: jest.fn(async () => {}), authStatus: jest.fn(async () => ({ signedIn: true, role: 'admin' as const })) }
  mockServices = { library, account: createAccountService({ library, api, tokens }), engine: undefined }
  createDeck(library, { name: 'Mots', language: 'fr' })
  return library
}

const pickFile = (text: string) => {
  mockPickedText = text
  jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///cards.csv', name: 'cards.csv', lastModified: 1 }] } as DocumentPicker.DocumentPickerResult)
}

beforeEach(() => setSyncStatus({ state: 'idle' }))

describe('Import cards from a CSV', () => {
  it('names the current Learning language, and its template is in it', async () => {
    frenchPhone()
    await renderRouter(routes, { initialUrl: '/import-csv' })
    expect(await screen.findByText('Import French cards')).toBeTruthy()
    expect(screen.getByText(/^Columns: french, english, kind, gender/)).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Share the template' }))
    expect(mockWritten?.name).toBe('lernzeit-french-template.csv')
    expect(mockWritten?.text).toMatch(/^french,english,kind,gender,plural,feminine,example_fr,example_en,tags,deck,emoji\nle chien,dog,/)
    expect(Sharing.shareAsync).toHaveBeenCalled()
  })

  it('names tense columns only for a language whose verbs have them', async () => {
    const library = frenchPhone()
    await renderRouter(routes, { initialUrl: '/import-csv' })
    expect(await screen.findByText(/\(also type, verb_forms, present, perfect, past, future\)/)).toBeTruthy()
    library.put('kv', { key: 'learningLanguage', value: 'en' })
    await renderRouter(routes, { initialUrl: '/import-csv' })
    expect(await screen.findByText(/\(also type, verb_forms\)\. Only english and arabic are needed\./)).toBeTruthy()
  })

  it('imports nothing from a file for another language, and says which one to switch to', async () => {
    const library = frenchPhone()
    pickFile('english,german\ndog,Hund\n')
    await renderRouter(routes, { initialUrl: '/import-csv' })
    await fireEvent.press(await screen.findByRole('button', { name: 'Choose a CSV file' }))
    expect(await screen.findByText('This file has German cards. Switch to German to import it.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Import / })).toBeNull()
    expect(library.count('cards')).toBe(0)
  })

  it('skips a row that does not fit, with its line and the reason, and imports the rest', async () => {
    const library = frenchPhone()
    pickFile('french,english,gender\nla pomme,apple,f\nchien,dog,m\n')
    await renderRouter(routes, { initialUrl: '/import-csv' })
    await fireEvent.press(await screen.findByRole('button', { name: 'Choose a CSV file' }))
    expect(await screen.findByText('Line 3: Write the article in the word: la pomme, l’école.')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Import 1 card' }))
    expect(await screen.findByText('Imported 1 card.')).toBeTruthy()
    expect(library.list<Card>('cards')).toEqual([expect.objectContaining({ german: 'la pomme', nounGender: 'f', partOfSpeech: 'noun' })])
  })
})
