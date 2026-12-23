/*
 * OpenRouter voices (docs/languages.md, "Voices"): the apps ask the Worker, and the Worker asks
 * OpenRouter with the owner's key. Shared by the web, Android and the Worker.
 */
import { LEARNING_LANGUAGES, type LanguageCode } from './languages'
import type { VoiceChoices } from './voices'

/** The value of a language's voice choice that picks its OpenRouter voice. */
export const OPENROUTER_CHOICE = 'openrouter'

/** New audio a User may have made each day, in characters. Saved audio does not count. */
export const DAILY_SPEECH_CHARACTERS = 20_000

/** The longest text one request reads; longer text is read by the device voice. */
export const MAX_SPEECH_CHARACTERS = 2_000

/** What Settings says wherever an OpenRouter voice can be picked. */
export const OPENROUTER_NOTICE =
  'An OpenRouter voice sends the text it reads to OpenRouter, an outside service, through your Lernzeit cloud. Each User can make 20,000 characters of new audio a day. Past that, offline, or if OpenRouter fails, the device voice reads.'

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

/** The OpenRouter voice that reads a language: when the User chose it and the cloud offers it. */
export function openRouterVoiceFor(choices: VoiceChoices, offered: OpenRouterVoices, code: LanguageCode): OpenRouterVoice | undefined {
  return choices[code] === OPENROUTER_CHOICE ? offered[code] : undefined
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
