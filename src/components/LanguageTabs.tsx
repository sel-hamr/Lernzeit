import clsx from 'clsx'
import { LEARNING_LANGUAGES, type LanguageCode } from '@lernzeit/core/languages'
import { useLanguage } from '@/data/hooks'
import { setLearningLanguage } from '@/data/learningLanguage'

/**
 * The Learning language tabs, for above what follows the switch: a whole page, or its part of Today and
 * History. They always show all three languages, and switch every page. `onSwitch` is for what the page
 * itself keeps, such as an open Deck.
 */
export function LanguageTabs({ onSwitch }: { onSwitch?: (code: LanguageCode) => void }) {
  const { code } = useLanguage()
  return (
    <div role="tablist" aria-label="Learning language" className="flex w-fit max-w-full gap-0.5 rounded-full bg-track p-1">
      {LEARNING_LANGUAGES.map((l) => {
        const active = l.code === code
        return (
          <button
            key={l.code}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => {
              // The shown tab counts too: a page can still be in its language after another device switched.
              void setLearningLanguage(l.code)
              if (!active) onSwitch?.(l.code)
            }}
            className={clsx(
              'h-9 rounded-full px-4 text-small font-medium transition-[background-color,color,box-shadow] duration-150',
              active ? 'bg-main text-ink shadow-tab' : 'text-ink-2 hover:text-ink',
            )}
          >
            {l.name}
          </button>
        )
      })}
    </div>
  )
}
