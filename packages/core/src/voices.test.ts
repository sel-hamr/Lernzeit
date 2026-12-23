import { describe, expect, it } from 'vitest'
import { mergeSettings } from './settings'
import { splitSettings } from './sync'
import { chooseVoice, noVoiceMessage, pickVoice, readVoiceChoices, voicesFor, withoutThorsten } from './voices'

const voice = (id: string, lang: string) => ({ id, lang })
const DEVICE = [voice('anna', 'de-DE'), voice('hazel', 'en-GB'), voice('zira', 'en-US'), voice('julie', 'fr_FR'), voice('paul', 'fr-CA'), voice('katja', 'de-AT')]

describe('voicesFor', () => {
  it("lists only the language's voices, its own variant first", () => {
    expect(voicesFor(DEVICE, 'en').map((v) => v.id)).toEqual(['zira', 'hazel'])
    expect(voicesFor(DEVICE, 'fr').map((v) => v.id)).toEqual(['julie', 'paul'])
    expect(voicesFor(DEVICE, 'de').map((v) => v.id)).toEqual(['anna', 'katja'])
  })

  it('reads tags in any case and with an underscore', () => {
    expect(voicesFor([voice('x', 'EN_us'), voice('y', 'en')], 'en').map((v) => v.id)).toEqual(['x', 'y'])
  })
})

describe('pickVoice', () => {
  it('uses the chosen voice while the device has it', () => {
    expect(pickVoice(DEVICE, 'en', 'hazel')?.id).toBe('hazel')
  })

  it('speaks English with an American voice unless another one is chosen', () => {
    expect(pickVoice(DEVICE, 'en')?.id).toBe('zira')
    expect(pickVoice(DEVICE, 'en', 'gone')?.id).toBe('zira')
  })

  it("never reads a language with another language's voice", () => {
    expect(pickVoice(DEVICE, 'fr', 'anna')?.id).toBe('julie')
    expect(pickVoice([voice('anna', 'de-DE')], 'fr', 'anna')).toBeUndefined()
    expect(pickVoice([], 'de')).toBeUndefined()
  })
})

describe('noVoiceMessage', () => {
  it('names the language', () => {
    expect(noVoiceMessage('fr')).toBe('No French voice on this device')
    expect(noVoiceMessage('en')).toBe('No English voice on this device')
  })
})

describe('chooseVoice', () => {
  it("sets one language's voice and keeps the others", () => {
    expect(chooseVoice({ de: 'anna' }, 'fr', 'julie')).toEqual({ de: 'anna', fr: 'julie' })
    expect(chooseVoice({ de: 'anna', fr: 'julie' }, 'fr', 'paul')).toEqual({ de: 'anna', fr: 'paul' })
  })

  it('goes back to automatic for an empty choice', () => {
    expect(chooseVoice({ de: 'anna', fr: 'julie' }, 'fr', '')).toEqual({ de: 'anna' })
  })
})

describe('readVoiceChoices', () => {
  it('keeps one voice per Learning language', () => {
    expect(readVoiceChoices({ voices: { de: 'anna', fr: 'julie', xx: 'nope', en: 3 } })).toEqual({ de: 'anna', fr: 'julie' })
  })

  it('makes the voice chosen before there were several languages the German one', () => {
    expect(readVoiceChoices({ voiceURI: 'anna', voiceEngine: 'thorsten' })).toEqual({ de: 'anna' })
    expect(readVoiceChoices({ voiceEngine: 'thorsten' })).toEqual({})
    expect(readVoiceChoices({ voices: { fr: 'julie' }, voiceURI: 'anna' })).toEqual({ fr: 'julie' })
  })
})

describe('mergeSettings', () => {
  it('reads the voices from the device settings, and drops the Thorsten ones', () => {
    const settings = mergeSettings({ typingMode: true }, { voiceEngine: 'thorsten', voiceURI: 'anna', speechRate: 0.9 })
    expect(settings.voices).toEqual({ de: 'anna' })
    expect(settings.speechRate).toBe(0.9)
    expect(settings).not.toHaveProperty('voiceEngine')
    expect(settings).not.toHaveProperty('voiceURI')
  })

  it('reads a voice an old install kept with the shared settings', () => {
    expect(mergeSettings({ voiceURI: 'anna' }, undefined).voices).toEqual({ de: 'anna' })
    expect(mergeSettings({ voiceURI: 'anna' }, { voices: { fr: 'julie' } }).voices).toEqual({ fr: 'julie' })
  })

  it('starts with no voice chosen', () => {
    expect(mergeSettings(undefined, undefined).voices).toEqual({})
  })
})

describe('withoutThorsten', () => {
  it("rewrites a device's settings without the Thorsten keys, its voice becoming German's", () => {
    expect(withoutThorsten({ voiceEngine: 'thorsten', voiceURI: 'anna', theme: 'dark' })).toEqual({ voices: { de: 'anna' }, theme: 'dark' })
    expect(withoutThorsten({ voiceEngine: 'browser', theme: 'dark' })).toEqual({ voices: {}, theme: 'dark' })
  })

  it('leaves settings without them alone', () => {
    expect(withoutThorsten({ voices: { de: 'anna' }, theme: 'dark' })).toBeUndefined()
    expect(withoutThorsten(undefined)).toBeUndefined()
  })
})

describe('splitSettings', () => {
  it('keeps the voices on the device, and the old voice keys too, so an old backup never syncs them', () => {
    expect(splitSettings({ voices: { fr: 'julie' }, typingMode: true })).toEqual({ shared: { typingMode: true }, device: { voices: { fr: 'julie' } } })
    expect(splitSettings({ voiceEngine: 'thorsten', voiceURI: 'anna' } as never)).toEqual({ shared: {}, device: { voiceEngine: 'thorsten', voiceURI: 'anna' } })
  })
})
