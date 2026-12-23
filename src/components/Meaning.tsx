import { useLanguage, useMeaningText } from '@/data/hooks'
import { Inline } from '@/features/grammar/RuleText'
import { showMeaning } from '@lernzeit/core/meaning'

/**
 * A card's meaning in its Meaning language, isolated from the line around it. Arabic runs right to
 * left with "؛" between meanings ("رحلة؛ سفر"); English inside it keeps its own direction.
 */
export function Meaning({ text, className }: { text: string; className?: string }) {
  const meaningText = useMeaningText()
  const { code } = useLanguage().meaning
  return (
    <bdi {...meaningText} className={className}>
      <Inline text={showMeaning(text, code)} />
    </bdi>
  )
}
