/*
 * The Thorsten voice and speak(): which voice speaks, clips made once per text and speed, and a
 * download that leaves either a working voice or nothing.
 */
import type * as SpeechModule from '../src/speech'
import type * as ThorstenModule from '../src/voice/thorsten'

// expo-file-system as a set of URIs: enough for the voice's files and marks.
const mockDisk = new Map<string, string>()
jest.mock('expo-file-system', () => {
  const join = (parts: unknown[]) => parts.map((part) => (typeof part === 'string' ? part : (part as { uri: string }).uri)).join('/')
  class Entry {
    uri: string
    constructor(...parts: unknown[]) {
      this.uri = join(parts)
    }
    get exists() {
      return [...mockDisk.keys()].some((k) => k === this.uri || k.startsWith(`${this.uri}/`))
    }
    delete() {
      for (const k of [...mockDisk.keys()]) if (k === this.uri || k.startsWith(`${this.uri}/`)) mockDisk.delete(k)
    }
  }
  class File extends Entry {
    size = 1
    modificationTime = 0
    write(text: string) {
      mockDisk.set(this.uri, text)
    }
    static downloadFileAsync = jest.fn(async (_url: string, to: { uri: string }) => {
      mockDisk.set(to.uri, 'archive')
      return to
    })
  }
  class Directory extends Entry {
    create() {}
    list() {
      return []
    }
  }
  return { File, Directory, Paths: { document: { uri: 'file:///data/files' }, cache: { uri: 'file:///data/cache' } } }
})

const MODEL = 'file:///data/files/voices/vits-piper-de_DE-thorsten-medium'
const READY = 'file:///data/files/voices/vits-piper-de_DE-thorsten-medium.ready'

let Speech: { speak: jest.Mock; stop: jest.Mock }
let tts: { createTTS: jest.Mock; saveAudioToFile: jest.Mock }
let extraction: { extractArchive: jest.Mock }
let audio: { createAudioPlayer: jest.Mock }
let generateSpeech: jest.Mock
let speech: typeof SpeechModule
let thorsten: typeof ThorstenModule

const flush = () => new Promise((r) => setTimeout(r, 0))

// Fresh modules per test: the voice keeps its status and loaded engine in module state.
/* eslint-disable @typescript-eslint/no-require-imports */
beforeEach(() => {
  jest.resetModules()
  mockDisk.clear()
  Speech = require('expo-speech')
  tts = require('react-native-sherpa-onnx/tts')
  extraction = require('react-native-sherpa-onnx/extraction')
  audio = require('expo-audio')
  generateSpeech = jest.fn(async () => ({ samples: [0, 0.1], sampleRate: 22050 }))
  tts.createTTS.mockImplementation(async () => ({ generateSpeech, destroy: jest.fn(async () => {}) }))
  // Saving a clip writes its file, as the native code does.
  tts.saveAudioToFile.mockImplementation(async (_audio: unknown, path: string) => {
    mockDisk.set(`file://${path}`, 'wav')
    return path
  })
  extraction.extractArchive.mockImplementation(async () => {
    mockDisk.set(`${MODEL}/tokens.txt`, 'tokens')
    mockDisk.set(`${MODEL}/de_DE-thorsten-medium.onnx`, 'model')
    return { success: true }
  })
  speech = require('../src/speech')
  thorsten = require('../src/voice/thorsten')
})
/* eslint-enable @typescript-eslint/no-require-imports */

function downloaded() {
  mockDisk.set(READY, 'yes')
  mockDisk.set(`${MODEL}/tokens.txt`, 'tokens')
}

