/*
 * OpenRouter voices on Android (docs/android-voice.md): which languages the cloud reads, and their
 * audio. Every clip is saved on the phone under a file name with its voice, so it plays again
 * offline; Library audio is also kept in the cloud for every User (worker/src/voices.ts). The root
 * layout connects this to the app's cloud client; until then, and in tests that do not, no OpenRouter
 * voice is offered and the phone's own voices read.
 */
import type { LanguageCode } from '@lernzeit/core/languages'
import { openRouterClipVoice, readOpenRouterVoices, type OpenRouterVoices, type SpeechMaterial } from '@lernzeit/core/openRouterVoices'
import { useEffect, useState } from 'react'
import { readAccount } from './account'
import { SignedOutError, type Api } from './api'
import type { LocalLibrary } from './store/library'

/** Saved clips, by file name. */
export interface ClipFiles {
  /** The clip's URI when it is saved. */
  find(name: string): string | undefined
  /** Saves the clip, makes room for it, and returns its URI. */
  save(name: string, bytes: Uint8Array): Promise<string>
}

export interface OpenRouterConnection {
  api: Pick<Api, 'openRouterVoices' | 'openRouterSpeech'>
  library: LocalLibrary
  files: ClipFiles
}

/** `meta` key of the voices the cloud last offered, so saved clips play offline. */
export const OPENROUTER_VOICES_KEY = 'openRouterVoices'

let connection: OpenRouterConnection | undefined
let asking: Promise<OpenRouterVoices> | null = null
const making = new Map<string, Promise<string | undefined>>()

/** Lets speech use the cloud; nothing to forget it again. */
export function connectOpenRouter(next?: OpenRouterConnection): void {
  connection = next
  asking = null
  making.clear()
}

/**
 * The voices the cloud offers, asked once a session; `fresh` asks again. Offline it is the last
 * answer. Signed out there are none.
 */
export function offeredVoices(fresh = false): Promise<OpenRouterVoices> {
  if (fresh || !asking) asking = askCloud()
  return asking
}

async function askCloud(): Promise<OpenRouterVoices> {
  const c = connection
  if (!c || !readAccount(c.library)) return {}
  try {
    const voices = readOpenRouterVoices((await c.api.openRouterVoices()).voices)
    c.library.setMeta(OPENROUTER_VOICES_KEY, voices)
    return voices
  } catch (error) {
    if (error instanceof SignedOutError) return {}
    return readOpenRouterVoices(c.library.getMeta(OPENROUTER_VOICES_KEY))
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

/** Two 32-bit FNV-1a hashes of the text: a short name that is safe in a path. */
function hash(text: string): string {
  let a = 0x811c9dc5
  let b = 0x01000193 ^ text.length
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193) >>> 0
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0
  }
  return a.toString(36) + b.toString(36)
}

/** A clip's file name: its voice, readable, then the text's hash, so the same word in two languages is two files. */
export function clipFileName(voice: string, text: string): string {
  return `${voice.replace(/[^A-Za-z0-9.-]+/g, '_')}_${hash(text.trim())}.mp3`
}

/**
 * The URI of OpenRouter's audio of `text` in `language`: a clip saved on the phone, or new audio from
 * the cloud, then saved. Undefined when the language has no OpenRouter voice, or the cloud cannot
 * make it (no internet, OpenRouter failed, the day's limit reached): the phone voice reads then.
 */
export async function openRouterClip(text: string, language: LanguageCode, material: SpeechMaterial): Promise<string | undefined> {
  const c = connection
  const voice = (await offeredVoices())[language]
  if (!c || !voice || !text.trim()) return undefined
  const name = clipFileName(openRouterClipVoice(language, voice), text)
  const saved = c.files.find(name)
  if (saved) return saved
  let job = making.get(name)
  if (!job) {
    job = c.api
      .openRouterSpeech(language, text.trim(), material)
      .then(({ bytes }) => c.files.save(name, new Uint8Array(bytes)))
      .catch(() => undefined)
      .finally(() => making.delete(name))
    making.set(name, job)
  }
  return job
}
