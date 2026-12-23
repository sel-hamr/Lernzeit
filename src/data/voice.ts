import type { Settings } from '@lernzeit/core/types'
import type { LanguageCode } from '@lernzeit/core/languages'
import { withoutThorsten } from '@lernzeit/core/voices'
import { db, KV_KEYS, type LernzeitDB } from '@/db/db'
import { browserSpeak, browserStop } from '@/lib/speech'

export interface VoiceOptions {
  /** The Learning language of the text: only a voice of it reads the text. */
  language: LanguageCode
  /** The browser voice chosen for that language; none means automatic. */
  voiceURI?: string
  rate?: number
}

/** The voice settings every speaker uses, for text in `language`. */
export function voiceOptions(settings: Pick<Settings, 'voices' | 'speechRate'>, language: LanguageCode): VoiceOptions {
  return { language, voiceURI: settings.voices[language], rate: settings.speechRate }
}

// Bumped by every speak or stop, so speech that waited for the voices never starts over newer audio.
let turn = 0

export function stopSpeaking() {
  turn++
  browserStop()
}

/**
 * Reads text in its Learning language with the browser's voice for it. Resolves false, having said
 * nothing, when the browser has no voice of that language: audio that plays by itself stays silent,
 * and a speaker button says so (useSay).
 */
export function speak(text: string, opts: VoiceOptions): Promise<boolean> {
  stopSpeaking()
  const mine = turn
  return browserSpeak(text, opts, () => mine === turn)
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
