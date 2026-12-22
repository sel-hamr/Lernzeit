/*
 * The Worker's sync API in memory, for tests: push, pull, the two resets, images and sign-in, with the same
 * rules as worker/src/sync.ts. Newest `updatedAt` wins (a tie goes to the later arrival), each push
 * takes one `seq` for every record it changes, and pulling walks `(seq, tbl, id)` from a cursor. A
 * cursor the database went back past (`timeTravel`) is answered with 409 `{ resync: true }`, and a
 * sync request without the sync version, or while `updateNeeded`, with 426.
 *
 * As on the Worker, Library records are one copy every User shares and every other record is the
 * signed-in User's own Progress (worker/src/partition.ts): `user` says who is signed in, and a pull
 * hands out the Library and that User's Progress only. A User's own state that an older app still
 * keeps on a Library record is left out of it (worker/src/changes.ts).
 */
import {
  LEARNING_LANGUAGE_KEY,
  MAX_IMAGE_BYTES,
  MAX_PULL_CHANGES,
  MAX_PUSH_BYTES,
  MAX_PUSH_CHANGES,
  MAX_RECORD_BYTES,
  SYNC_TABLES,
  SYNC_VERSION,
  SYNC_VERSION_HEADER,
  UPDATE_NEEDED,
  isLibraryTable,
  isSynced,
  maySync,
  recordId,
  type PullResponse,
  type PulledChange,
  type SyncChange,
  type SyncTable,
} from '@lernzeit/core/sync'
import { withoutPersonalFields } from '@lernzeit/core/personal'
import { CARD_PROGRESS_TABLES } from '@lernzeit/core/cardPack'

export interface ServerRecord {
  /** The partition: LIBRARY for a Library record, the User's id for their Progress. */
  owner: string
  tbl: SyncTable
  id: string
  data: unknown | null
  updatedAt: number
  deleted: boolean
  seq: number
}

/** The server's records, image bytes and counter at one moment, for `timeTravel`. */
export interface ServerSnapshot {
  records: Map<string, ServerRecord>
  blobs: Map<string, Blob>
  seq: number
}

export interface TestServer {
  /** Answers the app's `/api` requests. Hand it to `setFetch`. */
  fetch: typeof fetch
  /** Every record by `tbl/id`, tombstones included. */
  records: Map<string, ServerRecord>
  /** Image bytes by id. */
  blobs: Map<string, Blob>
  /** `METHOD /path` of every request answered, in order. */
  requests: string[]
  /** The status of each answer in `requests`, in the same order. */
  statuses: number[]
  email: string
  password: string
  /** While true, every request fails as if the network were down. */
  offline: boolean
  /** While true, this app is too old to sync, as after the Worker's sync version was raised. */
  updateNeeded: boolean
  /** Milliseconds the server's clock runs ahead of this one; reset tombstones carry its time. */
  clockOffset: number
  /** The most changes one pull hands out; lower it to test paging. */
  pageSize: number
  /**
   * Runs before each request is answered, so a test can act while a request is in flight. A
   * Response it returns is the answer instead.
   */
  beforeRequest?: (method: string, path: string) => void | Response | Promise<void | Response>
  /** A reason to refuse one pushed change with 400, as the Worker refuses a change it cannot store. */
  refuseChange?: (change: SyncChange) => string | undefined
  /**
   * The signed-in User's role, 'admin' unless set, as /api/auth/status says it. As a Normal user,
   * as the Worker does, a push holding a Library change and an image upload are refused with 403.
   */
  role: 'admin' | 'normal'
  /** The signed-in User's id, 'owner' (the first Admin) unless set. Their Progress is theirs alone. */
  user: string
  /** Signs in as another User (a Normal user unless `role` says): the next requests push and pull as them. */
  signInAs(user: string, role?: 'admin' | 'normal'): void
  /**
   * As an Admin's `POST /api/sync/reset`: tombstones the Library with its image bytes and the Admin's
   * own Progress, and every other User's Progress on the deleted cards except those in `keepCards`.
   * Both resets keep the current Learning language.
   */
  reset(keepCards?: readonly string[]): number
  /** The body of each `POST /api/sync/reset`, in order. */
  resets: unknown[]
  /** Tombstones every Progress record and keeps the Library, as `POST /api/sync/reset-progress` does. */
  resetProgress(): number
  /** The records, image bytes and counter as they are now. */
  snapshot(): ServerSnapshot
  /** Puts records, image bytes and the counter back to `snapshot`, as a D1 Time Travel restore does. */
  timeTravel(snapshot: ServerSnapshot): void
  signOut(): void
  signIn(): void
  /** The record as the signed-in User sees it: the Library's, or their own Progress. */
  record(tbl: SyncTable, id: string): ServerRecord | undefined
  /** Stores `record` as it is, in the Library or the signed-in User's Progress, as though it had been pushed. */
  put(record: Omit<ServerRecord, 'owner'>): void
}

