/*
 * OpenRouter voices on the web: which languages the cloud offers, their audio saved on this device
 * under a name with its voice, and the browser voice whenever the cloud cannot read. The cloud is a
 * fake `fetch`; OpenRouter is never called.
 */
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LernzeitDB } from '@/db/db'
import { signedIn } from '@/test/cloud'

const KLAUS = { model: 'microsoft/mai-voice-2.1-flash', voice: 'de-DE-Klaus:MAI-Voice-2.1-Flash' }
const SOLEIL = { model: 'microsoft/mai-voice-2.1-flash', voice: 'fr-FR-Soleil:MAI-Voice-2.1-Flash' }
const MP3 = new Uint8Array([0x49, 0x44, 0x33, 4])

type Mod = typeof import('./openRouterVoices')
type Voice = typeof import('./voice')
let mod: Mod
let voice: Voice
let api: typeof import('@/sync/api')
let database: LernzeitDB
let requests: { path: string; body?: unknown }[]
let answer: (path: string) => Response | Promise<Response>
let counter = 0

const cloud = (path: string) =>
  path === '/api/voices' ? Response.json({ voices: { de: KLAUS, fr: SOLEIL } }) : new Response(MP3, { headers: { 'Content-Type': 'audio/mpeg' } })

beforeEach(async () => {
  vi.resetModules()
  requests = []
  answer = cloud
  database = await signedIn(new LernzeitDB(`voices-${counter++}`))
  api = await import('@/sync/api')
  api.setFetch(async (input, init) => {
    const path = String(input)
    requests.push({ path, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    return answer(path)
  })
  mod = await import('./openRouterVoices')
})

afterEach(() => {
  api.setFetch()
  vi.unstubAllGlobals()
})

describe('offeredVoices', () => {
  it("asks the cloud once a page load, and keeps its answer for offline", async () => {
    expect(await mod.offeredVoices(false, database)).toEqual({ de: KLAUS, fr: SOLEIL })
    await mod.offeredVoices(false, database)
    expect(requests).toHaveLength(1)
    answer = () => Promise.reject(new TypeError('offline'))
    expect(await mod.offeredVoices(true, database)).toEqual({ de: KLAUS, fr: SOLEIL })
  })

  it('offers nothing without a cloud account here, and asks nothing', async () => {
    await database.meta.delete('account')
    expect(await mod.offeredVoices(true, database)).toEqual({})
    expect(requests).toEqual([])
  })

  it('offers nothing once signed out', async () => {
    await mod.offeredVoices(false, database)
    answer = () => Response.json({ error: 'Signed out' }, { status: 401 })
    expect(await mod.offeredVoices(true, database)).toEqual({})
  })
})

describe('openRouterClip', () => {
  it('asks the cloud once and saves the audio on this device, under a name with its voice', async () => {
    const clip = await mod.openRouterClip(' der Hund ', 'de', 'library', database)
    expect(new Uint8Array(await clip!.arrayBuffer())).toEqual(MP3)
    expect(requests.at(-1)).toEqual({ path: '/api/voices/speech', body: { language: 'de', text: 'der Hund', library: true } })
    expect((await database.clips.toArray()).map((c) => c.key)).toEqual(['openrouter/microsoft/mai-voice-2.1-flash/de-DE-Klaus:MAI-Voice-2.1-Flash/de:der Hund'])
    await mod.openRouterClip('der Hund', 'de', 'library', database)
    expect(requests.filter((r) => r.path === '/api/voices/speech')).toHaveLength(1)
  })

  it("tells the cloud not to keep a Sentence's audio", async () => {
    await mod.openRouterClip('Ich gehe nach Hause.', 'de', 'sentence', database)
    expect(requests.at(-1)?.body).toEqual({ language: 'de', text: 'Ich gehe nach Hause.', library: false })
  })

  it('makes a word spelled the same in two languages twice', async () => {
    await mod.openRouterClip('Restaurant', 'de', 'library', database)
    await mod.openRouterClip('Restaurant', 'fr', 'library', database)
    expect(requests.filter((r) => r.path === '/api/voices/speech').map((r) => (r.body as { language: string }).language)).toEqual(['de', 'fr'])
    expect(await database.clips.count()).toBe(2)
  })

  it('plays saved audio offline', async () => {
    await mod.openRouterClip('der Hund', 'de', 'library', database)
    answer = () => Promise.reject(new TypeError('offline'))
    vi.resetModules()
    const reloaded: Mod = await import('./openRouterVoices')
    ;(await import('@/sync/api')).setFetch(() => Promise.reject(new TypeError('offline')))
    expect(await reloaded.openRouterClip('der Hund', 'de', 'library', database)).toBeDefined()
  })

  it('is none when the language has no OpenRouter voice, or the cloud cannot make it', async () => {
    expect(await mod.openRouterClip('the dog', 'en', 'library', database)).toBeUndefined()
    answer = (path) => (path === '/api/voices' ? cloud(path) : Response.json({ error: 'used up' }, { status: 429 }))
    expect(await mod.openRouterClip('der Hund', 'de', 'library', database)).toBeUndefined()
    answer = (path) => (path === '/api/voices' ? cloud(path) : Promise.reject(new TypeError('offline')))
    expect(await mod.openRouterClip('die Katze', 'de', 'library', database)).toBeUndefined()
    expect(await database.clips.count()).toBe(0)
  })
})

describe('speak with an OpenRouter voice', () => {
  let played: { src: string; playbackRate: number }[]
  let spoken: string[]
  let refuse: boolean

  beforeEach(async () => {
    played = []
    spoken = []
    refuse = false
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => [{ name: 'Katja', lang: 'de-DE', voiceURI: 'Katja', localService: true }],
      cancel: () => {},
      speak: (u: { text: string }) => spoken.push(u.text),
      addEventListener: () => {},
      removeEventListener: () => {},
    })
    vi.stubGlobal('SpeechSynthesisUtterance', class {
      constructor(public text: string) {}
    })
    vi.stubGlobal('Audio', class {
      playbackRate = 1
      preservesPitch = false
      constructor(public src: string) {}
      play() {
        if (refuse) return Promise.reject(new DOMException('The element has no supported sources.', 'NotSupportedError'))
        played.push(this)
        return Promise.resolve()
      }
      pause() {}
    })
    // speak reads the app's own database.
    const { db } = await import('@/db/db')
    await signedIn(db)
    await db.clips.clear()
    voice = await import('./voice')
  })

  it('plays the audio at the speed from Settings, and the browser voice says nothing', async () => {
    expect(await voice.speak('der Hund', { language: 'de', voiceURI: 'openrouter', rate: 0.8 })).toBe(true)
    expect(played.map((a) => a.playbackRate)).toEqual([0.8])
    expect(spoken).toEqual([])
  })

  it('reads with the browser voice when the cloud cannot make the audio', async () => {
    answer = (path) => (path === '/api/voices' ? cloud(path) : Response.json({ error: 'OpenRouter could not read the text.' }, { status: 502 }))
    expect(await voice.speak('der Hund', { language: 'de', voiceURI: 'openrouter' })).toBe(true)
    expect(played).toEqual([])
    expect(spoken).toEqual(['der Hund'])
  })

  it('reads with the browser voice when the browser will not play the audio', async () => {
    refuse = true
    expect(await voice.speak('der Hund', { language: 'de', voiceURI: 'openrouter' })).toBe(true)
    expect(played).toEqual([])
    expect(spoken).toEqual(['der Hund'])
  })

  it('reads with the browser voice when OpenRouter has no voice for the language', async () => {
    expect(await voice.speak('the dog', { language: 'en', voiceURI: 'openrouter' })).toBe(false)
    expect(requests.some((r) => r.path === '/api/voices/speech')).toBe(false)
  })
})
