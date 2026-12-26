/*
 * OpenRouter voices (worker/src/voices.ts). OpenRouter is never called: `fetch` is replaced, and the
 * Worker's app gets the environment variables the owner would set.
 */
import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { app } from '../src/index.ts'
import type { Env } from '../src/env.ts'
import { OPENROUTER_SPEECH_URL } from '../src/voices.ts'
import { removeUser } from '../src/users.ts'
import { PASSWORD, clearSyncData, deviceToken, login, seedOwner, seedUser } from './helpers.ts'

const SET: Partial<Env> = {
  OPENROUTER_API_KEY: 'sk-or-test',
  OPENROUTER_MODEL: 'microsoft/mai-voice-2.1-flash',
  OPENROUTER_VOICE_DE: 'de-DE-Klaus:MAI-Voice-2.1-Flash',
  OPENROUTER_VOICE_FR: 'fr-FR-Soleil:MAI-Voice-2.1-Flash',
}
const MP3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 1, 2, 3])

let token: string
type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
let openRouter: ReturnType<typeof vi.fn<Fetch>>

beforeEach(async () => {
  await seedOwner()
  await clearSyncData()
  await env.DB.prepare('DELETE FROM speech_usage').run()
  token = await deviceToken()
  openRouter = vi.fn<Fetch>(async () => new Response(MP3, { headers: { 'Content-Type': 'audio/mpeg' } }))
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (String(input instanceof Request ? input.url : input) !== OPENROUTER_SPEECH_URL) throw new Error(`unexpected fetch of ${String(input)}`)
    return openRouter(input, init)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function call(path: string, init: RequestInit = {}, vars: Partial<Env> = SET, bearer = token): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${bearer}`)
  return Promise.resolve(app.fetch(new Request(`https://x/api/voices${path}`, { ...init, headers }), { ...env, ...vars }))
}

function speech(body: object, vars: Partial<Env> = SET, bearer = token): Promise<Response> {
  return call('/speech', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, vars, bearer)
}

const used = async (userId = 'owner') =>
  (await env.DB.prepare('SELECT characters FROM speech_usage WHERE user_id = ?').bind(userId).first<{ characters: number }>())?.characters ?? 0

describe('GET /api/voices', () => {
  it('offers the languages that have a voice, with the model', async () => {
    const response = await call('')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      voices: {
        de: { model: 'microsoft/mai-voice-2.1-flash', voice: 'de-DE-Klaus:MAI-Voice-2.1-Flash' },
        fr: { model: 'microsoft/mai-voice-2.1-flash', voice: 'fr-FR-Soleil:MAI-Voice-2.1-Flash' },
      },
    })
  })

  it('offers nothing without the key or the model', async () => {
    for (const missing of ['OPENROUTER_API_KEY', 'OPENROUTER_MODEL'] as const) {
      expect(await (await call('', {}, { ...SET, [missing]: '' })).json()).toEqual({ voices: {} })
    }
    expect(await (await call('', {}, {})).json()).toEqual({ voices: {} })
  })

  it('never sends the key', async () => {
    expect(await (await call('')).text()).not.toContain('sk-or-test')
  })

  it('needs a signed-in User', async () => {
    expect((await call('', {}, SET, 'nobody')).status).toBe(401)
  })
})

