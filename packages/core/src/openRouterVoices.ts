/*
 * OpenRouter voices (docs/languages.md, "Voices"): the apps ask the Worker, and the Worker asks
 * OpenRouter with the owner's key. Shared by the web, Android and the Worker.
 */
import { LEARNING_LANGUAGES, type LanguageCode } from './languages'

/** The value of a language's voice choice that picks its OpenRouter voice. */
export const OPENROUTER_CHOICE = 'openrouter'

/** New audio a User may have made each day, in characters. Saved audio does not count. */
export const DAILY_SPEECH_CHARACTERS = 20_000

/** The longest text one request reads; longer text is read by the device voice. */
export const MAX_SPEECH_CHARACTERS = 2_000

/** What Settings says wherever an OpenRouter voice can be picked. */
export const OPENROUTER_NOTICE = `An OpenRouter voice sends the text it reads to OpenRouter, an outside service, through your Lernzeit cloud. Each User can make ${DAILY_SPEECH_CHARACTERS.toLocaleString('en')} characters of new audio a day. Past that, offline, or if OpenRouter fails, the device voice reads.`

/** Key of the voices the cloud last offered, in the app's `meta`, so saved clips play offline. */
export const OPENROUTER_VOICES_KEY = 'openRouterVoices'

/** A model and one of its voices, as the owner set them for a language. */
export interface OpenRouterVoice {
  model: string
  voice: string
}

/** The voice OpenRouter reads each Learning language with. A language without one is not offered. */
export type OpenRouterVoices = Partial<Record<LanguageCode, OpenRouterVoice>>

/**
 * Whose audio it is. Library audio is saved in the cloud for every User; a Sentence's only on the
 * device, as Sentences are private.
 */
export type SpeechMaterial = 'library' | 'sentence'

/** How many characters a text costs: it is sent without the spaces around it. */
export function speechCharacters(text: string): number {
  return text.trim().length
}

/** The day a request counts toward, from midnight UTC, as `YYYY-MM-DD`. */
export function speechDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10)
}

/**
 * The label of a voice picker's OpenRouter option, or none for no such option. While OpenRouter
 * stays chosen but is not offered (signed out, or the owner removed its voice) the option stays,
 * without a name, so every picker shows the stored choice; the device voice reads meanwhile.
 */
export function openRouterOptionLabel(chosen: string | undefined, offered: OpenRouterVoice | undefined): string | undefined {
  if (offered) return `OpenRouter · ${openRouterVoiceName(offered)}`
  return chosen === OPENROUTER_CHOICE ? 'OpenRouter' : undefined
}

/** What the apps send to the Worker's `/voices/speech`: only Library audio is kept in the cloud. */
export function openRouterSpeechBody(language: LanguageCode, text: string, material: SpeechMaterial) {
  return { language, text, library: material === 'library' }
}

/** How an app asks the cloud for its voices, and keeps the last answer. */
export interface OpenRouterVoicesCloud {
  /** Whether this device has a cloud account; without one nothing is asked. */
  signedIn(): boolean | Promise<boolean>
  /** The `voices` of the Worker's answer. */
  ask(): Promise<unknown>
  isSignedOut(error: unknown): boolean
  readSaved(): unknown
  save(voices: OpenRouterVoices): void | Promise<void>
}

/** The voices the cloud offers, saved for offline. Offline it is the saved answer; signed out, none. */
export async function askOpenRouterVoices(cloud: OpenRouterVoicesCloud): Promise<OpenRouterVoices> {
  if (!(await cloud.signedIn())) return {}
  try {
    const voices = readOpenRouterVoices(await cloud.ask())
    await cloud.save(voices)
    return voices
  } catch (error) {
    if (cloud.isSignedOut(error)) return {}
    return readOpenRouterVoices(await cloud.readSaved())
  }
}

/**
 * A saved clip, or one made now and shared by every request for it meanwhile (`making`, by name), so
 * two speaker presses make it once. Undefined when it cannot be made; the next request tries again.
 */
export async function clipOnce<T>(
  making: Map<string, Promise<T | undefined>>,
  name: string,
  find: () => T | undefined | Promise<T | undefined>,
  make: () => Promise<T>,
): Promise<T | undefined> {
  const saved = await find()
  if (saved !== undefined) return saved
  let job = making.get(name)
  if (!job) {
    job = make()
      .catch(() => undefined)
      .finally(() => making.delete(name))
    making.set(name, job)
  }
  return job
}

/**
 * The voice part of a saved clip's name. It holds the language as well as the model and voice, so a
 * word spelled the same in two languages is two clips even when both use one voice.
 */
export function openRouterClipVoice(code: LanguageCode, { model, voice }: OpenRouterVoice): string {
  return `openrouter/${model}/${voice}/${code}`
}

/** "de-DE-Klaus:MAI-Voice-2.1-Flash" → "Klaus"; other models' voice ids as they are. */
export function openRouterVoiceName({ voice }: OpenRouterVoice): string {
  return /^[a-z]{2,3}-[A-Z]{2}-([^:]+):/.exec(voice)?.[1] ?? voice
}

/** The voices in a Worker answer or a saved copy; anything malformed reads as none. */
export function readOpenRouterVoices(value: unknown): OpenRouterVoices {
  const voices: OpenRouterVoices = {}
  if (!value || typeof value !== 'object') return voices
  const saved = value as Record<string, unknown>
  for (const { code } of LEARNING_LANGUAGES) {
    const entry = saved[code] as Partial<OpenRouterVoice> | undefined
    if (typeof entry?.model === 'string' && entry.model && typeof entry.voice === 'string' && entry.voice) voices[code] = { model: entry.model, voice: entry.voice }
  }
  return voices
}