describe('speak', () => {
  it('uses the phone voice when the phone voice is chosen', () => {
    downloaded()
    speech.speak('der Hund', { engine: 'browser', voice: 'de-x', rate: 0.9 })
    expect(Speech.speak).toHaveBeenCalledWith('der Hund', expect.objectContaining({ language: 'de-DE', rate: 0.9, voice: 'de-x' }))
    expect(tts.createTTS).not.toHaveBeenCalled()
  })

  it('uses the phone voice while Thorsten is not downloaded', () => {
    speech.speak('der Hund', { engine: 'thorsten', rate: 1 })
    expect(Speech.speak).toHaveBeenCalled()
    expect(tts.createTTS).not.toHaveBeenCalled()
  })

  it('makes a Thorsten clip once per text and speed, and plays it', async () => {
    downloaded()
    speech.speak('der Hund', { engine: 'thorsten', rate: 0.95 })
    await flush()
    expect(tts.createTTS).toHaveBeenCalledWith(expect.objectContaining({ modelPath: { type: 'file', path: '/data/files/voices/vits-piper-de_DE-thorsten-medium' }, modelType: 'vits' }))
    expect(generateSpeech).toHaveBeenCalledWith('der Hund', { sid: 0, speed: 0.95 })
    expect(audio.createAudioPlayer).toHaveBeenCalledTimes(1)
    expect(audio.createAudioPlayer.mock.calls[0][0]).toMatch(/^file:\/\/\/data\/cache\/voice-clips\/\w+\.wav$/)
    expect(Speech.speak).not.toHaveBeenCalled()

    speech.speak('der Hund', { engine: 'thorsten', rate: 0.95 })
    await flush()
    expect(generateSpeech).toHaveBeenCalledTimes(1)
    expect(audio.createAudioPlayer).toHaveBeenCalledTimes(2)

    speech.speak('der Hund', { engine: 'thorsten', rate: 1.2 })
    await flush()
    expect(generateSpeech).toHaveBeenCalledTimes(2)
  })

  it('says when a clip has played to the end', async () => {
    downloaded()
    const onDone = jest.fn()
    speech.speak('Guten Tag', { engine: 'thorsten', rate: 1, onDone })
    await flush()
    const player = audio.createAudioPlayer.mock.results[0]!.value
    const [, listener] = player.addListener.mock.calls[0]
    listener({ didJustFinish: false })
    expect(onDone).not.toHaveBeenCalled()
    listener({ didJustFinish: true })
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('never plays a clip that arrives after a newer speak or a stop', async () => {
    downloaded()
    speech.speak('eins', { engine: 'thorsten', rate: 1 })
    speech.stopSpeaking()
    await flush()
    expect(audio.createAudioPlayer).not.toHaveBeenCalled()
  })

  it('falls back to the phone voice when Thorsten fails', async () => {
    downloaded()
    generateSpeech.mockRejectedValue(new Error('broken'))
    speech.speak('der Hund', { engine: 'thorsten', rate: 1 })
    await flush()
    expect(Speech.speak).toHaveBeenCalledWith('der Hund', expect.objectContaining({ language: 'de-DE' }))
  })
})

describe('the Thorsten download', () => {
  it('downloads, unpacks and checks the voice, then marks it ready', async () => {
    expect(thorsten.thorstenStatus()).toEqual({ state: 'none' })
    expect(await thorsten.downloadThorsten()).toBe(true)
    expect(extraction.extractArchive).toHaveBeenCalledWith(
      expect.objectContaining({ archivePath: '/data/cache/vits-piper-de_DE-thorsten-medium.tar.bz2', format: 'tar.bz2' }),
      '/data/files/voices',
      expect.anything(),
    )
    expect(generateSpeech).toHaveBeenCalledWith('Hallo', { sid: 0, speed: 1 })
    expect(thorsten.thorstenStatus()).toEqual({ state: 'ready' })
    expect(mockDisk.has(READY)).toBe(true)
    expect(mockDisk.has('file:///data/cache/vits-piper-de_DE-thorsten-medium.tar.bz2')).toBe(false)
  })

  it('leaves nothing behind when the model does not load', async () => {
    tts.createTTS.mockRejectedValue(new Error('TTS initialization failed'))
    expect(await thorsten.downloadThorsten()).toBe(false)
    expect(thorsten.thorstenStatus()).toEqual({ state: 'error', message: 'TTS initialization failed' })
    expect([...mockDisk.keys()]).toEqual([])
  })

  it('removes the voice and its clips', async () => {
    downloaded()
    mockDisk.set('file:///data/cache/voice-clips/abc.wav', 'wav')
    await thorsten.removeThorsten()
    expect([...mockDisk.keys()]).toEqual([])
    expect(thorsten.thorstenStatus()).toEqual({ state: 'none' })
  })
})
