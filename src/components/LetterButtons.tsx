import { useLanguage } from '@/data/hooks'
import { PACK } from '@/languages'

/** Buttons for the German letters a keyboard may not have: ä, ö, ü, ß. */
export function LetterButtons({ onLetter }: { onLetter: (letter: string) => void }) {
  const { code } = useLanguage()
  if (code !== 'de') return null
  return (
    <div className="flex flex-wrap justify-center gap-1.5">
      {PACK.letters.map((ch) => (
        <button
          key={ch}
          type="button"
          onClick={() => onLetter(ch)}
          className="h-7 min-w-8 rounded-md border border-line bg-main px-1.5 text-small text-ink hover:bg-field"
        >
          {ch}
        </button>
      ))}
    </div>
  )
}
