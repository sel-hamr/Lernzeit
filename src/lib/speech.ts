/**
 * Text-to-speech with the browser's built-in voices (no API needed). The app speaks through `speak`
 * in data/voice, which picks the voice of the text's Learning language.
 */
import type { LanguageCode } from '@lernzeit/core/languages'
import { noVoiceMessage, pickVoice, voicesFor } from '@lernzeit/core/voices'

const supported = typeof window !== 'undefined' && 'speechSynthesis' in window

export function speechSupported(): boolean {
  return supported
}

/** Why browserSpeak said nothing: the browser cannot speak at all, or has no voice of the language. */
export function cannotSpeakMessage(code: LanguageCode): string {
  return supported ? noVoiceMessage(code) : 'Speech is not supported in this browser'
}

/** A browser voice in the shape the shared choice reads (core/voices.ts). */
const listed = (voice: SpeechSynthesisVoice) => ({ id: voice.voiceURI, lang: voice.lang, voice })

/** The browser's voices of a Learning language: its own variant first, then voices on this device before remote ones. */
export function browserVoices(code: LanguageCode): SpeechSynthesisVoice[] {
  if (!supported) return []
  const all = speechSynthesis
    .getVoices()
    .slice()
    .sort((a, b) => Number(b.localService) - Number(a.localService) || a.name.localeCompare(b.name))
  return voicesFor(all.map(listed), code).map((v) => v.voice)
}

/** Voices load asynchronously in most browsers. */
export function onVoicesChanged(callback: () => void): () => void {
  if (!supported) return () => {}
  speechSynthesis.addEventListener('voiceschanged', callback)
  return () => speechSynthesis.removeEventListener('voiceschanged', callback)
}

/** Waits up to a second for the browser's voices, which Chrome lists only after the page asked once. */
async function voicesLoaded(): Promise<void> {
  if (speechSynthesis.getVoices().length) return
  await new Promise<void>((resolve) => {
    const stop = onVoicesChanged(() => {
      stop()
      resolve()
    })
    setTimeout(() => {
      stop()
      resolve()
    }, 1000)
  })
}

/**
 * Reads text with the browser's voice for its Learning language: the chosen one, or the first of
 * that language. Resolves false, having said nothing, when the browser has none or cannot speak, so
 * text is never read with another language's voice (cannotSpeakMessage says which). `current` tells whether a newer speak or stop came meanwhile.
 */
export async function browserSpeak(text: string, opts: { language: LanguageCode; voiceURI?: string; rate?: number }, current: () => boolean = () => true): Promise<boolean> {
  if (!text.trim()) return true
  if (!supported) return false
  await voicesLoaded()
  // Replaced meanwhile: nothing to say, not even that the voice is missing.
  if (!current()) return true
  const voice = pickVoice(speechSynthesis.getVoices().map(listed), opts.language, opts.voiceURI)?.voice
  if (!voice) return false
  speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = voice.lang
  utterance.voice = voice
  utterance.rate = opts.rate ?? 0.95
  speechSynthesis.speak(utterance)
  return true
}

export function browserStop() {
  if (supported) speechSynthesis.cancel()
}

/** "Microsoft Katja Online (Natural) - German (Germany)" → "Katja": a voice's name, short enough for the navbar. */
export function shortVoiceName(name: string): string {
  return name.replace(/^(Microsoft|Google|Apple)\s+/, '').split(/\s+[-(]/)[0].replace(/\s+Online$/, '').trim() || name
}
