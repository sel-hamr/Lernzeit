/*
 * The offline Thorsten voice: Piper's de_DE-thorsten-medium, run on the phone by sherpa-onnx. The
 * model (67 MB) is downloaded once from the sherpa-onnx releases into the document directory; made
 * clips are WAV files in the cache directory, one per text and speed, so a text is only made once.
 * See docs/android-voice.md.
 */
import { Directory, File, Paths } from 'expo-file-system'
import { useSyncExternalStore } from 'react'
import { fileModelPath } from 'react-native-sherpa-onnx'
import { extractArchive } from 'react-native-sherpa-onnx/extraction'
import { createTTS, saveAudioToFile, type TtsEngine } from 'react-native-sherpa-onnx/tts'

export const THORSTEN_MODEL = 'vits-piper-de_DE-thorsten-medium'
export const THORSTEN_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${THORSTEN_MODEL}.tar.bz2`
/** The archive's size, for the Settings hint. */
export const THORSTEN_MB = 67

export type ThorstenStatus = { state: 'none' } | { state: 'downloading'; progress: number } | { state: 'ready' } | { state: 'error'; message: string }

// ---------------------------------------------------------------- Files

const voicesDir = () => new Directory(Paths.document, 'voices')
const modelDir = () => new Directory(voicesDir(), THORSTEN_MODEL)
const readyMark = () => new File(voicesDir(), `${THORSTEN_MODEL}.ready`)
const archiveFile = () => new File(Paths.cache, `${THORSTEN_MODEL}.tar.bz2`)
const clipsDir = () => new Directory(Paths.cache, 'voice-clips')

/** sherpa-onnx takes plain paths, expo-file-system gives file:// URIs. */
export const plainPath = (uri: string) => decodeURIComponent(uri.replace(/^file:\/\//, '')).replace(/\/$/, '')

// ---------------------------------------------------------------- Status

let status: ThorstenStatus | null = null
const listeners = new Set<() => void>()

function setStatus(next: ThorstenStatus) {
  status = next
  listeners.forEach((l) => l())
}

export function thorstenStatus(): ThorstenStatus {
  if (!status) status = safeExists(readyMark()) ? { state: 'ready' } : { state: 'none' }
  return status
}

export const isThorstenReady = () => thorstenStatus().state === 'ready'

export function useThorstenStatus(): ThorstenStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    thorstenStatus,
    thorstenStatus,
  )
}

function safeExists(f: File | Directory): boolean {
  try {
    return f.exists
  } catch {
    return false
  }
}

function safeDelete(f: File | Directory) {
  try {
    if (f.exists) f.delete()
  } catch {
    // Already gone, or the OS cleared the cache.
  }
}

// ---------------------------------------------------------------- Engine

let engine: Promise<TtsEngine> | null = null
// One clip at a time: the native engine is one instance, and a queue keeps the order of requests.
let queue: Promise<unknown> = Promise.resolve()

function loadEngine(): Promise<TtsEngine> {
  if (!engine) {
    engine = createTTS({ modelPath: fileModelPath(plainPath(modelDir().uri)), modelType: 'vits', numThreads: 2 })
    engine.catch(() => (engine = null))
  }
  return engine
}

async function unloadEngine() {
  const e = engine
  engine = null
  await e?.then((x) => x.destroy()).catch(() => undefined)
}

/** Loads the model in the background, for screens that will speak soon. */
export function warmUpThorsten() {
  if (isThorstenReady()) void loadEngine().catch(() => undefined)
}

// ---------------------------------------------------------------- Clips

/** Two 32-bit FNV-1a hashes of the text, a short safe file name. */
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

/** The speed is part of the clip: sherpa-onnx speaks slower or faster, the pitch stays. */
const roundRate = (rate: number) => Math.round(Math.min(2, Math.max(0.5, rate)) * 100) / 100

export function clipFile(text: string, rate: number): File {
  const r = roundRate(rate)
  return new File(clipsDir(), `${hash(`${r}|${text.trim()}`)}.wav`)
}

const making = new Map<string, Promise<File>>()
let pruned = false

/** The clip of this text at this speed: a saved one, or a new one. Throws when the voice is not ready or fails. */
export function thorstenClip(text: string, rate: number): Promise<File> {
  const file = clipFile(text, rate)
  if (safeExists(file)) return Promise.resolve(file)
  const key = file.uri
  let job = making.get(key)
  if (!job) {
    job = (async () => {
      if (!isThorstenReady()) throw new Error('The Thorsten voice is not downloaded.')
      const tts = await loadEngine()
      const run = queue.then(async () => {
        const dir = clipsDir()
        if (!safeExists(dir)) dir.create({ intermediates: true, idempotent: true })
        const audio = await tts.generateSpeech(text.trim(), { sid: 0, speed: roundRate(rate) })
        await saveAudioToFile(audio, plainPath(file.uri))
        return file
      })
      queue = run.catch(() => undefined)
      const made = await run
      if (!pruned) {
        pruned = true
        pruneClips()
      }
      return made
    })().finally(() => making.delete(key))
    making.set(key, job)
  }
  return job
}

/** Makes the clip ahead of time, so it plays at once later. */
export function prepareThorsten(text: string, rate: number) {
  if (isThorstenReady() && text.trim()) void thorstenClip(text, rate).catch(() => undefined)
}

const CLIPS_LIMIT = 80 * 1024 * 1024

/** Keeps saved clips under 80 MB, least recently made dropped first. */
function pruneClips() {
  try {
    const dir = clipsDir()
    if (!dir.exists) return
    const files = dir.list().filter((f): f is File => f instanceof File)
    let total = files.reduce((n, f) => n + (f.size ?? 0), 0)
    if (total <= CLIPS_LIMIT) return
    files.sort((x, y) => (x.modificationTime ?? 0) - (y.modificationTime ?? 0))
    for (const f of files) {
      if (total <= CLIPS_LIMIT * 0.75) break
      total -= f.size ?? 0
      safeDelete(f)
    }
  } catch {
    // Pruning is housekeeping; speaking goes on.
  }
}

// ---------------------------------------------------------------- Download and remove

let downloading: AbortController | null = null

/**
 * Downloads and unpacks the model, then makes one clip to check it. A failed or broken download
 * leaves nothing behind. Resolves true when the voice is ready.
 */
export async function downloadThorsten(): Promise<boolean> {
  if (isThorstenReady()) return true
  if (downloading) return false
  const abort = new AbortController()
  downloading = abort
  setStatus({ state: 'downloading', progress: 0 })
  const archive = archiveFile()
  try {
    safeDelete(archive)
    await File.downloadFileAsync(THORSTEN_URL, archive, {
      idempotent: true,
      signal: abort.signal,
      onProgress: ({ bytesWritten, totalBytes }) => {
        const total = totalBytes > 0 ? totalBytes : THORSTEN_MB * 1024 * 1024
        setStatus({ state: 'downloading', progress: Math.min(0.9, (bytesWritten / total) * 0.9) })
      },
    })
    const dir = voicesDir()
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true })
    safeDelete(modelDir())
    const result = await extractArchive(
      { modelId: THORSTEN_MODEL, archivePath: plainPath(archive.uri), format: 'tar.bz2' },
      plainPath(dir.uri),
      { signal: abort.signal, onProgress: (e) => setStatus({ state: 'downloading', progress: 0.9 + (e.percent / 100) * 0.09 }) },
    )
    if (!result.success) throw new Error('Unpacking the voice stopped.')
    safeDelete(archive)
    if (!safeExists(new File(modelDir(), 'tokens.txt'))) throw new Error('The download is incomplete.')
    // Load it and make one clip: a broken model fails here, not on the first card.
    await unloadEngine()
    const tts = await loadEngine()
    await tts.generateSpeech('Hallo', { sid: 0, speed: 1 })
    readyMark().write(new Date().toISOString())
    setStatus({ state: 'ready' })
    return true
  } catch (e) {
    await unloadEngine()
    safeDelete(archive)
    safeDelete(modelDir())
    safeDelete(readyMark())
    if (abort.signal.aborted) setStatus({ state: 'none' })
    else setStatus({ state: 'error', message: e instanceof Error ? e.message : String(e) })
    return false
  } finally {
    downloading = null
  }
}

export function cancelThorstenDownload() {
  downloading?.abort()
}

/** Deletes the model and every saved clip. */
export async function removeThorsten() {
  downloading?.abort()
  await unloadEngine()
  safeDelete(readyMark())
  safeDelete(modelDir())
  safeDelete(clipsDir())
  safeDelete(archiveFile())
  setStatus({ state: 'none' })
}
