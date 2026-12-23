/*
 * The Worker's API from the phone, as the web's src/sync/api.ts but over an absolute URL and with
 * the device token as `Authorization: Bearer` instead of a cookie. Every call throws OfflineError
 * when the request cannot be made or gets no answer in time, SignedOutError on 401 (after telling
 * `onSignedOut`), UpdateNeededError on 426, ResyncNeededError on a 409 that asks for a resync, and
 * ApiError on any other refusal, with the server's message. Every sync request carries the app's
 * sync version. Images go as bytes; reading and writing files is the caller's.
 */
import { SYNC_VERSION, SYNC_VERSION_HEADER, UPDATE_NEEDED, type PullResponse, type PushResponse, type SyncChange } from '@lernzeit/core/sync'
import { isResync } from '@lernzeit/core/syncRules'
import type { Role } from '@lernzeit/core/roles'
import type { LanguageCode } from '@lernzeit/core/languages'
import { openRouterSpeechBody, type SpeechMaterial } from '@lernzeit/core/openRouterVoices'

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** The token is gone or never was: sign in again. */
export class SignedOutError extends ApiError {
  constructor(message = 'Signed out') {
    super(401, message)
    this.name = 'SignedOutError'
  }
}

/** The cloud went back in time past this device's cursor: this device has to merge its library in again. */
export class ResyncNeededError extends ApiError {
  constructor(message = 'Resync needed') {
    super(409, message)
    this.name = 'ResyncNeededError'
  }
}

/** This app is too old to sync: the Worker's sync version was raised (`SYNC_VERSION` in core). Nothing is lost; it syncs again once updated. */
export class UpdateNeededError extends ApiError {
  constructor(message = UPDATE_NEEDED) {
    super(426, message)
    this.name = 'UpdateNeededError'
  }
}

/** The request did not reach the server, or got no answer in time. */
export class OfflineError extends Error {
  constructor(cause?: unknown) {
    super('Offline', { cause })
    this.name = 'OfflineError'
  }
}


export interface AuthStatus {
  signedIn: boolean
  email?: string
  role?: Role
}

export interface ApiImage {
  bytes: ArrayBuffer
  /** The MIME type the server stored it with. */
  type: string
}

/** An app connected to the Lernzeit connector (/mcp), such as Claude. Only its name and date leave the cloud. */
export interface ConnectedApp {
  id: string
  clientName: string
  /** When it was connected, in ms. */
  createdAt: number
}

export interface ApiOptions {
  /** The cloud's address, e.g. https://lernzeit.selhamr9.workers.dev. */
  baseUrl: string
  /** The device token (from secure storage), null when signed out. */
  getToken: () => Promise<string | null> | string | null
  /** Called, with the token the call sent, when an authenticated call is answered 401. The app deletes the account and token there. */
  onSignedOut?: (sentToken: string | null) => void
  fetch?: typeof fetch
}

/** How long a call may take, answer and body included. */
const JSON_TIMEOUT = 30_000
const IMAGE_TIMEOUT = 120_000
/** The Worker waits 30 s for OpenRouter; past that the phone voice reads. */
const SPEECH_TIMEOUT = 35_000

export interface Api {
  /** A wrong email or password is an ApiError with status 401, not SignedOutError. */
  login(email: string, password: string, deviceName: string): Promise<{ email: string; role?: Role; token: string }>
  logout(): Promise<void>
  authStatus(): Promise<AuthStatus>
  push(changes: SyncChange[]): Promise<PushResponse>
  /** One page of changes after `cursor`; the empty cursor starts from the beginning. */
  pull(cursor: string): Promise<PullResponse>
  putImage(id: string, bytes: Uint8Array | ArrayBuffer, type: string): Promise<void>
  getImage(id: string): Promise<ApiImage>
  /**
   * Empties the cloud's Library and this User's Progress, with every image (Admins only); resolves
   * with the cloud's clock. A restore names the backup's cards in `keepCards`, so everyone's Progress on them stays.
   */
  reset(keepCards?: string[]): Promise<{ at: number }>
  /** Empties this User's Progress in the cloud and leaves the Library alone; resolves with the cloud's clock. */
  resetProgress(): Promise<{ at: number }>
  /** The connector address to add in Claude: the cloud's own address plus /mcp. */
  mcpInfo(): Promise<{ url: string }>
  /** The apps connected to the connector, newest first. */
  connectedApps(): Promise<ConnectedApp[]>
  /** The voice OpenRouter reads each Learning language with; a language without one is not offered. */
  openRouterVoices(): Promise<{ voices: unknown }>
  /**
   * OpenRouter's audio of `text`, through the Worker. Library audio is kept in the cloud for every
   * User; a Sentence's is not. ApiError 429 once the day's characters are spent.
   */
  openRouterSpeech(language: LanguageCode, text: string, material: SpeechMaterial): Promise<{ bytes: ArrayBuffer; type: string }>
}

