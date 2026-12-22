import { describe, expect, it } from 'vitest'
import { STUDY_TABLES, openingOf, syncFailed } from './firstLanguage'
import { isLibraryTable, SYNC_TABLES } from './sync'

describe('what the app opens on', () => {
  const nothing = { picked: false, studied: false, synced: false, unreachable: false }

  it('asks a User with no saved Learning language and no studying, once their Progress has come down', () => {
    expect(openingOf(nothing)).toBe('wait')
    expect(openingOf({ ...nothing, synced: true })).toBe('ask')
  })

  it('never asks one who has picked a language or has studied, and does not make them wait', () => {
    for (const synced of [true, false]) {
      expect(openingOf({ ...nothing, synced, picked: true })).toBe('app')
      expect(openingOf({ ...nothing, synced, studied: true })).toBe('app')
    }
  })

  it('opens the app while the cloud cannot say, and asks once it can', () => {
    expect(openingOf({ ...nothing, unreachable: true })).toBe('app')
    expect(openingOf({ ...nothing, unreachable: true, synced: true })).toBe('ask')
  })

  it('takes offline, an error and an app that is too old for no answer, and not a sync that has yet to run', () => {
    expect((['idle', 'syncing', 'offline', 'signedOut', 'updateNeeded', 'error'] as const).filter(syncFailed)).toEqual(['offline', 'updateNeeded', 'error'])
  })

  it('goes by ratings, answers and study time, never by what Claude saves', () => {
    expect([...STUDY_TABLES].sort()).toEqual(['answers', 'drillStats', 'exerciseStats', 'practiceRuns', 'responses', 'reviewLogs', 'sessions'])
    for (const tbl of STUDY_TABLES) {
      expect(SYNC_TABLES).toContain(tbl)
      expect(isLibraryTable(tbl)).toBe(false)
    }
  })
})
