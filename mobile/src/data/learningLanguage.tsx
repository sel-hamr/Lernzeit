/*
 * The User's current Learning language on this phone, and the one the screens below are in
 * (docs/languages.md). Screens read it with useLanguage(), and useDecks(), useCards() and the like
 * give only its material. As on the web (src/app/learningLanguage.tsx), a switch on another device
 * never changes something that is open: a round, an item or an editor sits in a KeepLanguage, and an
 * open sheet holds the language of the screen behind it.
 */
import { inDecksOf, inLanguage, learningLanguage, readLanguageCode, type LanguageCode, type LearningLanguage } from '@lernzeit/core/languages'
import type { Deck } from '@lernzeit/core/types'
import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import type { LocalLibrary } from '../store/library'
import { useLiveQuery } from '../store/live'

/** The synced record of its own that holds the choice (SYNCED_KV_KEYS). */
const KEY = 'learningLanguage'

/** The User's current Learning language: German until one is picked. */
export const getLearningLanguage = (library: LocalLibrary): LanguageCode => readLanguageCode(library.get<{ value?: unknown }>('kv', KEY)?.value)

/** Switches the User to another Learning language, on every device. */
export function setLearningLanguage(library: LocalLibrary, code: LanguageCode): void {
  if (library.get<{ value?: unknown }>('kv', KEY)?.value !== code) library.put('kv', { key: KEY, value: code })
}

const LanguageContext = createContext<LearningLanguage>(learningLanguage('de'))
const HoldContext = createContext<(change: 1 | -1) => void>(() => {})

/** The Learning language of this screen, for what it lists, saves and calls it. */
export const useLanguage = () => useContext(LanguageContext)

/** Puts the screens in the User's current Learning language, whichever screen or device switched it. */
export function LearningLanguageProvider({ children }: { children?: ReactNode }) {
  const current = learningLanguage(useLiveQuery(['kv'], getLearningLanguage, []))
  const [shown, setShown] = useState(current)
  const [holds, setHolds] = useState(0)
  const [hold] = useState(() => (change: 1 | -1) => setHolds((n) => n + change))
  if (!holds && shown !== current) setShown(current)
  return (
    <HoldContext.Provider value={hold}>
      <LanguageContext.Provider value={holds ? shown : current}>{children}</LanguageContext.Provider>
    </HoldContext.Provider>
  )
}

/** Holds the screens in their Learning language while `open`: an open sheet, with what is typed or picked in it. */
export function useHoldLanguage(open: boolean): void {
  const hold = useContext(HoldContext)
  useLayoutEffect(() => {
    if (!open) return
    hold(1)
    return () => hold(-1)
  }, [open, hold])
}

/**
 * Keeps what is below in one Learning language for as long as it is open, even when another device
 * switches: a round, an item, or an editor with unsaved text. It is `language`, or else the one it
 * opened in.
 */
export function KeepLanguage({ language, children }: { language?: LanguageCode; children?: ReactNode }) {
  const current = useLanguage()
  const [kept] = useState(() => (language ? learningLanguage(language) : current))
  return <LanguageContext.Provider value={kept}>{children}</LanguageContext.Provider>
}

/** The records of this screen's Learning language. */
export function useInLanguage<T extends { language?: LanguageCode }>(records: T[]): T[] {
  const { code } = useLanguage()
  return useMemo(() => inLanguage(records, code), [records, code])
}

/** The cards of this screen's Learning language, or their reviews: each has its Deck's. */
export function useInDecksOfLanguage<T extends { deckId: string }>(rows: T[], decks: Deck[]): T[] {
  const { code } = useLanguage()
  return useMemo(() => inDecksOf(rows, decks, code), [rows, decks, code])
}
