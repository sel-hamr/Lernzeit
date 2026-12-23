import { describe, expect, it } from 'vitest'
import {
  DAILY_SPEECH_CHARACTERS,
  MAX_SPEECH_CHARACTERS,
  OPENROUTER_CHOICE,
  OPENROUTER_NOTICE,
  openRouterClipVoice,
  openRouterVoiceFor,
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

describe('openRouterVoiceFor', () => {
  const offered = { de: KLAUS, fr: SOLEIL }

  it('is the cloud voice when it is chosen for the language and offered', () => {
    expect(openRouterVoiceFor({ de: OPENROUTER_CHOICE }, offered, 'de')).toEqual(KLAUS)
  })

  it('is none when the language has a device voice or automatic', () => {
    expect(openRouterVoiceFor({ de: 'anna' }, offered, 'de')).toBeUndefined()
    expect(openRouterVoiceFor({}, offered, 'de')).toBeUndefined()
  })

  it('is none when the cloud offers no voice for the language', () => {
    expect(openRouterVoiceFor({ en: OPENROUTER_CHOICE }, offered, 'en')).toBeUndefined()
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
