import type { ChipTone } from '@/components/ui/primitives'
import type { Coverage } from '@lernzeit/core/reader'

export function percent(part: number, total: number): number {
  return total ? Math.round((part / total) * 100) : 0
}

/**
 * How hard the story is for you now. Reading is easy when you know about 95%
 * of the words, and still good practice from about 85%. Below that it says nothing:
 * the number of new words tells enough, and no story is called too hard.
 */
export function difficulty(coverage: Coverage): { label: string; tone: ChipTone } | null {
  if (!coverage.words) return null
  const familiar = (coverage.known + coverage.learning) / coverage.words
  if (familiar >= 0.95) return { label: 'Easy read', tone: 'sage' }
  if (familiar >= 0.85) return { label: 'Good challenge', tone: 'blue' }
  return null
}
