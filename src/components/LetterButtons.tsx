import { useLanguage } from '@/data/hooks'

/** Buttons for the letters of the Learning language a keyboard may not have: ä ö ü ß, é è ê … œ. English has none. */
export function LetterButtons({ onLetter }: { onLetter: (letter: string) => void }) {
  const { letters } = useLanguage()
  if (!letters.length) return null
  return (
    <div className="flex flex-wrap justify-center gap-1.5 pointer-coarse:gap-x-2 pointer-coarse:gap-y-3">
      {letters.map((ch) => (
        <button
          key={ch}
          type="button"
          onClick={() => onLetter(ch)}
          className="touch-target h-7 min-w-8 rounded-md border border-line bg-main px-1.5 text-small text-ink hover:bg-field"
        >
          {ch}
        </button>
      ))}
    </div>
  )
}
