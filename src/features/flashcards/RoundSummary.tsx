import { Link } from 'react-router'
import { Volume2 } from 'lucide-react'
import { CardGerman } from '@/components/GermanWord'
import { Meaning } from '@/components/Meaning'
import { useSay } from '@/components/useSay'
import { buttonClass } from '@/components/ui/buttonClass'
import { useFeatures } from '@/app/plugins'
import { useDayPlan, type DayPlanStep } from '@/data/dayPlan'
import { useLanguage } from '@/data/hooks'
import { topicPath } from '@/features/grammar/paths'
import { practicePath as questionPractice } from '@/features/questions/paths'
import type { Card } from '@lernzeit/core/types'
import { cardText } from '@lernzeit/core/wordCards'

/** The words rated Again or Hard in the round, each with its meaning and its audio. */
export function WordsToRepeat({ cards }: { cards: Card[] }) {
  const { code, name } = useLanguage()
  const say = useSay()
  return (
    <section aria-labelledby="words-to-repeat" className="flex w-full max-w-110 flex-col gap-1.5 text-start">
      <h3 id="words-to-repeat" className="text-small font-medium text-ink-2">
        Look at these again
      </h3>
      <ul className="flex flex-col rounded-row border border-line">
        {cards.map((card) => {
          const word = cardText(card, code)
          return (
            <li key={card.id} className="flex min-h-12 items-center gap-3 border-t border-line py-1 pr-1 pl-3.5 first:border-t-0">
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4">
                <span dir="auto" className="text-body font-medium">
                  <CardGerman card={card} />
                </span>
                <span className="text-small text-muted">
                  <Meaning text={card.english} />
                </span>
              </span>
              <button type="button" onClick={() => say(word)} aria-label={`Play ${name} audio: ${word}`} className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-field hover:text-ink">
                <Volume2 size={16} strokeWidth={1.8} />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Where today's plan goes on after the review. Its own step is done, so it is never the next one. */
function nextOf(step: DayPlanStep | undefined): { label: string; to: string } {
  if (step?.id === 'story' && step.story) return { label: 'Next: read a story', to: `/stories/${step.story.id}` }
  if (step?.id === 'grammar') return { label: 'Next: practise grammar', to: step.due > 0 || !step.topic ? '/grammar/review' : topicPath(step.topic.id) }
  if (step?.id === 'questions') return { label: 'Next: answer questions', to: questionPractice() }
  return { label: 'Back to Today', to: '/' }
}

/** Each step's feature: a feature the User turned off is not the next step. */
const FEATURE_OF: Record<DayPlanStep['id'], string> = { review: 'flashcards', story: 'stories', grammar: 'grammar', questions: 'questions' }

/** The summary's main button: the next step of today's plan, or Today once the day is done. */
export function NextPlanStep() {
  const plan = useDayPlan()
  const enabled = useFeatures()
  // Its own height while the plan loads, so the button does not change under the finger.
  if (!plan) return <span className="h-(--control-md) w-40" aria-busy="true" />
  const { label, to } = nextOf(plan.find((s) => s.id !== 'review' && s.status === 'todo' && enabled.some((f) => f.id === FEATURE_OF[s.id])))
  return (
    <Link to={to} className={buttonClass({ variant: 'primary' })}>
      {label}
    </Link>
  )
}
