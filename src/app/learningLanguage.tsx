/*
 * The Learning language the pages below are in (docs/languages.md): the User's current one, or one
 * that stays put. They read it with useLanguage() (src/data/hooks.ts), and useDecks(), useCards()
 * and the like give only its material.
 */
import { useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { learningLanguage, type LanguageCode } from '@lernzeit/core/languages'
import { LanguageContext, useLanguage } from '@/data/hooks'
import { getLearningLanguage } from '@/data/learningLanguage'

/** Puts the pages in the User's current Learning language, whichever page or device switched it. */
export function LearningLanguageProvider({ children }: { children?: ReactNode }) {
  const code = useLiveQuery(() => getLearningLanguage(), [])
  // Reading it takes a moment; opening in German meanwhile would flash another language's material.
  if (!code) return null
  return <LanguageContext.Provider value={learningLanguage(code)}>{children}</LanguageContext.Provider>
}

/**
 * Keeps what is below in one Learning language for as long as it is open, even when another device
 * switches: a round, or an editor with unsaved text. It is `language`, or else the one it opened in.
 */
export function KeepLanguage({ language, children }: { language?: LanguageCode; children?: ReactNode }) {
  const current = useLanguage()
  const [kept] = useState(() => (language ? learningLanguage(language) : current))
  return <LanguageContext.Provider value={kept}>{children}</LanguageContext.Provider>
}

/**
 * KeepLanguage for a round or a page of days. The page that opens it can name its own language
 * (`state.language`), for a switch that came while that one was open.
 */
export function KeepPageLanguage({ children }: { children?: ReactNode }) {
  const state = useLocation().state as { language?: LanguageCode } | null
  return <KeepLanguage language={state?.language}>{children}</KeepLanguage>
}
