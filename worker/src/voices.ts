/**
 * OpenRouter voices (docs/languages.md, "Voices"). The apps ask here and the Worker asks OpenRouter
 * with the owner's key, which never leaves the Worker. The model and each language's voice are
 * environment variables (env.ts); with no key, or no voice for a language, it is not offered.
 *
 * Library audio is made once and kept in D1 (`blobs`, partition VOICES) for every User; a Sentence's
 * is not kept here, as Sentences are private. Each User may have 20,000 characters of new audio made
 * a day (`speech_usage`); audio kept here costs nothing.
 */
import { Hono } from 'hono'
import { LEARNING_LANGUAGES, learningLanguage, type LanguageCode } from '@lernzeit/core/languages'
import {
  DAILY_SPEECH_CHARACTERS,
  MAX_SPEECH_CHARACTERS,
  speechCharacters,
  speechDay,
  type OpenRouterVoice,
  type OpenRouterVoices,
} from '@lernzeit/core/openRouterVoices'
import { requireUser } from './auth.ts'
import type { AppEnv, Env } from './env.ts'
import { jsonFields, requireJson } from './http.ts'
import { VOICES } from './partition.ts'

export const OPENROUTER_SPEECH_URL = 'https://openrouter.ai/api/v1/audio/speech'

/** D1 keeps at most 2 MB in a row; longer audio is sent but not kept. */
const MAX_KEPT_AUDIO_BYTES = 1_900_000

/** How long OpenRouter may take before the device voice reads instead. */
const OPENROUTER_TIMEOUT = 30_000

const VOICE_VARS: Record<LanguageCode, 'OPENROUTER_VOICE_DE' | 'OPENROUTER_VOICE_FR' | 'OPENROUTER_VOICE_EN'> = {
  de: 'OPENROUTER_VOICE_DE',
  fr: 'OPENROUTER_VOICE_FR',
  en: 'OPENROUTER_VOICE_EN',
}

/** The voice of each language that is offered: those with a voice set, when the key and the model are set too. */
export function offeredVoices(env: Env): OpenRouterVoices {
  const model = env.OPENROUTER_MODEL?.trim()
  const offered: OpenRouterVoices = {}
  if (!env.OPENROUTER_API_KEY?.trim() || !model) return offered
  for (const { code } of LEARNING_LANGUAGES) {
    const voice = env[VOICE_VARS[code]]?.trim()
    if (voice) offered[code] = { model, voice }
  }
  return offered
}

/** The id of kept audio: the model, voice, language and text, hashed, so a new model or voice is made again. */
async function audioId({ model, voice }: OpenRouterVoice, code: LanguageCode, text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode([model, voice, code, text].join('\n')))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Counts `characters` toward the User's day, unless it would pass the limit. Rows of past days go in
 * the same batch, so the table holds one day.
 */
async function spend(db: D1Database, userId: string, day: string, characters: number): Promise<boolean> {
  const [, counted] = await db.batch([
    db.prepare('DELETE FROM speech_usage WHERE day < ?1').bind(day),
    db
      .prepare(
        `INSERT INTO speech_usage (user_id, day, characters) VALUES (?1, ?2, ?3)
         ON CONFLICT (user_id, day) DO UPDATE SET characters = characters + excluded.characters
         WHERE speech_usage.characters + excluded.characters <= ?4`,
      )
      .bind(userId, day, characters, DAILY_SPEECH_CHARACTERS),
  ])
  return counted.meta.changes > 0
}

/** Gives back characters spent on audio OpenRouter did not make. */
async function refund(db: D1Database, userId: string, day: string, characters: number): Promise<void> {
  await db.prepare('UPDATE speech_usage SET characters = MAX(0, characters - ?3) WHERE user_id = ?1 AND day = ?2').bind(userId, day, characters).run()
}

/**
 * What OpenRouter is asked. Gemini's voices make no MP3, and they guess the language from the text: a
 * lone French "table" is read as English. So Gemini is asked for WAV and told the language. Other
 * models have a voice per language, and some refuse `instructions`.
 */
