import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shortVoiceName } from './speech'

describe('shortVoiceName', () => {
  it('keeps the name of the voice, without the maker and the language', () => {
    expect(shortVoiceName('Microsoft Katja Online (Natural) - German (Germany)')).toBe('Katja')
    expect(shortVoiceName('Google Deutsch')).toBe('Deutsch')
    expect(shortVoiceName('Anna')).toBe('Anna')
    expect(shortVoiceName('Microsoft Hedda - German (Germany)')).toBe('Hedda')
  })
})

describe('browserSpeak', () => {
  const voice = (name: string, lang: string, localService = true) => ({ name, lang, voiceURI: name, localService })
  let spoken: { text: string; lang: string; voice: { name: string } }[]
  let voices: ReturnType<typeof voice>[]
  let speech: typeof import('./speech')

  // The browser is read when the module loads, so each test loads it after its fake browser.
  beforeEach(async () => {
    spoken = []
    voices = [voice('Katja', 'de-DE'), voice('Hazel', 'en-GB'), voice('Zira', 'en-US'), voice('Google français', 'fr-FR', false)]
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => voices,
      cancel: () => {},
      speak: (u: { text: string; lang: string; voice: { name: string } }) => spoken.push(u),
      addEventListener: () => {},
      removeEventListener: () => {},
    })
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        lang = ''
        voice: unknown = null
        rate = 1
        constructor(public text: string) {}
      },
    )
    vi.resetModules()
    speech = await import('./speech')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("reads text with its language's voice: the chosen one, or the language's own variant", async () => {
    expect(await speech.browserSpeak('der Hund', { language: 'de' })).toBe(true)
    expect(await speech.browserSpeak('the dog', { language: 'en' })).toBe(true)
    expect(await speech.browserSpeak('the dog', { language: 'en', voiceURI: 'Hazel' })).toBe(true)
    expect(spoken.map((u) => [u.text, u.voice.name, u.lang])).toEqual([
      ['der Hund', 'Katja', 'de-DE'],
      ['the dog', 'Zira', 'en-US'],
      ['the dog', 'Hazel', 'en-GB'],
    ])
  })

  it("says nothing when the browser has no voice of the language, even with another language's voice chosen", async () => {
    voices = [voice('Katja', 'de-DE')]
    expect(await speech.browserSpeak('le chien', { language: 'fr', voiceURI: 'Katja' })).toBe(false)
    expect(spoken).toEqual([])
  })

  it('lists the voices of a language, its own variant and voices on this device first', () => {
    expect(speech.browserVoices('en').map((v) => v.name)).toEqual(['Zira', 'Hazel'])
    expect(speech.browserVoices('fr').map((v) => v.name)).toEqual(['Google français'])
  })

  it('never starts speech that a newer speak or a stop replaced', async () => {
    expect(await speech.browserSpeak('der Hund', { language: 'de' }, () => false)).toBe(true)
    expect(spoken).toEqual([])
  })

  it('says which voice is missing when the browser can speak', () => {
    expect(speech.cannotSpeakMessage('fr')).toBe('No French voice on this device')
  })

  it('does not report a missing voice for speech that was replaced meanwhile', async () => {
    voices = [voice('Katja', 'de-DE')]
    expect(await speech.browserSpeak('le chien', { language: 'fr' }, () => false)).toBe(true)
  })
})

describe('cannotSpeakMessage', () => {
  it('says the browser cannot speak at all, rather than that a voice is missing', async () => {
    vi.resetModules()
    const speech = await import('./speech')
    expect(speech.speechSupported()).toBe(false)
    expect(speech.cannotSpeakMessage('de')).toBe('Speech is not supported in this browser')
  })
})
