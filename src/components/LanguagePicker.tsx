import clsx from 'clsx'
import { Link } from 'react-router'
import { LEARNING_LANGUAGES } from '@lernzeit/core/languages'
import { useLanguage } from '@/data/hooks'
import { setLearningLanguage } from '@/data/learningLanguage'
import { onArrowPick } from './ui/keyboard'

/** The Settings card with the picker; the pages link to it by name. */
export const LANGUAGE_ID = 'language'

const CODES = LEARNING_LANGUAGES.map((l) => l.code)

/** Picks the Learning language, in Settings. Every page then shows its material. */
export function LanguagePicker() {
  const { code } = useLanguage()
  return (
    <div role="radiogroup" aria-label="Learning language" onKeyDown={(e) => onArrowPick(e, CODES, code, (next) => void setLearningLanguage(next))} className="grid grid-cols-3 gap-0.5 rounded-row bg-field p-0.5">
      {LEARNING_LANGUAGES.map((l) => {
        const active = l.code === code
        return (
          <button
            key={l.code}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => void setLearningLanguage(l.code)}
            className={clsx(
              'h-8 rounded-[6px] px-3 text-small transition-[background-color,color,box-shadow] duration-150 max-md:h-10 pointer-coarse:h-10',
              active ? 'bg-main font-medium text-ink shadow-tab' : 'text-ink-2 hover:text-ink',
            )}
          >
            {l.name}
          </button>
        )
      })}
    </div>
  )
}

/** The Learning language a page shows, in its subtitle, or `inTitle` in a title's own style. It leads to where you change it. */
export function LanguageLink({ inTitle = false }: { inTitle?: boolean }) {
  const { name } = useLanguage()
  return (
    <Link to={`/settings#${LANGUAGE_ID}`} title="Change the language in Settings" className={clsx('underline-offset-2 hover:underline', !inTitle && 'touch-target font-medium text-ink-2 hover:text-ink')}>
      {name}
    </Link>
  )
}