function speechRequest({ model, voice }: OpenRouterVoice, code: LanguageCode, text: string) {
  if (!model.startsWith('google/gemini-')) return { model, voice, input: text, response_format: 'mp3' }
  const instructions = `Native ${learningLanguage(code).name} pronunciation, clear and natural, as a language teacher.`
  return { model, voice, input: text, instructions, response_format: 'wav' }
}

/** Asks OpenRouter to read the text. Undefined when it fails or does not answer in time. */
async function askOpenRouter(key: string, voice: OpenRouterVoice, code: LanguageCode, text: string): Promise<{ bytes: ArrayBuffer; type: string } | undefined> {
  try {
    const response = await fetch(OPENROUTER_SPEECH_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(speechRequest(voice, code, text)),
      signal: AbortSignal.timeout(OPENROUTER_TIMEOUT),
    })
    if (!response.ok) {
      console.warn('OpenRouter speech failed', response.status, (await response.text().catch(() => '')).slice(0, 300))
      return undefined
    }
    const type = (response.headers.get('Content-Type') ?? '').split(';')[0].trim()
    const bytes = await response.arrayBuffer()
    if (!bytes.byteLength || !type.startsWith('audio/')) return undefined
    return { bytes, type }
  } catch (error) {
    console.warn('OpenRouter speech failed', error)
    return undefined
  }
}

const audioResponse = (bytes: ArrayBuffer | number[], type: string) =>
  new Response(new Uint8Array(bytes), { headers: { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' } })

export const voices = new Hono<AppEnv>()

voices.use('*', requireUser)

/** The voice of each language that OpenRouter reads. */
voices.get('/', (c) => c.json({ voices: offeredVoices(c.env) }))

/**
 * The audio of `text` in `language`: kept audio when there is some, else new audio from OpenRouter,
 * counted toward the User's day and kept when `library` is true. 404 when the language has no
 * OpenRouter voice, 429 once the day's characters are spent, 502 when OpenRouter fails.
 */
voices.post('/speech', requireJson, async (c) => {
  const { language, text, library } = await jsonFields(c)
  const code = LEARNING_LANGUAGES.find((l) => l.code === language)?.code
  if (!code) return c.json({ error: 'Send a language: de, fr or en.' }, 400)
  if (typeof text !== 'string' || !text.trim()) return c.json({ error: 'Send the text to read.' }, 400)
  const characters = speechCharacters(text)
  if (characters > MAX_SPEECH_CHARACTERS) return c.json({ error: `OpenRouter reads at most ${MAX_SPEECH_CHARACTERS} characters at a time.` }, 413)
  const voice = offeredVoices(c.env)[code]
  if (!voice) return c.json({ error: `No OpenRouter voice for ${learningLanguage(code).name}.` }, 404)

  const db = c.env.DB
  const id = await audioId(voice, code, text.trim())
  const kept = await db.prepare('SELECT type, bytes FROM blobs WHERE owner = ? AND id = ?').bind(VOICES, id).first<{ type: string; bytes: ArrayBuffer | number[] }>()
  if (kept) return audioResponse(kept.bytes, kept.type)

  const userId = c.get('userId')
  const day = speechDay(Date.now())
  if (!(await spend(db, userId, day, characters))) {
    return c.json({ error: `Today's ${DAILY_SPEECH_CHARACTERS.toLocaleString('en')} characters of OpenRouter audio are used up. The device voice reads until tomorrow.` }, 429)
  }
  const made = await askOpenRouter(c.env.OPENROUTER_API_KEY!.trim(), voice, code, text.trim())
  if (!made) {
    await refund(db, userId, day, characters)
    return c.json({ error: 'OpenRouter could not read the text.' }, 502)
  }
  if (library === true && made.bytes.byteLength <= MAX_KEPT_AUDIO_BYTES) {
    await db.prepare('INSERT OR IGNORE INTO blobs (owner, id, type, bytes) VALUES (?, ?, ?, ?)').bind(VOICES, id, made.type, made.bytes).run()
  }
  return audioResponse(made.bytes, made.type)
})
