import type { LearningLanguage } from '@lernzeit/core/languages'
import type { Direction } from '@lernzeit/core/types'

/**
 * A Direction as the phone words it: "English to German", or "Arabic to English" for someone learning
 * English. The ids say German and English from before there were several Learning languages.
 */
export function directionName(direction: Direction, { name, meaning }: LearningLanguage): string {
  return {
    imageToDe: `Picture to ${name}`,
    enToDe: `${meaning.name} to ${name}`,
    deToEn: `${name} to ${meaning.name}`,
    cloze: 'Fill the gap',
  }[direction]
}