describe('POST /api/voices/speech', () => {
  it("asks OpenRouter with the owner's key, the model and the language's voice, and sends back its audio", async () => {
    const response = await speech({ language: 'de', text: '  der Hund ', library: true })
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('audio/mpeg')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(MP3)
    const [, init] = openRouter.mock.calls[0] as [string, RequestInit]
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer sk-or-test')
    expect(JSON.parse(init.body as string)).toEqual({ model: 'microsoft/mai-voice-2.1-flash', voice: 'de-DE-Klaus:MAI-Voice-2.1-Flash', input: 'der Hund', response_format: 'mp3' })
  })

  it('asks Gemini for WAV, as it makes no MP3, and names the language, as it would guess it from the text', async () => {
    openRouter.mockResolvedValueOnce(new Response(MP3, { headers: { 'Content-Type': 'audio/wav' } }))
    const response = await speech({ language: 'fr', text: 'table', library: true }, { ...SET, OPENROUTER_MODEL: 'google/gemini-3.8-flash-lite-tts', OPENROUTER_VOICE_FR: 'Kore' })
    expect(response.headers.get('Content-Type')).toBe('audio/wav')
    const [, init] = openRouter.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'google/gemini-3.8-flash-lite-tts',
      voice: 'Kore',
      input: 'table',
      instructions: 'Native French pronunciation, clear and natural, as a language teacher.',
      response_format: 'wav',
    })
  })

  it('makes Library audio once for every User, and kept audio costs nothing', async () => {
    await speech({ language: 'de', text: 'der Hund', library: true })
    expect(await used()).toBe(8)
    await seedUser({ id: 'u2', email: 'two@example.com', role: 'normal' })
    const other = (await (await login({ email: 'two@example.com', password: PASSWORD, device: { name: 'Phone' } })).json<{ token: string }>()).token
    const again = await speech({ language: 'de', text: 'der Hund', library: true }, SET, other)
    expect(new Uint8Array(await again.arrayBuffer())).toEqual(MP3)
    expect(openRouter).toHaveBeenCalledTimes(1)
    expect(await used('u2')).toBe(0)
  })

  it("does not keep a Sentence's audio", async () => {
    await speech({ language: 'de', text: 'Ich gehe nach Hause.', library: false })
    await speech({ language: 'de', text: 'Ich gehe nach Hause.', library: false })
    expect(openRouter).toHaveBeenCalledTimes(2)
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM blobs').first('n')).toBe(0)
  })

  it('makes audio again for a new voice, and for the same word in another language', async () => {
    await speech({ language: 'de', text: 'Restaurant', library: true })
    await speech({ language: 'fr', text: 'Restaurant', library: true })
    await speech({ language: 'de', text: 'Restaurant', library: true }, { ...SET, OPENROUTER_VOICE_DE: 'de-DE-Mia:MAI-Voice-2.1-Flash' })
    expect(openRouter).toHaveBeenCalledTimes(3)
  })

  it('refuses new audio past 20,000 characters a day per User, and counts again the next day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.UTC(2026, 11, 23, 10))
    const long = 'a'.repeat(2_000)
    for (let i = 0; i < 10; i++) expect((await speech({ language: 'de', text: `${i}${long.slice(1)}`, library: false })).status).toBe(200)
    expect(await used()).toBe(20_000)
    const refused = await speech({ language: 'de', text: 'b', library: false })
    expect(refused.status).toBe(429)
    expect((await refused.json<{ error: string }>()).error).toMatch(/20,000 characters/)
    expect(openRouter).toHaveBeenCalledTimes(10)

    vi.setSystemTime(Date.UTC(2026, 11, 24, 0, 1))
    expect((await speech({ language: 'de', text: 'b', library: false })).status).toBe(200)
    expect(await used()).toBe(1)
  })

  it('gives the characters back when OpenRouter fails', async () => {
    openRouter.mockResolvedValueOnce(Response.json({ error: { code: 402, message: 'Insufficient credits' } }, { status: 402 }))
    expect((await speech({ language: 'de', text: 'der Hund', library: true })).status).toBe(502)
    openRouter.mockRejectedValueOnce(new TypeError('network'))
    expect((await speech({ language: 'de', text: 'der Hund', library: true })).status).toBe(502)
    expect(await used()).toBe(0)
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM blobs').first('n')).toBe(0)
  })

  it('reads nothing for a language without a voice, or without the key', async () => {
    expect((await speech({ language: 'en', text: 'the dog', library: true })).status).toBe(404)
    expect((await speech({ language: 'de', text: 'der Hund', library: true }, { ...SET, OPENROUTER_API_KEY: undefined })).status).toBe(404)
    expect(openRouter).not.toHaveBeenCalled()
  })

  it('refuses a missing language or text, and text over 2,000 characters', async () => {
    expect((await speech({ language: 'ar', text: 'x' })).status).toBe(400)
    expect((await speech({ language: 'de', text: '  ' })).status).toBe(400)
    expect((await speech({ language: 'de', text: 'a'.repeat(2_001) })).status).toBe(413)
    expect(openRouter).not.toHaveBeenCalled()
  })
})

it("removing a User deletes their day's count", async () => {
  await seedUser({ id: 'u3', email: 'three@example.com', role: 'normal' })
  await env.DB.prepare("INSERT INTO speech_usage (user_id, day, characters) VALUES ('u3', '2026-12-23', 5)").run()
  expect(await removeUser(env.DB, 'u3')).toBe('removed')
  expect(await used('u3')).toBe(0)
})
