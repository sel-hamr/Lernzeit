/*
 * Which of the device's own voices reads each Learning language (docs/languages.md, "Voices"). The
 * web lists the browser's voices and Android the phone's; both choose here, so text is never read
 * with another language's voice.
 */
import { LEARNING_LANGUAGES, learningLanguage, type LanguageCode } from './languages'

/** The voice chosen for each Learning language, by its id (a browser voiceURI, an Android voice name). None means automatic. */
export type VoiceChoices = Partial<Record<LanguageCode, string>>

/** A voice of the browser or phone, as each app lists it. */
export interface DeviceVoice {
  id: string
  /** Its language tag: "en-US", "fr_FR" or "de". */
  lang: string
}

const tag = (lang: string) => lang.toLowerCase().replace('_', '-')

/** The voices that speak a Learning language, its own variant first ("en-US" before "en-GB"), otherwise in the order given. */
export function voicesFor<T extends DeviceVoice>(voices: readonly T[], code: LanguageCode): T[] {
  const own = tag(learningLanguage(code).speech)
  const of = voices.filter((v) => tag(v.lang).split('-')[0] === code)
  return [...of.filter((v) => tag(v.lang) === own), ...of.filter((v) => tag(v.lang) !== own)]
}

/** The voice that reads a Learning language: the chosen one while the device has it, else the first of that language. None when the device has no voice for it. */
export function pickVoice<T extends DeviceVoice>(voices: readonly T[], code: LanguageCode, chosen?: string): T | undefined {
  const of = voicesFor(voices, code)
  return of.find((v) => v.id === chosen) ?? of[0]
}

/** The choices with one language's voice set, an empty id going back to automatic. */
export function chooseVoice(choices: VoiceChoices, code: LanguageCode, id: string): VoiceChoices {
  const next = { ...choices }
  if (id) next[code] = id
  else delete next[code]
  return next
}

/** What a speaker button says when the device cannot read the language. */
export function noVoiceMessage(code: LanguageCode): string {
  return `No ${learningLanguage(code).name} voice on this device`
}

/**
 * The voice choices in saved device settings. Before there was one per language, `voiceURI` held the
 * German voice, so it becomes German's.
 */
export function readVoiceChoices(device: Record<string, unknown>): VoiceChoices {
  if (device.voices && typeof device.voices === 'object') {
    const saved = device.voices as Record<string, unknown>
    const choices: VoiceChoices = {}
    for (const { code } of LEARNING_LANGUAGES) if (typeof saved[code] === 'string') choices[code] = saved[code]
    return choices
  }
  return typeof device.voiceURI === 'string' ? { de: device.voiceURI } : {}
}

/** The settings of the offline Thorsten voice, which is gone: `voiceEngine`, and `voiceURI` from before the choice per language. */
export const THORSTEN_SETTING_KEYS = ['voiceEngine', 'voiceURI'] as const

/**
 * A device's settings record without the Thorsten keys, its voice becoming German's, or undefined
 * when it has none of them. A User who had Thorsten on gets the device voice.
 */
export function withoutThorsten(device: unknown): Record<string, unknown> | undefined {
  if (!device || typeof device !== 'object') return undefined
  const record = device as Record<string, unknown>
  if (!THORSTEN_SETTING_KEYS.some((key) => key in record)) return undefined
  const rest = { ...record }
  for (const key of THORSTEN_SETTING_KEYS) delete rest[key]
  return { ...rest, voices: readVoiceChoices(record) }
}
