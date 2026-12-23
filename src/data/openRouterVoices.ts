/*
 * OpenRouter voices on the web (docs/voice.md): which languages the cloud reads, and their audio.
 * Every clip is saved on this device (clips.ts) under a name with its voice, so it plays again
 * offline; Library audio is also kept in the cloud for every User (worker/src/voices.ts).
 */
import { useEffect, useState } from 'react'
import type { LanguageCode } from '@lernzeit/core/languages'
import { openRouterClipVoice, readOpenRouterVoices, type OpenRouterVoices, type SpeechMaterial } from '@lernzeit/core/openRouterVoices'
import { db, type LernzeitDB } from '@/db/db'
import { openRouterSpeech, openRouterVoices, SignedOutError } from '@/sync/api'
import { readRole } from '@/sync/role'
import { clipKey, readClip, saveClip } from './clips'

/** `meta` key of the voices the cloud last offered, so saved clips play offline. */
export const OPENROUTER_VOICES_KEY = 'openRouterVoices'

let asking: Promise<OpenRouterVoices> | null = null

/**
 * The voices the cloud offers, asked once a page load; `fresh` asks again. Offline it is the last
 * answer. Signed out, or with no cloud account here, there are none.
 */
export function offeredVoices(fresh = false, database: LernzeitDB = db): Promise<OpenRouterVoices> {
  if (fresh || !asking) asking = askCloud(database)
  return asking
}

async function askCloud(database: LernzeitDB): Promise<OpenRouterVoices> {
  if (!(await readRole(database))) return {}
  try {
    const voices = readOpenRouterVoices((await openRouterVoices()).voices)
    await database.meta.put({ key: OPENROUTER_VOICES_KEY, value: voices })
    return voices
  } catch (error) {
    if (error instanceof SignedOutError) return {}
    return readOpenRouterVoices((await database.meta.get(OPENROUTER_VOICES_KEY))?.value)
  }
}

/** The voices the cloud offers; `fresh` asks again when the component mounts, as Settings does. */
export function useOpenRouterVoices(fresh = false): OpenRouterVoices {
  const [voices, setVoices] = useState<OpenRouterVoices>({})
  useEffect(() => {
    let live = true
    void offeredVoices(fresh).then((v) => live && setVoices(v))
    return () => {
      live = false
    }
  }, [fresh])
  return voices
}

// Clips being made, so two speaker presses share one request.
const making = new Map<string, Promise<Blob | undefined>>()

/**
 * OpenRouter's audio of `text` in `language`: a clip saved here, or new audio from the cloud, then
 * saved here. Undefined when the language has no OpenRouter voice, or the cloud cannot make it (no
 * internet, OpenRouter failed, the day's limit reached): the device voice reads then.
 */
export async function openRouterClip(text: string, language: LanguageCode, material: SpeechMaterial, database: LernzeitDB = db): Promise<Blob | undefined> {
  const voice = (await offeredVoices(false, database))[language]
  if (!voice || !text.trim()) return undefined
  const key = clipKey(openRouterClipVoice(language, voice), text)
  const saved = await readClip(key, database)
  if (saved) return saved
  let job = making.get(key)
  if (!job) {
    job = openRouterSpeech(language, text.trim(), material)
      .then(async (blob) => {
        await saveClip(key, blob, database)
        return blob
      })
      .catch(() => undefined)
      .finally(() => making.delete(key))
    making.set(key, job)
  }
  return job
}
