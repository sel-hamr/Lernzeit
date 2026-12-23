/*
 * Text in a Learning language read aloud by the phone's own voice for that language (expo-speech),
 * at the speed and voice from Settings. Text is never read with another language's voice: with no
 * voice for it, audio that plays by itself stays silent and a speaker button says so (useSay). A
 * screen that speaks stops its speech when it closes, as the web's pages do.
 */
import type { LanguageCode } from '@lernzeit/core/languages'
import type { Settings } from '@lernzeit/core/types'
import { noVoiceMessage, pickVoice } from '@lernzeit/core/voices'
import * as Speech from 'expo-speech'
import { router } from 'expo-router'
import { useCallback, useEffect } from 'react'
import { Alert } from 'react-native'
import { useLanguage } from './data/learningLanguage'
import { useSettings } from './data/settings'

export interface SayOptions {
  /** The Learning language of the text: only a voice of it reads the text. */
  language: LanguageCode
  /** The phone voice chosen for that language; none means automatic. */
  voice?: string
  rate: number
  /** The text has been spoken to the end. */
  onDone?: () => void
  onError?: () => void
}

/** The voice settings every speaker uses, for text in `language`. */
export function sayOptions(settings: Pick<Settings, 'voices' | 'speechRate'>, language: LanguageCode): SayOptions {
  return { language, voice: settings.voices[language], rate: settings.speechRate }
}

/** A voice of the phone, in the shape the shared choice reads (core/voices.ts). */
export interface PhoneVoice {
  id: string
  lang: string
  name: string
}

// Automatic picks the phone's default voice for the language ("fr-FR-language" on Google's engine),
// and voices that need the internet come last.
const rank = (v: Speech.Voice) => (/-language$/.test(v.identifier) ? 0 : /network/i.test(v.identifier) ? 2 : 1)

let listing: Promise<PhoneVoice[]> | null = null

/** The phone's voices, asked for once; `fresh` asks again, for a voice installed since. */
export function phoneVoices(fresh = false): Promise<PhoneVoice[]> {
  if (fresh || !listing) {
    listing = Speech.getAvailableVoicesAsync()
      .then((all) => [...all].sort((a, b) => rank(a) - rank(b)).map((v) => ({ id: v.identifier, lang: v.language ?? '', name: v.name })))
      .catch(() => [])
  }
  return listing
}

/** The phone voice that reads a language, or none when the phone has no voice for it. */
export async function phoneVoiceFor(language: LanguageCode, chosen?: string): Promise<PhoneVoice | undefined> {
  return pickVoice(await phoneVoices(), language, chosen) ?? pickVoice(await phoneVoices(true), language, chosen)
}

// Bumped by every speak or stop, so speech that waited for the voice list never starts over newer audio.
let turn = 0

export function stopSpeaking() {
  turn++
  Speech.stop()
}

/**
 * Reads text with the phone's voice for its Learning language. Resolves false, having said nothing,
 * when the phone has none. expo-speech drops a tag such as "fr-FR" and speaks in the phone's own
 * language, so it gets the bare code and the voice's id.
 */
export async function speak(text: string, opts: SayOptions): Promise<boolean> {
  stopSpeaking()
  if (!text.trim()) {
    opts.onDone?.()
    return true
  }
  const mine = turn
  const voice = await phoneVoiceFor(opts.language, opts.voice)
  // Replaced meanwhile: nothing to say, not even that the voice is missing.
  if (mine !== turn) return true
  if (!voice) return false
  Speech.speak(text, { language: opts.language, voice: voice.id, rate: opts.rate, onDone: opts.onDone, onError: opts.onError })
  return true
}

/** Says that the phone cannot read a language, with a way to its voice in Settings. */
export function explainNoVoice(language: LanguageCode) {
  Alert.alert(noVoiceMessage(language), "Pick a voice in Settings, or add one in the phone's text-to-speech settings.", [
    { text: 'Close', style: 'cancel' },
    { text: 'Settings', onPress: () => router.push('/settings') },
  ])
}

/** speak, for audio that plays by itself: the screen's Learning language, the settings' voice and speed. With no voice it stays silent. */
export function useAutoSay(): (text: string) => void {
  const settings = useSettings()
  const { code } = useLanguage()
  const voice = settings.voices[code]
  const rate = settings.speechRate
  return useCallback((text: string) => void speak(text, { language: code, voice, rate }), [code, voice, rate])
}

/** speak, for a speaker button: the screen's Learning language, the settings' voice and speed unless `rate` is given. With no voice it says so. */
export function useSay(): (text: string, rate?: number) => void {
  const settings = useSettings()
  const { code } = useLanguage()
  useEffect(() => () => stopSpeaking(), [])
  return useCallback(
    (text: string, rate?: number) => {
      const opts = sayOptions(settings, code)
      void speak(text, rate === undefined ? opts : { ...opts, rate }).then((spoken) => {
        if (!spoken) explainNoVoice(code)
      })
    },
    [settings, code],
  )
}
