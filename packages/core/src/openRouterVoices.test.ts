import { describe, expect, it, vi } from 'vitest'
import {
  DAILY_SPEECH_CHARACTERS,
  MAX_SPEECH_CHARACTERS,
  OPENROUTER_CHOICE,
  OPENROUTER_NOTICE,
  askOpenRouterVoices,
  clipOnce,
  openRouterClipVoice,
  openRouterOptionLabel,
  openRouterSpeechBody,
  openRouterVoiceName,
  readOpenRouterVoices,
  speechCharacters,
  speechDay,
} from './openRouterVoices'

const KLAUS = { model: 'microsoft/mai-voice-2.1-flash', voice: 'de-DE-Klaus:MAI-Voice-2.1-Flash' }
const SOLEIL = { model: 'microsoft/mai-voice-2.1-flash', voice: 'fr-FR-Soleil:MAI-Voice-2.1-Flash' }

describe('the limits', () => {
  it('are 20,000 characters a day per User, and 2,000 per request', () => {
    expect(DAILY_SPEECH_CHARACTERS).toBe(20_000)
    expect(MAX_SPEECH_CHARACTERS).toBe(2_000)
  })

  it('are what Settings says, with the fact that text goes to OpenRouter', () => {
    expect(OPENROUTER_NOTICE).toMatch(/sends the text it reads to OpenRouter/)
    expect(OPENROUTER_NOTICE).toContain(`${DAILY_SPEECH_CHARACTERS.toLocaleString('en')} characters`)
  })

  it('count the text as it is sent: without the spaces around it', () => {
    expect(speechCharacters('  der Hund \n')).toBe(8)
  })

  it('count a day from midnight UTC', () => {
    expect(speechDay(Date.UTC(2026, 11, 23, 23, 59))).toBe('2026-12-23')
    expect(speechDay(Date.UTC(2026, 11, 24, 0, 0))).toBe('2026-12-24')
  })
})

describe('openRouterOptionLabel', () => {
  it("names the cloud's voice when it is offered", () => {
    expect(openRouterOptionLabel('', KLAUS)).toBe('OpenRouter · Klaus')
    expect(openRouterOptionLabel(OPENROUTER_CHOICE, KLAUS)).toBe('OpenRouter · Klaus')
  })

  it('stays, without a name, while it is chosen but not offered, so every picker shows the stored choice', () => {
    expect(openRouterOptionLabel(OPENROUTER_CHOICE, undefined)).toBe('OpenRouter')
  })

  it('is none when it is neither offered nor chosen', () => {
    expect(openRouterOptionLabel('anna', undefined)).toBeUndefined()
    expect(openRouterOptionLabel(undefined, undefined)).toBeUndefined()
  })
})

describe('openRouterSpeechBody', () => {
  it('asks the cloud to keep Library audio, and not a Sentence\'s', () => {
    expect(openRouterSpeechBody('de', 'der Hund', 'library')).toEqual({ language: 'de', text: 'der Hund', library: true })
    expect(openRouterSpeechBody('fr', 'Je vais.', 'sentence')).toEqual({ language: 'fr', text: 'Je vais.', library: false })
  })
})

describe('askOpenRouterVoices', () => {
  const cloud = (over: Partial<Parameters<typeof askOpenRouterVoices>[0]> = {}) => ({
    signedIn: () => true,
    ask: vi.fn(async () => ({ de: KLAUS, xx: KLAUS })),
    isSignedOut: (error: unknown) => error === 'signed out',
    readSaved: () => ({ fr: SOLEIL }),
    save: vi.fn(),
    ...over,
  })

  it("is the cloud's answer, saved for offline", async () => {
    const c = cloud()
    expect(await askOpenRouterVoices(c)).toEqual({ de: KLAUS })
    expect(c.save).toHaveBeenCalledWith({ de: KLAUS })
  })

  it('is the saved answer when the cloud cannot be asked', async () => {
    expect(await askOpenRouterVoices(cloud({ ask: async () => Promise.reject(new TypeError('offline')) }))).toEqual({ fr: SOLEIL })
  })

  it('is none signed out, and asks nothing without an account', async () => {
    expect(await askOpenRouterVoices(cloud({ ask: async () => Promise.reject('signed out') }))).toEqual({})
    const c = cloud({ signedIn: async () => false })
    expect(await askOpenRouterVoices(c)).toEqual({})
    expect(c.ask).not.toHaveBeenCalled()
  })
})

describe('clipOnce', () => {
  it('is the saved clip, without making it', async () => {
    const make = vi.fn(async () => 'new')
    expect(await clipOnce(new Map(), 'a', async () => 'saved', make)).toBe('saved')
    expect(make).not.toHaveBeenCalled()
  })

  it('makes a clip once when it is asked for twice meanwhile', async () => {
    const making = new Map<string, Promise<string | undefined>>()
    const make = vi.fn(async () => 'new')
    const both = await Promise.all([clipOnce(making, 'a', () => undefined, make), clipOnce(making, 'a', () => undefined, make)])
    expect(both).toEqual(['new', 'new'])
    expect(make).toHaveBeenCalledTimes(1)
    expect(making.size).toBe(0)
  })

  it('is none when the clip cannot be made, and tries again next time', async () => {
    const making = new Map<string, Promise<string | undefined>>()
    expect(await clipOnce(making, 'a', () => undefined, () => Promise.reject(new Error('429')))).toBeUndefined()
    expect(await clipOnce(making, 'a', () => undefined, async () => 'new')).toBe('new')
  })
})

describe('openRouterClipVoice', () => {
  it('names the model, the voice and the language, so a word spelled the same in two languages is two clips', () => {
    const same = { model: 'm', voice: 'default' }
    expect(openRouterClipVoice('de', KLAUS)).toBe('openrouter/microsoft/mai-voice-2.1-flash/de-DE-Klaus:MAI-Voice-2.1-Flash/de')
    expect(openRouterClipVoice('de', same)).not.toBe(openRouterClipVoice('fr', same))
  })

  it('changes with a new model or voice, so their audio is made again', () => {
    expect(openRouterClipVoice('de', KLAUS)).not.toBe(openRouterClipVoice('de', { ...KLAUS, voice: 'de-DE-Mia:MAI-Voice-2.1-Flash' }))
    expect(openRouterClipVoice('de', KLAUS)).not.toBe(openRouterClipVoice('de', { ...KLAUS, model: 'microsoft/mai-voice-2.1' }))
  })
})

describe('openRouterVoiceName', () => {
  it("is the speaker's name for a MAI voice", () => {
    expect(openRouterVoiceName(KLAUS)).toBe('Klaus')
  })

  it('is the voice id as it is for other models', () => {
    expect(openRouterVoiceName({ model: 'mistralai/voxtral-mini-tts-2603', voice: 'en_paul_neutral' })).toBe('en_paul_neutral')
  })
})

describe('readOpenRouterVoices', () => {
  it('keeps the voices of Learning languages that name a model and a voice', () => {
    expect(readOpenRouterVoices({ de: KLAUS, fr: { model: 'm' }, ar: KLAUS, en: 'x' })).toEqual({ de: KLAUS })
  })

  it('reads anything else as no voices', () => {
    expect(readOpenRouterVoices(undefined)).toEqual({})
    expect(readOpenRouterVoices('de')).toEqual({})
  })
})
