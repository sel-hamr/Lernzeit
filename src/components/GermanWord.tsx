import clsx from 'clsx'
import { useLanguage, useLearningText } from '@/data/hooks'
import type { Card, Gender } from '@lernzeit/core/types'
import { cardTitle } from '@lernzeit/core/wordCards'

const genderClass: Record<Gender, string> = {
  der: 'text-der',
  die: 'text-die',
  das: 'text-das',
}

/** A German noun with its article coloured by gender (der blue, die red, das green). */
export function GermanWord({ word, gender, className }: { word: string; gender?: Gender; className?: string }) {
  const learning = useLearningText()
  return (
    <span className={className} {...learning}>
      {gender && <span className={clsx(genderClass[gender])}>{gender} </span>}
      {word}
    </span>
  )
}

type ShownCard = Pick<Card, 'type' | 'german' | 'gender' | 'plural' | 'partOfSpeech'> & Partial<Pick<Card, 'nounGender'>>

/**
 * A card's word or sentence as a title, in the page's Learning language: the article coloured by
 * gender ("der Hund", "le chien", French masculine in der's colour and feminine in die's), "(f)"
 * after a French noun whose article hides it ("l'école"), "die Leute" for a German plural-only noun.
 */
export function CardGerman({ card, className }: { card: ShownCard; className?: string }) {
  const learning = useLearningText()
  const { code } = useLanguage()
  const { article, word, colour, gender } = cardTitle(card, code)
  return (
    <span className={className} {...learning}>
      {article && <span className={clsx(colour && genderClass[colour])}>{article}</span>}
      {word}
      {gender && (
        <span className="font-normal text-muted" lang="en">
          {' '}({gender})
        </span>
      )}
    </span>
  )
}
