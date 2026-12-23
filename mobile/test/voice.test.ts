/*
 * speak(): each Learning language is read by a phone voice of its own, never by another language's,
 * and expo-speech gets the bare language code and a voice id, since it drops tags such as "fr-FR".
 * Also what the Thorsten voice left on a phone is deleted.
 */
import type * as SpeechModule from '../src/speech'
import type * as RemoveModule from '../src/removeThorsten'
import type { LocalLibrary } from '../src/store/library'

// expo-file-system as a set of URIs: enough for the folders Thorsten left.
const mockDisk = new Map<string, string>()
jest.mock('expo-file-system', () => {
  const join = (parts: unknown[]) => parts.map((part) => (typeof part === 'string' ? part : (part as { uri: string }).uri)).join('/')
  class Directory {
    uri: string
    constructor(...parts: unknown[]) {
      this.uri = join(parts)
    }
    get exists() {
      return [...mockDisk.keys()].some((k) => k.startsWith(`${this.uri}/`))
    }
    delete() {
      for (const k of [...mockDisk.keys()]) if (k.startsWith(`${this.uri}/`)) mockDisk.delete(k)
    }
  }
  return { Directory, Paths: { document: { uri: 'file:///data/files' }, cache: { uri: 'file:///data/cache' } } }
})

const PHONE = [
  { identifier: 'de-de-x-deb-network', name: 'de-de-x-deb-network', language: 'de-DE', quality: 'Default' },
  { identifier: 'de-de-x-nfh-local', name: 'de-de-x-nfh-local', language: 'de-DE', quality: 'Default' },
  { identifier: 'en-gb-x-gba-local', name: 'en-gb-x-gba-local', language: 'en-GB', quality: 'Default' },
  { identifier: 'en-us-x-sfg-local', name: 'en-us-x-sfg-local', language: 'en-US', quality: 'Default' },
  { identifier: 'en-GB-language', name: 'en-GB-language', language: 'en-GB', quality: 'Default' },
]

let Speech: { speak: jest.Mock; stop: jest.Mock; getAvailableVoicesAsync: jest.Mock }
let speech: typeof SpeechModule
let removal: typeof RemoveModule

const flush = () => new Promise((r) => setTimeout(r, 0))

// Fresh modules per test: the voice list is kept in module state.
/* eslint-disable @typescript-eslint/no-require-imports */
beforeEach(() => {
  jest.resetModules()
  mockDisk.clear()
  Speech = require('expo-speech')
  Speech.getAvailableVoicesAsync.mockResolvedValue(PHONE)
  speech = require('../src/speech')
  removal = require('../src/removeThorsten')
})
/* eslint-enable @typescript-eslint/no-require-imports */

describe('speak', () => {
  it('passes the bare language code and a voice of that language, never a tag such as de-DE', async () => {
    expect(await speech.speak('der Hund', { language: 'de', rate: 0.9 })).toBe(true)
    expect(Speech.speak).toHaveBeenCalledWith('der Hund', expect.objectContaining({ language: 'de', voice: 'de-de-x-nfh-local', rate: 0.9 }))
  })

  it("picks the phone's default voice of the language, and one that needs no internet before one that does", async () => {
    Speech.getAvailableVoicesAsync.mockResolvedValue([...PHONE, { identifier: 'de-DE-language', name: 'de-DE-language', language: 'de-DE', quality: 'Default' }])
    await speech.speak('der Hund', { language: 'de', rate: 1 })
    expect(Speech.speak).toHaveBeenLastCalledWith('der Hund', expect.objectContaining({ voice: 'de-DE-language' }))
  })

  it('reads English with an American voice unless another one is chosen', async () => {
    await speech.speak('the dog', { language: 'en', rate: 1 })
    expect(Speech.speak).toHaveBeenLastCalledWith('the dog', expect.objectContaining({ language: 'en', voice: 'en-us-x-sfg-local' }))
    await speech.speak('the dog', { language: 'en', voice: 'en-gb-x-gba-local', rate: 1 })
    expect(Speech.speak).toHaveBeenLastCalledWith('the dog', expect.objectContaining({ voice: 'en-gb-x-gba-local' }))
  })

  it("never reads a language with another language's voice", async () => {
    expect(await speech.speak('le chien', { language: 'fr', voice: 'de-de-x-nfh-local', rate: 1 })).toBe(false)
    expect(Speech.speak).not.toHaveBeenCalled()
  })

  it('asks for the voices again before saying there is none, for a voice installed since', async () => {
    await speech.speak('der Hund', { language: 'de', rate: 1 })
    Speech.getAvailableVoicesAsync.mockResolvedValue([...PHONE, { identifier: 'fr-fr-x-frc-local', name: 'fr-fr-x-frc-local', language: 'fr-FR', quality: 'Default' }])
    expect(await speech.speak('le chien', { language: 'fr', rate: 1 })).toBe(true)
    expect(Speech.speak).toHaveBeenLastCalledWith('le chien', expect.objectContaining({ language: 'fr', voice: 'fr-fr-x-frc-local' }))
  })

  it('never starts speech that waited for the voices after a stop', async () => {
    void speech.speak('eins', { language: 'de', rate: 1 })
    speech.stopSpeaking()
    await flush()
    expect(Speech.speak).not.toHaveBeenCalled()
  })

  it('does not report a missing voice for speech stopped while the voices loaded', async () => {
    const said = speech.speak('le chien', { language: 'fr', voice: 'de-de-x-nfh-local', rate: 1 })
    speech.stopSpeaking()
    expect(await said).toBe(true)
  })

  it('reads the voices chosen in Settings, one per language', () => {
    expect(speech.sayOptions({ voices: { fr: 'fr-fr-x-frc-local' }, speechRate: 0.8 }, 'fr')).toEqual({ language: 'fr', voice: 'fr-fr-x-frc-local', rate: 0.8 })
    expect(speech.sayOptions({ voices: { fr: 'fr-fr-x-frc-local' }, speechRate: 0.8 }, 'de')).toEqual({ language: 'de', voice: undefined, rate: 0.8 })
  })
})

describe('removeThorsten', () => {
  it('deletes its model, clips and settings, and its phone voice becomes the German one', () => {
    mockDisk.set('file:///data/files/voices/vits-piper-de_DE-thorsten-medium/tokens.txt', 'tokens')
    mockDisk.set('file:///data/files/voices/vits-piper-de_DE-thorsten-medium.ready', 'yes')
    mockDisk.set('file:///data/cache/voice-clips/abc.wav', 'wav')
    mockDisk.set('file:///data/files/lernzeit.db', 'db')
    const rows = new Map<string, unknown>([['deviceSettings', { key: 'deviceSettings', value: { voiceEngine: 'thorsten', voiceURI: 'de-de-x-nfh-local', theme: 'dark' } }]])
    const library = {
      get: (_tbl: string, id: string) => rows.get(id),
      put: (_tbl: string, row: { key: string }) => rows.set(row.key, row),
      write: (fn: () => void) => fn(),
    } as unknown as LocalLibrary
    removal.removeThorsten(library)
    expect([...mockDisk.keys()]).toEqual(['file:///data/files/lernzeit.db'])
    expect(rows.get('deviceSettings')).toEqual({ key: 'deviceSettings', value: { voices: { de: 'de-de-x-nfh-local' }, theme: 'dark' } })
  })
})
