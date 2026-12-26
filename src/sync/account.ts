/*
 * The cloud account on this browser. `meta.account` says who signed in here and their role (role.ts);
 * the app shows the sign-in page only while it is missing, so a browser that signed in before opens
 * on its own data offline too, as the same role. `meta.merged` says this browser's library went into
 * the cloud (firstSignIn.ts); the sync engine runs only after that.
 */
import { useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { KV_KEYS, db, type LernzeitDB } from '@/db/db'
import { SYNCED_KV_KEYS, SYNC_TABLES } from '@lernzeit/core/sync'
import type { Role } from '@lernzeit/core/roles'
import { OfflineError, SignedOutError, UpdateNeededError, login, logout } from './api'
import { startSync, stopSync, syncNow, withLock } from './engine'
import { MERGED_KEY, mergeIntoCloud, type MergeSummary } from './firstSignIn'
import { applyRemote } from './outbox'
import { LAST_ACCOUNT_KEY, OtherAccountError, accountEmail, claimData, forgetAccount, hasSyncedData, type Loss } from './owner'
import { ACCOUNT_KEY, refreshRole, roleOf, type StoredAccount } from './role'
import { getSyncStatus, setSyncStatus, subscribeSyncStatus } from './status'

export { OtherAccountError }

/** `meta` row a sign-out leaves until it has cleared the browser. Signing in takes it off, which calls the clear off. */
const SIGNING_OUT_KEY = 'signingOut'

/** The one `meta` row that outlives signing out. */
const DEVICE_ID_KEY = 'deviceId'

export interface Account {
  email: string
  /** This browser's library is in the cloud, so it syncs. */
  merged: boolean
  /** As the cloud last said (see role.ts). */
  role: Role
}

/** The account signed in here, or null. Asks no server. */
export async function readAccount(database: LernzeitDB = db): Promise<Account | null> {
  const [account, merged] = await database.meta.bulkGet([ACCOUNT_KEY, MERGED_KEY])
  const stored = account?.value as StoredAccount | undefined
  if (typeof stored?.email !== 'string') return null
  return { email: stored.email, merged: merged?.value === true, role: roleOf(stored) }
}

/** The account signed in here, null when none, undefined while loading. */
export function useAccount(): Account | null | undefined {
  return useLiveQuery(() => readAccount(), [])
}

// ---- The first-sign-in merge, which MergeScreen shows ----

export interface MergeProgress {
  /** `offline`: the merge was put off, and the app runs on this browser's data. */
  state: 'idle' | 'running' | 'failed' | 'done' | 'offline'
  step?: string
  error?: string
  /** What a failed merge can be put off for: the cloud was out of reach, or refused an app that is too old. */
  waitFor?: 'online' | 'update'
  summary?: MergeSummary
}

/**
 * Whether the app opens for who signed in: merged and no merge running, or with a merge put off. A
 * merge that runs or failed keeps it closed.
 */
export function opensApp(account: Account | null | undefined, merge: MergeProgress): boolean {
  if (!account) return false
  return merge.state === 'offline' || (account.merged && (merge.state === 'idle' || merge.state === 'done'))
}

let progress: MergeProgress = { state: 'idle' }
const listeners = new Set<() => void>()

function setProgress(next: MergeProgress) {
  progress = next
  for (const listener of listeners) listener()
}

export function getMergeProgress(): MergeProgress {
  return progress
}

function subscribeMerge(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useMergeProgress(): MergeProgress {
  return useSyncExternalStore(subscribeMerge, getMergeProgress)
}

/** Words for a merge or sign-in failure. */
export function failureMessage(error: unknown): string {
  if (error instanceof OfflineError) return 'Can’t reach your Lernzeit cloud. Check the connection and try again.'
  if (error instanceof SignedOutError) return 'You were signed out. Sign in again.'
  return error instanceof Error ? error.message : String(error)
}

function waitForOf(error: unknown): MergeProgress['waitFor'] {
  if (error instanceof OfflineError) return 'online'
  if (error instanceof UpdateNeededError) return 'update'
  return undefined
}

let merging: Promise<boolean> | undefined

/**
 * Merges this browser into the cloud unless it is already, once at a time: holding the sync lock,
 * so another tab cannot merge or sync meanwhile. Never throws; the progress says how it went.
 * Resolves true once merged.
 */
export function runMerge(database: LernzeitDB = db): Promise<boolean> {
  merging ??= (async () => {
    stopWaitingOnline?.()
    setProgress({ state: 'running' })
    try {
      const summary = await withLock(async () => {
        // Signed out meanwhile, in another tab say: there is nobody to merge for.
        if ((await accountEmail(database)) === undefined) return null
        // Another tab may have merged while this one waited.
        if ((await readAccount(database))?.merged) return undefined
        return mergeIntoCloud(database, (step) => setProgress({ state: 'running', step }))
      })
      setProgress(summary ? { state: 'done', summary } : { state: 'idle' })
      return summary !== null
    } catch (error) {
      if (error instanceof SignedOutError) {
        // Trying again cannot help: the sign-in page asks for the password, and says why.
        setSyncStatus({ state: 'signedOut' })
        await forgetAccount(database)
        setProgress({ state: 'idle' })
        return false
      }
      setProgress({ state: 'failed', error: failureMessage(error), waitFor: waitForOf(error) })
      return false
    } finally {
      merging = undefined
    }
  })()
  return merging
}

let stopWaitingOnline: (() => void) | undefined

/**
 * Puts off a failed merge (see `waitFor`): the app opens on this browser's data, with sync off (this
 * browser is not merged yet). The merge runs again on the next start, which an update brings, or
 * when a browser that was offline is back online. Changes made meanwhile go up with the merge.
 */
export function continueOffline(database: LernzeitDB = db): void {
  const { waitFor } = progress
  setProgress({ state: 'offline' })
  if (waitFor === 'update') {
    setSyncStatus({ state: 'updateNeeded' })
    return
  }
  if (typeof window === 'undefined' || stopWaitingOnline) return
  const retry = () => void runMerge(database)
  window.addEventListener('online', retry)
  stopWaitingOnline = () => {
    window.removeEventListener('online', retry)
    stopWaitingOnline = undefined
  }
}

/** Forgets the merge once its summary was shown. */
export function finishMerge(): void {
  stopWaitingOnline?.()
  setProgress({ state: 'idle' })
}

/** Gives up a sign-in whose merge did not finish. This browser's data stays as it was, and that User's: part of it may be in their cloud. */
export async function cancelSignIn(database: LernzeitDB = db): Promise<void> {
  stopWaitingOnline?.()
  await forgetAccount(database)
  setProgress({ state: 'idle' })
  await logout().catch(() => {})
}

// ---- Signing in and out ----

let stopAccount: (() => void) | undefined

/**
 * Starts the sync engine (see startSync) for the signed-in account, and asks for the role again
 * after each sync. When the server says the session is gone, the account is forgotten here and the
 * sign-in page shows; local data and the outbox stay, so signing in again pushes them.
 */
export function startAccountSync(database: LernzeitDB = db): void {
  if (stopAccount) return
  let state = getSyncStatus().state
  const unsubscribe = subscribeSyncStatus(() => {
    const previous = state
    state = getSyncStatus().state
    if (state === 'idle' && previous === 'syncing') void refreshRole(database)
    if (state !== 'signedOut') return
    stopAccountSync()
    void forgetAccount(database)
  })
  stopAccount = () => {
    unsubscribe()
    stopSync()
  }
  startSync(database)
}

export function stopAccountSync(): void {
  stopAccount?.()
  stopAccount = undefined
}

/**
 * Signs in with a User's email and password. The first time on this browser its library is
 * merged into the cloud (see runMerge); then syncing starts. A wrong password or a refused
 * sign-in throws an ApiError with the server's message, OfflineError without network.
 *
 * While another User's data is here it throws OtherAccountError, before the cloud is asked, and
 * changes nothing. `dataIsMine` is the person's word for data an older app kept no name for.
 */
export async function signIn(email: string, password: string, database: LernzeitDB = db, { dataIsMine = false }: { dataIsMine?: boolean } = {}): Promise<void> {
  await claimData(database, email, dataIsMine)
  const account = await login(email.trim(), password)
  try {
    await applyRemote(database, async () => {
      // Checked again with the write: another tab may have signed someone in meanwhile.
      const signedIn = await accountEmail(database)
      if (signedIn !== undefined && signedIn !== account.email) throw new OtherAccountError(signedIn)
      // Nothing is here, but another User's cursor may be: this one starts from the beginning.
      if ((await claimData(database, account.email, dataIsMine)) === 'empty') await clearAccountData(database)
      await database.meta.bulkPut([
        { key: ACCOUNT_KEY, value: { email: account.email, role: account.role } },
        { key: LAST_ACCOUNT_KEY, value: account.email },
      ])
      await database.meta.delete(SIGNING_OUT_KEY)
    })
  } catch (error) {
    // No session without an account here.
    await logout().catch(() => {})
    throw error
  }
  if (!(await readAccount(database))?.merged && !(await runMerge(database))) return
  startAccountSync(database)
}

/** Clears every synced table, the outbox and `meta` (but this browser's id). Runs inside `applyRemote`. */
async function clearAccountData(database: LernzeitDB): Promise<void> {
  await Promise.all([
    ...SYNC_TABLES.filter((tbl) => tbl !== 'kv').map((tbl) => database.table(tbl).clear()),
    // The note of the session that just ended does not sync, but it is this User's.
    database.kv.bulkDelete([...SYNCED_KV_KEYS, KV_KEYS.pendingNote]),
    database.outbox.clear(),
    database.meta.where('key').notEqual(DEVICE_ID_KEY).delete(),
  ])
}

/** What removing this browser's data would lose, for the confirmation. */
export async function unsyncedHere(database: LernzeitDB = db): Promise<Loss> {
  const merged = (await database.meta.get(MERGED_KEY))?.value === true
  return {
    changes: merged ? await database.outbox.count() : (await hasSyncedData(database)) ? 'all' : 0,
    trainResults: (await database.meta.where('key').startsWith('train:').count()) > 0,
  }
}

/**
 * Clears what a User whose session ended left here, unsynced changes included, so another User can
 * sign in. Only after the person confirmed it (LoginPage). Refused once someone is signed in again.
 */
export function removeBrowserData(database: LernzeitDB = db): Promise<void> {
  return withLock(() =>
    applyRemote(database, async () => {
      if ((await accountEmail(database)) !== undefined) throw new Error('Someone signed in on this browser meanwhile. Reload the page.')
      await clearAccountData(database)
    }),
  )
}

/**
 * Signs this browser out. It syncs first; when changes are still waiting it returns 'unsynced'
 * and changes nothing, so the app can ask. With `force`, or once nothing waits, the session ends
 * and every synced table, the outbox and `meta` (but this browser's id) are cleared: the library
 * lives in the cloud. This browser's own settings stay. Then the app starts again at /.
 */
export async function signOut({ force = false }: { force?: boolean } = {}, database: LernzeitDB = db): Promise<'done' | 'unsynced'> {
  if (!force) {
    await syncNow(database).catch(() => {})
    if ((await database.outbox.count()) > 0) return 'unsynced'
  }
  stopAccountSync()
  const signingOut = crypto.randomUUID()
  await database.meta.put({ key: SIGNING_OUT_KEY, value: signingOut })
  // The account goes first: a sync under way, here or in another tab, stops before its next write.
  await forgetAccount(database)
  // Offline, the session stays valid on the server until it is removed from another device.
  await logout().catch(() => {})
  // Holding the sync lock, so no sync still running writes its pull back afterwards.
  // Whoever signed in again meanwhile keeps the data and what they did since. The account does not tell:
  // the logout above may have ended the new session too.
  const cleared = await withLock(() =>
    applyRemote(database, async () => {
      if ((await database.meta.get(SIGNING_OUT_KEY))?.value !== signingOut) return false
      await clearAccountData(database)
      return true
    }),
  )
  // Loading the page again stops the engines that run while signed in (timer, reminders). At /, so the
  // landing page shows, and the next sign-in does not open on the page this one left.
  if (cleared && typeof window !== 'undefined') window.location.replace('/')
  return 'done'
}
