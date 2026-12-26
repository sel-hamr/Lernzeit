/*
 * Whose data this browser holds. `meta.account` goes when a session ends by itself (a password reset,
 * Remove under Devices) while the data and the outbox stay, so that signing in again pushes them.
 * `meta.lastAccount` remembers whose they are until they are cleared: another User's sign-in is refused
 * meanwhile (account.ts), as on Android (mobile/src/account.tsx), or the first User's Progress would go
 * up into the second one's account.
 */
import { CURSOR_KEY, type LernzeitDB } from '@/db/db'
import { SYNC_TABLES, isSynced } from '@lernzeit/core/sync'
import { count } from '@lernzeit/core/text'
import { SignedOutError } from './api'
import { ACCOUNT_KEY, type StoredAccount } from './role'

/** `meta` key of the email that last signed in here. Clearing the data clears it too. */
export const LAST_ACCOUNT_KEY = 'lastAccount'

/** `meta` rows only a sync leaves: with one of these, the data belongs to some User. */
const SYNC_TRACES = ['merged', CURSOR_KEY, 'reviewsCursor', 'missingImages']

export const sameEmail = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

/** "s•••@e•••.com": enough for its owner to know it, not for anyone else to read it. */
export function maskEmail(email: string): string {
  const [name, domain = ''] = email.trim().split('@')
  const dot = domain.lastIndexOf('.')
  return `${name.slice(0, 1)}•••@${domain.slice(0, 1)}•••${dot > 0 ? domain.slice(dot) : ''}`
}

/** Signing in on a browser that still holds another User's data. */
export class OtherAccountError extends Error {
  /** Whose data it is, masked. Undefined when an older app kept no name. */
  readonly owner: string | undefined
  constructor(email?: string) {
    const owner = email === undefined ? undefined : maskEmail(email)
    super(owner ? `This browser still has the data of ${owner}.` : 'This browser still has data from an earlier sign-in.')
    this.name = 'OtherAccountError'
    this.owner = owner
  }
}

/** The email signed in here. */
export async function accountEmail(database: LernzeitDB): Promise<string | undefined> {
  const email = ((await database.meta.get(ACCOUNT_KEY))?.value as StoredAccount | undefined)?.email
  return typeof email === 'string' ? email : undefined
}

/**
 * Throws SignedOutError unless `email` is still who is signed in here. A sync checks it in each
 * transaction that reads what to push or writes what was pulled, so one under way when the User signs
 * out writes nothing into the cleared browser.
 */
export async function assertAccount(database: LernzeitDB, email: string): Promise<void> {
  if ((await accountEmail(database)) !== email) throw new SignedOutError()
}

/** Signs out here but keeps the data, and whose it is. */
export function forgetAccount(database: LernzeitDB): Promise<void> {
  return database.transaction('rw', database.meta, async () => {
    const email = await accountEmail(database)
    if (email !== undefined) await database.meta.put({ key: LAST_ACCOUNT_KEY, value: email })
    await database.meta.delete(ACCOUNT_KEY)
  })
}

/** Whether this browser holds any synced record, or a change waiting to go up. */
export async function hasSyncedData(database: LernzeitDB): Promise<boolean> {
  if ((await database.outbox.count()) > 0) return true
  for (const tbl of SYNC_TABLES) {
    if (tbl === 'kv') {
      const keys = await database.kv.toCollection().primaryKeys()
      if (keys.some((key) => isSynced('kv', String(key)))) return true
    } else if ((await database.table(tbl).count()) > 0) return true
  }
  return false
}

/**
 * Whether `email` may sign in on what is here: 'theirs' for the User whose data it is, 'free' for
 * data no User owns (made without signing in), and 'empty'. Throws OtherAccountError for another
 * User's data, and for data of a User nobody knows unless `dataIsMine` says it is theirs.
 */
export async function claimData(database: LernzeitDB, email: string, dataIsMine: boolean): Promise<'theirs' | 'free' | 'empty'> {
  const last = (await database.meta.get(LAST_ACCOUNT_KEY))?.value
  if (typeof last === 'string' && sameEmail(last, email)) return 'theirs'
  if (!(await hasSyncedData(database))) return 'empty'
  if (typeof last === 'string') throw new OtherAccountError(last)
  const synced = (await database.meta.bulkGet(SYNC_TRACES)).some((row) => row !== undefined)
  if (synced && !dataIsMine) throw new OtherAccountError()
  return synced ? 'theirs' : 'free'
}

/** What removing this browser's data would lose. */
export interface Loss {
  /** How many changes never went up, or 'all' when the data was never merged into a cloud, so there may be no other copy. */
  changes: number | 'all'
  /** Whether Recall, Sounds or Speak results are here: they never sync (src/data/localProgress.ts). */
  trainResults: boolean
}

/** What the confirmation says is lost. */
export function removalWarning({ changes, trainResults }: Loss): string {
  const lost: string[] = []
  if (changes === 'all') lost.push('This data may never have been uploaded, so it may be lost for good.')
  else if (changes > 0) lost.push(`${count(changes, 'change was', 'changes were')} not uploaded and will be lost for good.`)
  if (trainResults) lost.push('Recall, Sounds and Speak results are only on this browser and will be lost.')
  if (lost.length === 0) lost.push('Everything here is in the cloud already, so nothing is lost.')
  return `${lost.join(' ')} This can’t be undone.${changes === 'all' ? '' : ' What is in the cloud stays.'}`
}
