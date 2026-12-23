import type { LanguageCode } from '@lernzeit/core/languages'
import { cardText } from '@lernzeit/core/wordCards'
import type { Card } from '@lernzeit/core/types'

/** Whether a card matches a search: the English, the German (with its article) or a tag contains it, ignoring case. An empty search matches all. */
export function cardMatches(card: Card, query: string, language: LanguageCode): boolean {
  const q = query.trim().toLowerCase()
  return !q || [card.english, cardText(card, language), card.german, ...card.tags].some((t) => t.toLowerCase().includes(q))
}
