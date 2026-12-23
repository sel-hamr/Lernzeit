import type { Settings } from '@lernzeit/core/types'
import type { LanguageCode } from '@lernzeit/core/languages'
import { withoutThorsten } from '@lernzeit/core/voices'
import { OPENROUTER_CHOICE, type SpeechMaterial } from '@lernzeit/core/openRouterVoices'
import { db, KV_KEYS, type LernzeitDB } from '@/db/db'
import { browserSpeak, browserStop } from '@/lib/speech'
import { openRouterClip } from './openRouterVoices'

export interface VoiceOptions {
  /** The Learning language of the text: only a voice of it reads the text. */
  language: LanguageCode
  /** The browser voice chosen for that language, or OPENROUTER_CHOICE; none means automatic. */
  voiceURI?: string
  rate?: number
  /** Whose text it is: only Library audio is kept in the cloud. Library unless said. */
  material?: SpeechMaterial
}

/** The voice settings every speaker uses, for text in `language`. */
export function voiceOptions(settings: Pick<Settings, 'voices' | 'speechRate'>, language: LanguageCode): VoiceOptions {
  return { language, voiceURI: settings.voices[language], rate: settings.speechRate }
}

let playing: HTMLAudioElement | null = null
// Bumped by every speak or stop, so speech that waited for the voices or a clip never starts over newer audio.
let turn = 0

export function stopSpeaking() {
  turn++
  browserStop()
  if (playing) {
    playing.pause()
    URL.revokeObjectURL(playing.src)
    playing = null
  }
}

/**
 * Reads text in its Learning language: with its OpenRouter voice when that is chosen and the cloud
 * makes the audio and the browser plays it, else with the browser's voice for it. Resolves false, having said nothing, when
 * the browser has no voice of that language: audio that plays by itself stays silent, and a speaker
 * button says so (useSay).
 */
export async function speak(text: string, opts: VoiceOptions): Promise<boolean> {
  stopSpeaking()
  const mine = turn
  if (opts.voiceURI === OPENROUTER_CHOICE && text.trim()) {
    const clip = await openRouterClip(text, opts.language, opts.material ?? 'library').catch(() => undefined)
    if (mine !== turn) return true
    if (clip && (await play(clip, opts.rate))) return true
    if (mine !== turn) return true
  }
  return browserSpeak(text, opts, () => mine === turn)
}

/** Plays a clip at the speed from Settings. False when the browser will not play it (blocked, or it cannot decode it). */
async function play(clip: Blob, rate = 1): Promise<boolean> {
  const audio = new Audio(URL.createObjectURL(clip))
  // Speed without changing the pitch, like the browser voice.
  audio.preservesPitch = true
  audio.playbackRate = rate
  const release = () => {
    URL.revokeObjectURL(audio.src)
    if (playing === audio) playing = null
  }
  audio.onended = release
  playing = audio
  try {
    await audio.play()
    return true
  } catch {
    release()
    return false
  }
}

/** The Thorsten voice's offline model, in the origin private file system, put there by piper-tts-web. */
const THORSTEN_FOLDER = 'piper'
/** The service worker's cache of the Thorsten runtime (ONNX and the phonemizer). */
const THORSTEN_CACHE = 'voice-runtime'
/** Saved clips were keyed by voice, then text (clips.ts). */
const THORSTEN_CLIPS = 'de_DE-thorsten-medium:'

/**
 * Deletes what the offline Thorsten voice left in this browser: its model, its runtime, its saved
 * clips and its settings. A User who had it on gets the browser voice. Safe to run on every start.
 */
export async function removeThorsten(database: LernzeitDB = db): Promise<void> {
  await database.clips.where('key').startsWith(THORSTEN_CLIPS).delete()
  await database.transaction('rw', database.kv, async () => {
    const row = await database.kv.get(KV_KEYS.deviceSettings)
    const cleaned = withoutThorsten(row?.value)
    if (cleaned) await database.kv.put({ key: KV_KEYS.deviceSettings, value: cleaned })
  })
  if (typeof caches !== 'undefined') await caches.delete(THORSTEN_CACHE).catch(() => false)
  const root = await navigator.storage?.getDirectory?.().catch(() => undefined)
  // Missing once it was removed, which is the usual case.
  await root?.removeEntry(THORSTEN_FOLDER, { recursive: true }).catch(() => undefined)
}
