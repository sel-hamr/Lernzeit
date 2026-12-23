import { languageOf, readLanguageCode, type LanguageCode } from '@lernzeit/core/languages'
import type { Card, Deck } from '@lernzeit/core/types'
import type { ReactNode } from 'react'
import { KeepLanguage } from '../data/learningLanguage'
import type { LocalLibrary } from '../store/library'
import { useLocalLibrary } from '../store/live'

/** What a screen about cards is opened with: a card, a Deck, or only the language of the screen it comes from. */
interface About {
  cardId?: string
  deckId?: string
  language?: string
}

function languageFor(library: LocalLibrary, { cardId, deckId, language }: About): LanguageCode | undefined {
  const card = cardId ? library.get<Card>('cards', cardId) : undefined
  // A card has its Deck's, and is German once the Deck is gone.
  if (card) return languageOf(library.get<Deck>('decks', card.deckId))
  const deck = deckId ? library.get<Deck>('decks', deckId) : undefined
  if (deck) return languageOf(deck)
  return language ? readLanguageCode(language) : undefined
}

/** Keeps a screen about cards in their Learning language for as long as it is open (KeepLanguage). */
export function KeepCardLanguage({ children, ...about }: About & { children?: ReactNode }) {
  return <KeepLanguage language={languageFor(useLocalLibrary(), about)}>{children}</KeepLanguage>
}
