/*
 * "What do you want to learn?": when the apps ask it (docs/languages.md, "The first sign-in"). A User
 * is asked once, when they have no current Learning language saved and no Progress from studying.
 */
import type { SyncTable } from './sync'
import type { SyncState } from './syncIndicator'

/**
 * The Progress that comes from studying: ratings, answers and study time. Sentences and Tasks are
 * not in it, nor is any of the Library, so what Claude adds before the User picked does not count.
 */
export const STUDY_TABLES = ['reviewLogs', 'responses', 'answers', 'drillStats', 'exerciseStats', 'practiceRuns', 'sessions'] as const satisfies readonly SyncTable[]

export interface OpeningFacts {
  /** A current Learning language is saved. */
  picked: boolean
  /** Some of STUDY_TABLES is here. */
  studied: boolean
  /** A sync has finished since the app started, so the two above are what the cloud holds too. */
  synced: boolean
  /** The app could not sync since it started: offline, too old, or another failure. */
  unreachable: boolean
}

/** Whether a sync ended without reaching the end: `unreachable`. Not `signedOut`, which a new sign-in leaves behind until its first sync. */
export function syncFailed(state: SyncState): boolean {
  return state === 'offline' || state === 'error' || state === 'updateNeeded'
}

/**
 * What the app opens on: its pages, the question, or a wait for the first sync, before which Progress
 * may be missing here only because it has not come down. Without the cloud the pages open, in German.
 * An app that has opened stays open: the question then waits for the next start.
 */
export function openingOf({ picked, studied, synced, unreachable }: OpeningFacts): 'app' | 'ask' | 'wait' {
  if (picked || studied) return 'app'
  if (synced) return 'ask'
  return unreachable ? 'app' : 'wait'
}