type Read<T> = (response: Response) => Promise<T>
const json = <T>(response: Response): Promise<T> => response.json()
const nothing = async () => {}

export function createApi({ baseUrl, getToken, onSignedOut, fetch: fetchImpl }: ApiOptions): Api {
  const root = baseUrl.replace(/\/+$/, '')

  async function exchange<T>(path: string, init: RequestInit, read: Read<T>, authenticated: boolean): Promise<T> {
    const headers = new Headers(init.headers)
    if (path.startsWith('/sync/')) headers.set(SYNC_VERSION_HEADER, String(SYNC_VERSION))
    let sentToken: string | null = null
    if (authenticated) {
      const token = await getToken()
      sentToken = token
      if (token) headers.set('Authorization', `Bearer ${token}`)
    }
    let response: Response
    try {
      response = await (fetchImpl ?? fetch)(`${root}/api${path}`, { ...init, headers })
    } catch (error) {
      throw new OfflineError(error)
    }
    if (response.ok) {
      try {
        return await read(response)
      } catch (error) {
        // The body stopped coming: the connection went, not the answer.
        if (init.signal?.aborted) throw new OfflineError(error)
        throw error
      }
    }
    const body = (await response.json().catch(() => undefined)) as { error?: unknown; resync?: unknown } | undefined
    const message = typeof body?.error === 'string' ? body.error : undefined
    if (response.status === 401 && authenticated) {
      onSignedOut?.(sentToken)
      throw new SignedOutError(message)
    }
    if (response.status === 426) throw new UpdateNeededError(message)
    if (isResync(response.status, body)) throw new ResyncNeededError(message)
    throw new ApiError(response.status, message ?? `The server answered ${response.status}.`)
  }

  async function request<T>(path: string, init: RequestInit, read: Read<T>, { timeout = JSON_TIMEOUT, authenticated = true } = {}): Promise<T> {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    // Raced as well as aborted: the fetch in use may not watch its signal.
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new OfflineError(new Error(`No answer within ${timeout / 1000} s`))
        controller.abort(error)
        reject(error)
      }, timeout)
    })
    try {
      return await Promise.race([exchange(path, { ...init, signal: controller.signal }, read, authenticated), timedOut])
    } finally {
      clearTimeout(timer)
    }
  }

  const post = <T>(path: string, body: unknown, read: Read<T>, authenticated = true) =>
    request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, read, { authenticated })

  return {
    login: (email, password, deviceName) => post('/auth/login', { email, password, device: { name: deviceName } }, json<{ email: string; role?: Role; token: string }>, false),
    async logout() {
      await request('/auth/logout', { method: 'POST' }, nothing)
    },
    authStatus: () => request('/auth/status', {}, json<AuthStatus>),
    reset: (keepCards) => post('/sync/reset', keepCards ? { keepCards } : {}, json<{ at: number }>),
    resetProgress: () => post('/sync/reset-progress', {}, json<{ at: number }>),
    mcpInfo: () => request('/mcp/info', {}, json<{ url: string }>),
    connectedApps: () => request('/mcp/grants', {}, json<ConnectedApp[]>),
    openRouterVoices: () => request('/voices', {}, json<{ voices: unknown }>),
    openRouterSpeech: (language, text, material) =>
      request(
        '/voices/speech',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(openRouterSpeechBody(language, text, material)) },
        async (response) => ({ bytes: await response.arrayBuffer(), type: response.headers.get('Content-Type') ?? 'audio/mpeg' }),
        { timeout: SPEECH_TIMEOUT },
      ),
    push: (changes) => post('/sync/push', { changes }, json<PushResponse>),
    pull: (cursor) => request(`/sync/pull?cursor=${encodeURIComponent(cursor)}`, {}, json<PullResponse>),
    putImage: (id, bytes, type) =>
      request(`/images/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': type }, body: bytes as BodyInit }, nothing, { timeout: IMAGE_TIMEOUT }),
    getImage: (id) =>
      request(
        `/images/${encodeURIComponent(id)}`,
        {},
        async (response) => ({ bytes: await response.arrayBuffer(), type: response.headers.get('Content-Type') ?? 'application/octet-stream' }),
        { timeout: IMAGE_TIMEOUT },
      ),
  }
}
