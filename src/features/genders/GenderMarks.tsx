import clsx from 'clsx'
import type { Article, GenderNoun, GenderRule } from '@lernzeit/core/genderRules'
import type { Gender } from '@lernzeit/core/types'
import { cardTitle } from '@lernzeit/core/wordCards'
import { useLanguage, useLearningText } from '@/data/hooks'

/** French masculine takes der's colour and feminine die's, as everywhere in the app. */
const COLOUR: Record<Article, Gender> = { der: 'der', die: 'die', das: 'das', le: 'der', la: 'die' }

const TEXT: Record<Gender, string> = { der: 'text-der', die: 'text-die', das: 'text-das' }
const MARK: Record<Gender, string> = { der: 'bg-der/12 text-der', die: 'bg-die/12 text-die', das: 'bg-das/12 text-das' }
const BUTTON: Record<Gender, string> = {
  der: 'border-der/35 bg-der/8 text-der hover:bg-der/14',
  die: 'border-die/35 bg-die/8 text-die hover:bg-die/14',
  das: 'border-das/35 bg-das/8 text-das hover:bg-das/14',
}

/** The three answers as big buttons, in the genders' colours. Keys 1 to 3 pick them too. */
export function ArticleButtons({ articles, onPick }: { articles: readonly Article[]; onPick: (article: Article) => void }) {
  const learning = useLearningText()
  return (
    <div className={clsx('grid gap-2', articles.length === 2 ? 'grid-cols-2' : 'grid-cols-3')} role="group" aria-label="Article">
      {articles.map((article, i) => (
        <button
          key={article}
          type="button"
          {...learning}
          aria-keyshortcuts={String(i + 1)}
          onClick={() => onPick(article)}
          className={clsx(
            'flex min-h-16 items-center justify-center gap-2 rounded-row border px-3 text-[22px] font-semibold transition-[background-color,transform] duration-150 active:scale-[0.96] motion-reduce:active:scale-100',
            BUTTON[COLOUR[article]],
          )}
        >
          {article}
          <span aria-hidden className="hidden text-chip font-normal opacity-70 sm:inline">
            {i + 1}
          </span>
        </button>
      ))}
    </div>
  )
}

/** "-ung → die", the ending and its article in the gender's colour. */
export function RuleName({ rule, className }: { rule: GenderRule; className?: string }) {
  const learning = useLearningText()
  const colour = COLOUR[rule.gender]
  return (
    <span className={clsx('inline-flex items-center gap-1.5 font-semibold whitespace-nowrap', className)}>
      <span {...learning} className={clsx('rounded-[5px] px-1.5', MARK[colour])}>
        -{rule.ending}
      </span>
      <span aria-hidden className="font-normal text-muted">
        →
      </span>
      <span {...learning} className={TEXT[colour]}>
        {rule.gender}
      </span>
    </span>
  )
}

/**
 * "die Wohnung" with its ending marked, in the colour of the gender the ending points to: on an exception
 * the two differ. Where l' hides the article it follows: "l'été (le)".
 */
export function MarkedNoun({ noun, className }: { noun: GenderNoun; className?: string }) {
  const learning = useLearningText()
  const { code } = useLanguage()
  const { word, article, rule } = noun
  const { article: written = `${article} `, gender: hidden } = cardTitle(noun.card, code)
  const cut = word.length - (rule?.ending.length ?? 0)
  return (
    <span {...learning} className={className}>
      <span className={TEXT[COLOUR[article]]}>{written}</span>
      {word.slice(0, cut)}
      {rule && <span className={clsx('rounded-[5px] px-[0.08em] underline decoration-2 underline-offset-4', MARK[COLOUR[rule.gender]])}>{word.slice(cut)}</span>}
      {hidden && <span className={clsx('font-medium', TEXT[COLOUR[article]])}> ({article})</span>}
    </span>
  )
}
