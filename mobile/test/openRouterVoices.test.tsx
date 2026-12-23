/*
 * OpenRouter voices on Android (docs/android-voice.md): which languages the cloud offers, their audio
 * saved on the phone under a file name with its voice, and the phone voice whenever the cloud
 * cannot read. The cloud is a fake client; OpenRouter is never called.
 */
import { render } from '@testing-library/react-native'
import { fireEvent, screen, waitFor } from 'expo-router/testing-library'
import * as Speech from 'expo-speech'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import type { OpenRouterVoices } from '@lernzeit/core/openRouterVoices'
import { ApiError, OfflineError, SignedOutError } from '../src/api'
import { readSettings, saveSettings } from '../src/data/settings'
import { clipFileName, connectOpenRouter, offeredVoices, openRouterClip, type ClipFiles } from '../src/openRouterVoices'
import { AudioGroup } from '../src/settings/groups'
import { speak, stopSpeaking } from '../src/speech'
import { createLocalLibrary, type LocalLibrary } from '../src/store/library'
import { LocalLibraryProvider } from '../src/store/live'
import { nodeSqliteAdapter } from './store/nodeSqlite'

type MockStatus = { didJustFinish: boolean; error: string | null }
type MockEmit = (status: MockStatus) => void
const mockPlayers: { uri: string; rate?: number; played: boolean; emit: MockEmit }[] = []
jest.mock('expo-audio', () => ({
  createAudioPlayer: (uri: string) => {
    const player = {
      uri,
      rate: undefined as number | undefined,
      played: false,
      emit: (() => {}) as MockEmit,
      shouldCorrectPitch: false,
      setPlaybackRate(rate: number) {
        player.rate = rate
      },
      addListener: (_event: string, listener: (status: MockStatus) => void) => {
        player.emit = listener
        return { remove: () => (player.emit = () => {}) }
      },
      play() {
        player.played = true
      },
      pause() {},
      remove() {},
    }
    mockPlayers.push(player)
    return player
  },
}))

const KLAUS = { model: 'microsoft/mai-voice-2.1-flash', voice: 'de-DE-Klaus:MAI-Voice-2.1-Flash' }
const SOLEIL = { model: 'microsoft/mai-voice-2.1-flash', voice: 'fr-FR-Soleil:MAI-Voice-2.1-Flash' }
const MP3 = new Uint8Array([0x49, 0x44, 0x33, 4])

let library: LocalLibrary
let disk: Map<string, Uint8Array>
let files: ClipFiles
let voices: jest.Mock
let speech: jest.Mock

function connect({ signedIn = true, offered = { de: KLAUS, fr: SOLEIL } as OpenRouterVoices } = {}) {
  library = createLocalLibrary(nodeSqliteAdapter())
  if (signedIn) library.setMeta('account', { email: 'a@b.c' })
  disk = new Map()
  files = {
    find: (name) => (disk.has(name) ? `file:///cache/speech-clips/${name}` : undefined),
    save: async (name, bytes) => {
      disk.set(name, bytes)
      return `file:///cache/speech-clips/${name}`
    },
  }
  voices = jest.fn(async () => ({ voices: offered }))
  speech = jest.fn(async () => ({ bytes: MP3.buffer.slice(0), type: 'audio/mpeg' }))
  connectOpenRouter({ api: { openRouterVoices: voices, openRouterSpeech: speech }, library, files })
}

beforeEach(() => {
  mockPlayers.length = 0
  jest.mocked(Speech.speak).mockClear()
  connect()
})

afterAll(() => connectOpenRouter())

describe('offeredVoices', () => {
  it('asks the cloud once a session, and keeps its answer for offline', async () => {
    expect(await offeredVoices()).toEqual({ de: KLAUS, fr: SOLEIL })
    await offeredVoices()
    expect(voices).toHaveBeenCalledTimes(1)
    voices.mockRejectedValue(new OfflineError())
    expect(await offeredVoices(true)).toEqual({ de: KLAUS, fr: SOLEIL })
  })

  it('offers nothing without an account on the phone, and asks nothing', async () => {
    connect({ signedIn: false })
    expect(await offeredVoices()).toEqual({})
    expect(voices).not.toHaveBeenCalled()
  })

  it('offers nothing once signed out', async () => {
    await offeredVoices()
    voices.mockRejectedValue(new SignedOutError())
    expect(await offeredVoices(true)).toEqual({})
  })
})

