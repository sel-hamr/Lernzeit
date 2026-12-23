/*
 * Text in a Learning language read aloud by the phone's own voice for that language (expo-speech),
 * or by its OpenRouter voice when that is chosen (openRouterVoices.ts), at the speed and voice from
 * Settings. When the cloud cannot make OpenRouter's audio, the phone voice reads. Text is never read with another language's voice: with no
 * voice for it, audio that plays by itself stays silent and a speaker button says so (useSay). A
 * screen that speaks stops its speech when it closes, as the web's pages do.
 */
import type { LanguageCode } from '@lernzeit/core/languages'
import type { Settings } from '@lernzeit/core/types'
import { noVoiceMessage, pickVoice } from '@lernzeit/core/voices'
import { OPENROUTER_CHOICE, type SpeechMaterial } from '@lernzeit/core/openRouterVoices'
import { createAudioPlayer, type AudioPlayer } from 'expo-audio'
import * as Speech from 'expo-speech'
import { router } from 'expo-router'
import { useCallback, useEffect } from 'react'
import { Alert } from 'react-native'
import { useLanguage } from './data/learningLanguage'
import { useSettings } from './data/settings'
import { openRouterClip } from './openRouterVoices'

export interface SayOptions {
  /** The Learning language of the text: only a voice of it reads the text. */
  language: LanguageCode
  /** The phone voice chosen for that language, or OPENROUTER_CHOICE; none means automatic. */
  voice?: string
  rate: number
  /** Whose text it is: only Library audio is kept in the cloud. Library unless said. */
  material?: SpeechMaterial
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

let player: AudioPlayer | null = null
// Bumped by every speak or stop, so speech that waited for the voice list or a clip never starts over newer audio.
let turn = 0

export function stopSpeaking() {
  turn++
  Speech.stop()
  const p = player
  player = null
  if (p) {
    try {
      p.pause()
      p.remove()
    } catch {
      // Already released.
    }
  }
}

/**
 * Plays a saved clip at the speed from Settings. False when the player cannot start. A clip that
 * fails while playing is read by the phone voice instead, so a story read paragraph by paragraph goes on.
 */
function play(uri: string, text: string, opts: SayOptions): boolean {
  const mine = turn
  let p: AudioPlayer
  try {
    p = createAudioPlayer(uri)
    p.shouldCorrectPitch = true
    p.setPlaybackRate(opts.rate)
  } catch {
    return false
  }
  player = p
  const subscription = p.addListener('playbackStatusUpdate', (status) => {
    if (mine !== turn || (!status.didJustFinish && !status.error)) return
    subscription.remove()
    player = null
    // Released after the event, not inside the player's own callback.
    setTimeout(() => p.remove(), 0)
    if (status.error) {
      void sayWithPhone(text, opts, mine).then((spoken) => {
        if (!spoken && mine === turn) opts.onError?.()
      })
    } else opts.onDone?.()
  })
  p.play()
  return true
}

/** Reads text with the phone's voice for its language, unless newer speech replaced it meanwhile. False when the phone has none. */
async function sayWithPhone(text: string, opts: SayOptions, mine: number): Promise<boolean> {
  const voice = await phoneVoiceFor(opts.language, opts.voice)
  // Replaced meanwhile: nothing to say, not even that the voice is missing.
  if (mine !== turn) return true
  if (!voice) return false
  Speech.speak(text, { language: opts.language, voice: voice.id, rate: opts.rate, onDone: opts.onDone, onError: opts.onError })
  return true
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
  if (opts.voice === OPENROUTER_CHOICE) {
    const clip = await openRouterClip(text, opts.language, opts.material ?? 'library').catch(() => undefined)
    if (mine !== turn) return true
    if (clip && play(clip, text, opts)) return true
  }
  return sayWithPhone(text, opts, mine)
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

/**
 * speak, for a speaker button: the screen's Learning language, the settings' voice and speed unless
 * `rate` is given. With no voice it says so. Sentences pass `material` 'sentence', so their
 * OpenRouter audio is not kept in the cloud.
 */
export function useSay(material: SpeechMaterial = 'library'): (text: string, rate?: number) => void {
  const settings = useSettings()
  const { code } = useLanguage()
  useEffect(() => () => stopSpeaking(), [])
  return useCallback(
    (text: string, rate?: number) => {
      const opts = { ...sayOptions(settings, code), material }
      void speak(text, rate === undefined ? opts : { ...opts, rate }).then((spoken) => {
        if (!spoken) explainNoVoice(code)
      })
    },
    [settings, code, material],
  )
}
