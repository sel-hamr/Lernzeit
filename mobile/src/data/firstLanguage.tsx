/*
 * Whether the app opens, or first asks a new User what they want to learn (docs/languages.md, "The
 * first sign-in"). As on the web (src/app/FirstLanguage.tsx) it asks after the first sync, and waits
 * for that only with a User who has not picked or studied here. When the cloud cannot say, the app
 * opens, and the next start asks: whoever is in the app is never taken out of it.
 */
import { openingOf, STUDY_TABLES, syncFailed } from '@lernzeit/core/firstLanguage'
import { LEARNING_LANGUAGE_KEY } from '@lernzeit/core/sync'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { useAccount } from '../account'
import type { LocalLibrary } from '../store/library'
import { useLiveQuery } from '../store/live'
import { useSyncEngine } from '../sync/engineContext'
import { useSyncStatus } from '../sync/status'

type Opening = ReturnType<typeof openingOf>

const readFacts = (library: LocalLibrary) => ({
  picked: library.get('kv', LEARNING_LANGUAGE_KEY) !== undefined,
  studied: STUDY_TABLES.some((tbl) => library.count(tbl) > 0),
})

const OpeningContext = createContext<Opening>('app')

/** What a signed-in User gets: the app, the question, or the wait before it. */
export const useOpening = () => useContext(OpeningContext)

/** `syncedBefore` is when this phone had last synced as the app started: the first sync is a later one. */
export function OpeningProvider({ syncedBefore, children }: { syncedBefore?: number; children?: ReactNode }) {
  const signedIn = useAccount() !== null
  const facts = useLiveQuery(['kv', ...STUDY_TABLES], readFacts, [])
  const { state, lastSyncedAt } = useSyncStatus()
  const engine = useSyncEngine()
  const [opened, setOpened] = useState(false)
  const opening = openingOf({ ...facts, synced: lastSyncedAt !== undefined && lastSyncedAt !== syncedBefore, unreachable: !engine || syncFailed(state) })
  // Signing out closes it again: the next User may be a new one.
  const opens = signedIn && (opened || opening === 'app')
  if (opened !== opens) setOpened(opens)
  return <OpeningContext.Provider value={opens ? 'app' : opening}>{children}</OpeningContext.Provider>
}