describe('openRouterClip', () => {
  it('asks the cloud once and saves the audio on the phone, in a file named after its voice', async () => {
    const uri = await openRouterClip(' der Hund ', 'de', 'library')
    expect(speech).toHaveBeenCalledWith('de', 'der Hund', 'library')
    expect([...disk.keys()]).toEqual([clipFileName('openrouter/microsoft/mai-voice-2.1-flash/de-DE-Klaus:MAI-Voice-2.1-Flash/de', 'der Hund')])
    expect([...disk.keys()][0]).toMatch(/^openrouter_microsoft_mai-voice-2\.1-flash_de-DE-Klaus_MAI-Voice-2\.1-Flash_de_\w+\.mp3$/)
    expect(uri).toBe(`file:///cache/speech-clips/${[...disk.keys()][0]}`)
    await openRouterClip('der Hund', 'de', 'library')
    expect(speech).toHaveBeenCalledTimes(1)
  })

  it('makes a word spelled the same in two languages twice', async () => {
    await openRouterClip('Restaurant', 'de', 'library')
    await openRouterClip('Restaurant', 'fr', 'library')
    expect(speech).toHaveBeenCalledTimes(2)
    expect(disk.size).toBe(2)
  })

  it("tells the cloud a Sentence's audio is not the Library's", async () => {
    await openRouterClip('Ich gehe nach Hause.', 'de', 'sentence')
    expect(speech).toHaveBeenCalledWith('de', 'Ich gehe nach Hause.', 'sentence')
  })

  it('is none when the language has no OpenRouter voice, or the cloud cannot make it', async () => {
    expect(await openRouterClip('the dog', 'en', 'library')).toBeUndefined()
    speech.mockRejectedValueOnce(new ApiError(429, 'used up'))
    expect(await openRouterClip('der Hund', 'de', 'library')).toBeUndefined()
    speech.mockRejectedValueOnce(new OfflineError())
    expect(await openRouterClip('der Hund', 'de', 'library')).toBeUndefined()
    expect(disk.size).toBe(0)
  })
})

describe('speak with an OpenRouter voice', () => {
  afterEach(() => stopSpeaking())

  it('plays the audio at the speed from Settings, and the phone voice says nothing', async () => {
    expect(await speak('der Hund', { language: 'de', voice: 'openrouter', rate: 0.8 })).toBe(true)
    expect(mockPlayers.map((p) => [p.played, p.rate])).toEqual([[true, 0.8]])
    expect(Speech.speak).not.toHaveBeenCalled()
  })

  it('goes on to the next text when the clip ends', async () => {
    const onDone = jest.fn()
    await speak('der Hund', { language: 'de', voice: 'openrouter', rate: 1, onDone })
    mockPlayers[0]!.emit({ didJustFinish: true, error: null })
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('reads with the phone voice when the clip fails while playing, so a story goes on', async () => {
    const onDone = jest.fn()
    await speak('der Hund', { language: 'de', voice: 'openrouter', rate: 1, onDone })
    mockPlayers[0]!.emit({ didJustFinish: false, error: 'Source error' })
    await waitFor(() => expect(Speech.speak).toHaveBeenCalledWith('der Hund', expect.objectContaining({ language: 'de', voice: 'de-de-x-local', onDone })))
  })

  it('reads with the phone voice when the cloud cannot make the audio', async () => {
    speech.mockRejectedValue(new ApiError(502, 'OpenRouter could not read the text.'))
    expect(await speak('der Hund', { language: 'de', voice: 'openrouter', rate: 1 })).toBe(true)
    expect(mockPlayers).toEqual([])
    expect(Speech.speak).toHaveBeenCalledWith('der Hund', expect.objectContaining({ language: 'de', voice: 'de-de-x-local' }))
  })

  it('reads with the phone voice when OpenRouter has no voice for the language', async () => {
    await speak('the dog', { language: 'en', voice: 'openrouter', rate: 1 })
    expect(speech).not.toHaveBeenCalled()
    expect(Speech.speak).toHaveBeenCalledWith('the dog', expect.objectContaining({ language: 'en' }))
  })
})

describe('Settings → Audio with OpenRouter', () => {
  async function openAudio() {
    await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <LocalLibraryProvider library={library}>
          <AudioGroup />
        </LocalLibraryProvider>
      </SafeAreaProvider>,
    )
  }

  it('offers the OpenRouter voice of each language it reads, and says that text is sent to OpenRouter', async () => {
    await openAudio()
    expect(await screen.findByText(/sends the text it reads to OpenRouter/)).toBeTruthy()
    await fireEvent.press(await screen.findByRole('button', { name: 'German voice: Automatic' }))
    await fireEvent.press(await screen.findByRole('button', { name: 'OpenRouter · Klaus' }))
    await waitFor(() => expect(readSettings(library).voices).toEqual({ de: 'openrouter' }))
    expect(await screen.findByRole('button', { name: 'German voice: OpenRouter · Klaus' })).toBeTruthy()
  })

  it('offers no OpenRouter voice, and says nothing of it, when the cloud offers none', async () => {
    connect({ offered: {} })
    await openAudio()
    await fireEvent.press(await screen.findByRole('button', { name: 'German voice: Automatic' }))
    expect(screen.queryByRole('button', { name: /OpenRouter/ })).toBeNull()
    expect(screen.queryByText(/OpenRouter/)).toBeNull()
  })

  it('still shows OpenRouter while it stays chosen but is no longer offered, as the web pickers do', async () => {
    connect({ offered: {} })
    saveSettings(library, { voices: { de: 'openrouter' } })
    await openAudio()
    expect(await screen.findByRole('button', { name: 'German voice: OpenRouter' })).toBeTruthy()
  })
})
