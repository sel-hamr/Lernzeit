/*
 * German read aloud, at the speed and voice from Settings. With the Thorsten voice (Settings →
 * German voice) a saved or new clip plays; until it is downloaded, or if it fails, the phone's own
 * voice (expo-speech) speaks. A screen that speaks stops its speech when it closes, as the web's
 * pages do.
 */
import type { Settings, VoiceEngine } from '@lernzeit/core/types'
import { createAudioPlayer, type AudioPlayer } from 'expo-audio'
import * as Speech from 'expo-speech'
import { useCallback, useEffect } from 'react'
import { useSettings } from './data/settings'
import { isThorstenReady, prepareThorsten, thorstenClip, warmUpThorsten } from './voice/thorsten'

export interface SayOptions {
  engine?: VoiceEngine
  /** The phone voice; also used when Thorsten is not available. */
  voice?: string
  rate: number
  /** The text has been spoken to the end. */
  onDone?: () => void
  onError?: () => void
}

/** The voice settings every speaker button uses. */
export function sayOptions(settings: Pick<Settings, 'voiceEngine' | 'voiceURI' | 'speechRate'>): SayOptions {
  return { engine: settings.voiceEngine, voice: settings.voiceURI, rate: settings.speechRate }
}

let player: AudioPlayer | null = null
// Bumped by every speak or stop, so a clip that is made late never plays over newer audio.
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

const usesThorsten = (opts: SayOptions) => opts.engine === 'thorsten' && isThorstenReady()

export function speak(text: string, opts: SayOptions) {
  stopSpeaking()
  if (!text.trim()) return opts.onDone?.()
  const phone = () => Speech.speak(text, { language: 'de-DE', rate: opts.rate, voice: opts.voice, onDone: opts.onDone, onError: opts.onError })
  if (!usesThorsten(opts)) return phone()
  const mine = turn
  thorstenClip(text, opts.rate).then(
    (clip) => {
      if (mine === turn) play(clip.uri, opts, phone)
    },
    () => {
      if (mine === turn) phone()
    },
  )
}

function play(uri: string, opts: SayOptions, fallback: () => void) {
  const mine = turn
  let p: AudioPlayer
  try {
    p = createAudioPlayer(uri)
  } catch {
    return fallback()
  }
  player = p
  p.addListener('playbackStatusUpdate', (status) => {
    if (!status.didJustFinish || mine !== turn) return
    player = null
    // Released after the event, not inside the player's own callback.
    setTimeout(() => p.remove(), 0)
    opts.onDone?.()
  })
  p.play()
}

/** Makes the clip ahead of time, so it plays at once later. Does nothing for the phone voice. */
export function prepareSpeech(text: string, opts: SayOptions) {
  if (usesThorsten(opts)) prepareThorsten(text, opts.rate)
}

/** speak, with the settings' voice and speed; loads Thorsten when the screen opens. */
export function useSay(): (text: string) => void {
  const { speechRate, voiceURI, voiceEngine } = useSettings()
  useEffect(() => {
    if (voiceEngine === 'thorsten') warmUpThorsten()
  }, [voiceEngine])
  useEffect(() => () => stopSpeaking(), [])
  return useCallback((text: string) => speak(text, { engine: voiceEngine, voice: voiceURI, rate: speechRate }), [speechRate, voiceURI, voiceEngine])
}