/** What an app that is up to date sends with each sync request, for a test that calls the server itself. */
export const SYNC_HEADERS = { [SYNC_VERSION_HEADER]: String(SYNC_VERSION) }

/** The partition of the Library, as on the Worker. */
export const LIBRARY = '*library'

const tables = new Set<string>(SYNC_TABLES)
/** The Progress on a card, which goes with it (worker/src/reset.ts). */
const CARD_PROGRESS = new Set<string>(CARD_PROGRESS_TABLES)
const encoder = new TextEncoder()

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const isJson = (request: Request) => (request.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase() === 'application/json'
const partitionOf = (tbl: string, user: string) => (tables.has(tbl) && isLibraryTable(tbl as SyncTable) ? LIBRARY : user)
const keyOf = (owner: string, tbl: string, id: string) => `${owner}|${tbl}/${id}`

type Cursor = [seq: number, tbl: string, id: string]

function encodeCursor(cursor: Cursor): string {
  return btoa(encodeURIComponent(JSON.stringify(cursor)))
}

function decodeCursor(text: string): Cursor {
  return text === '' ? [0, '', ''] : (JSON.parse(decodeURIComponent(atob(text))) as Cursor)
}

function after(record: ServerRecord, [seq, tbl, id]: Cursor): boolean {
  if (record.seq !== seq) return record.seq > seq
  if (record.tbl !== tbl) return record.tbl > tbl
  return record.id > id
}

function byPosition(a: ServerRecord, b: ServerRecord): number {
  if (a.seq !== b.seq) return a.seq - b.seq
  if (a.tbl !== b.tbl) return a.tbl < b.tbl ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

export function createTestServer(): TestServer {
  let seq = 0
  let signedIn = true
  const isOwnReset = (record: ServerRecord) => record.owner === server.user && !(record.tbl === 'kv' && record.id === LEARNING_LANGUAGE_KEY)

  const server: TestServer = {
    records: new Map(),
    blobs: new Map(),
    requests: [],
    statuses: [],
    email: 'owner@lernzeit.test',
    password: 'test-password',
    offline: false,
    updateNeeded: false,
    clockOffset: 0,
    pageSize: MAX_PULL_CHANGES,
    role: 'admin',
    user: 'owner',
    signInAs(user, role = 'normal') {
      server.user = user
      server.role = role
      signedIn = true
    },
    resets: [],
    reset(keepCards = []) {
      const kept = new Set(keepCards)
      const onDeletedCard = (record: ServerRecord) =>
        CARD_PROGRESS.has(record.tbl) && !kept.has(String((record.data as { cardId?: unknown } | null)?.cardId))
      const at = tombstone((record) => record.owner === LIBRARY || isOwnReset(record) || onDeletedCard(record))
      server.blobs.clear()
      return at
    },
    resetProgress() {
      return tombstone(isOwnReset)
    },
    snapshot() {
      return { records: structuredClone(server.records), blobs: new Map(server.blobs), seq }
    },
    timeTravel(snapshot) {
      server.records = structuredClone(snapshot.records)
      server.blobs = new Map(snapshot.blobs)
      seq = snapshot.seq
    },
    signOut() {
      signedIn = false
    },
    signIn() {
      signedIn = true
    },
    record(tbl, id) {
      return server.records.get(keyOf(partitionOf(tbl, server.user), tbl, id))
    },
    put(record) {
      const owner = partitionOf(record.tbl, server.user)
      server.records.set(keyOf(owner, record.tbl, record.id), { ...record, owner })
    },
    fetch: async (input, init) => {
      if (server.offline) throw new TypeError('fetch failed')
      const request = new Request(new URL(input instanceof Request ? input.url : String(input), 'http://lernzeit.test'), init)
      const url = new URL(request.url)
      server.requests.push(`${request.method} ${url.pathname}`)
      const response = (await server.beforeRequest?.(request.method, url.pathname)) || (await handle(request, url))
      server.statuses.push(response.status)
      return response
    },
  }

  /** Tombstones the live records `which` picks, with one new seq. Returns the server's time. */
  function tombstone(which: (record: ServerRecord) => boolean): number {
    const at = Date.now() + server.clockOffset
    seq++
    for (const record of server.records.values()) {
      if (!record.deleted && which(record)) Object.assign(record, { data: null, deleted: true, updatedAt: at, seq })
    }
    return at
  }

  async function handle(request: Request, url: URL): Promise<Response> {
    const route = `${request.method} ${url.pathname}`
    if (route === 'GET /api/auth/status') return json(signedIn ? { signedIn: true, email: server.email, role: server.role } : { signedIn: false })
    if (route === 'POST /api/auth/login') {
      if (!isJson(request)) return json({ error: 'Send JSON (Content-Type: application/json).' }, 415)
      const body = (await request.json()) as { email?: string; password?: string }
      if (body.email?.trim().toLowerCase() !== server.email || body.password !== server.password) return json({ error: 'Wrong email or password' }, 401)
      signedIn = true
      return json({ email: server.email, role: server.role })
    }
    if (route === 'POST /api/auth/logout') {
      signedIn = false
      return json({ ok: true })
    }
    if (!signedIn) return json({ error: 'Signed out' }, 401)
    if (url.pathname.startsWith('/api/sync/') && (server.updateNeeded || !maySync(request.headers.get(SYNC_VERSION_HEADER)))) return json({ error: UPDATE_NEEDED }, 426)

    if (route === 'POST /api/sync/push') {
      if (!isJson(request)) return json({ error: 'Send JSON (Content-Type: application/json).' }, 415)
      const bytes = await request.arrayBuffer()
      if (bytes.byteLength > MAX_PUSH_BYTES) return json({ error: `A push can be at most ${MAX_PUSH_BYTES} bytes.` }, 413)
      return push(JSON.parse(new TextDecoder().decode(bytes)))
    }
    if (route === 'GET /api/sync/pull') return pull(url)
    if (route === 'POST /api/sync/reset') {
      if (!isJson(request)) return json({ error: 'Send JSON (Content-Type: application/json).' }, 415)
      if (server.role === 'normal') return json({ error: 'Only an Admin can restore or delete the Library.' }, 403)
      const body = (await request.json()) as { keepCards?: string[] }
      server.resets.push(body)
      return json({ at: server.reset(body?.keepCards) })
    }
    if (route === 'POST /api/sync/reset-progress') {
      if (!isJson(request)) return json({ error: 'Send JSON (Content-Type: application/json).' }, 415)
      return json({ at: server.resetProgress() })
    }
    const image = /^\/api\/images\/([^/]+)$/.exec(url.pathname)
    if (image && request.method === 'PUT') {
      if (server.role === 'normal') return json({ error: 'Images are in the Library, which only Admins change.' }, 403)
      const type = (request.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase()
      if (!type.startsWith('image/')) return json({ error: 'Send the image with its type, such as Content-Type: image/png.' }, 415)
      const bytes = await request.arrayBuffer()
      if (bytes.byteLength > MAX_IMAGE_BYTES) return json({ error: `An image can be at most ${MAX_IMAGE_BYTES} bytes.` }, 413)
      if (bytes.byteLength === 0) return json({ error: 'Send the image bytes.' }, 400)
      server.blobs.set(decodeURIComponent(image[1]), new Blob([bytes], { type }))
      return new Response(null, { status: 204 })
    }
    if (image && request.method === 'GET') {
      const blob = server.blobs.get(decodeURIComponent(image[1]))
      if (!blob) return json({ error: 'No such image' }, 404)
      return new Response(blob, { headers: { 'Content-Type': blob.type } })
    }
    return json({ error: 'Not found' }, 404)
  }

  function push(body: unknown): Response {
    const changes = (body as { changes?: unknown }).changes
    if (!Array.isArray(changes)) return json({ error: 'Send { changes: [...] }.' }, 400)
    if (changes.length > MAX_PUSH_CHANGES) return json({ error: `Push at most ${MAX_PUSH_CHANGES} changes at a time.` }, 400)
    for (const [i, change] of changes.entries()) {
      const { tbl, id, data, updatedAt, deleted } = change as Record<string, unknown>
      if (typeof tbl !== 'string' || !tables.has(tbl) || typeof id !== 'string' || !isSynced(tbl, id)) return json({ error: `Change ${i} is not synced.` }, 400)
      if (typeof updatedAt !== 'number' || typeof deleted !== 'boolean' || (!deleted && data == null)) return json({ error: `Change ${i} is malformed.` }, 400)
      if (!deleted) {
        // As the Worker: data is an object that names its own id (a kv row, its key).
        if (typeof data !== 'object' || data === null || Array.isArray(data)) return json({ error: `Change ${i} needs data as an object.` }, 400)
        if (recordId(tbl as SyncTable, data) !== id) return json({ error: `Change ${i} has data whose ${tbl === 'kv' ? 'key' : 'id'} is not "${id}".` }, 400)
      }
      if (!deleted && encoder.encode(JSON.stringify(data)).byteLength > MAX_RECORD_BYTES) {
        return json({ error: `Change ${i} (${tbl}/${id}) is over ${MAX_RECORD_BYTES} bytes.` }, 400)
      }
      const refused = server.refuseChange?.(change as SyncChange)
      if (refused) return json({ error: `Change ${i} (${tbl}/${id}) ${refused}` }, 400)
    }
    if (server.role === 'normal') {
      const i = (changes as SyncChange[]).findIndex((change) => isLibraryTable(change.tbl))
      if (i >= 0) {
        const { tbl, id } = (changes as SyncChange[])[i]
        return json({ error: `Change ${i} (${tbl}/${id}) is in the Library, which only Admins change.` }, 403)
      }
    }
    if (changes.length === 0) return json({ applied: 0 })
    seq++
    let applied = 0
    for (const change of changes as PulledChange[]) {
      const owner = partitionOf(change.tbl, server.user)
      const key = keyOf(owner, change.tbl, change.id)
      const stored = server.records.get(key)
      if (stored && change.updatedAt < stored.updatedAt) continue
      server.records.set(key, { owner, tbl: change.tbl, id: change.id, data: change.deleted ? null : withoutPersonalFields(change.tbl, change.data), updatedAt: change.updatedAt, deleted: change.deleted, seq })
      if (change.tbl === 'images' && change.deleted) server.blobs.delete(change.id)
      applied++
    }
    return json({ applied })
  }

  function pull(url: URL): Response {
    const given = url.searchParams.get('cursor') ?? ''
    const cursor = decodeCursor(given)
    // As the Worker: a cursor past the counter, or whose own record is gone or older, went back in time.
    const at = server.records.get(keyOf(partitionOf(cursor[1], server.user), cursor[1], cursor[2]))?.seq
    if (cursor[0] > 0 && (cursor[0] > seq || at === undefined || at < cursor[0])) return json({ error: 'Resync needed', resync: true }, 409)
    const limit = Math.min(Number(url.searchParams.get('limit') ?? MAX_PULL_CHANGES), server.pageSize)
    const rest = [...server.records.values()].filter((record) => (record.owner === LIBRARY || record.owner === server.user) && after(record, cursor)).sort(byPosition)
    const page = rest.slice(0, limit)
    const last = page.at(-1)
    const response: PullResponse = {
      changes: page.map(({ tbl, id, data, updatedAt, deleted, seq }) => ({ tbl, id, data: structuredClone(data), updatedAt, deleted, seq })),
      cursor: last ? encodeCursor([last.seq, last.tbl, last.id]) : given,
      more: rest.length > limit,
    }
    return json(response)
  }

  return server
}
