import { LEARNING_LANGUAGES, type LanguageCode } from '@lernzeit/core/languages'
import { setLearningLanguage, useLanguage } from '../data/learningLanguage'
import { useLocalLibrary } from '../store/live'
import { Segmented } from '../ui'

const TABS = LEARNING_LANGUAGES.map((l) => [l.code, l.name] as const)

/**
 * The Learning language tabs, for above what follows the switch: a whole screen, or its part of Today.
 * They always show all three languages, and switch every screen. The shown tab saves too: a screen can
 * still be in its language after another device switched. `onSwitch` is for a screen that only its
 * own tabs switch.
 */
export function LanguageTabs({ onSwitch }: { onSwitch?: (code: LanguageCode) => void }) {
  const library = useLocalLibrary()
  const switchTo = (code: LanguageCode) => {
    setLearningLanguage(library, code)
    onSwitch?.(code)
  }
  return <Segmented tabs="Learning language" options={TABS} value={useLanguage().code} onChange={switchTo} />
}
