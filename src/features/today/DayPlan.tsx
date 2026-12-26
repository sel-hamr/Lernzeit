import type { ReactNode } from 'react'
import { Link } from 'react-router'
import clsx from 'clsx'
import { Check } from 'lucide-react'
import { LanguageLink } from '@/components/LanguagePicker'
import { buttonClass } from '@/components/ui/buttonClass'
import { Section, SectionHeader } from '@/components/ui/primitives'
import { useFeatures } from '@/app/plugins'
import { useLanguage } from '@/data/hooks'
import { useDayPlan, type DayPlanStep } from '@/data/dayPlan'
import { topicPath } from '@/features/grammar/paths'
import { practicePath as questionPractice } from '@/features/questions/paths'
import type { PlanStatus, PlanStepId } from '@lernzeit/core/dayPlan'
import type { StudiedToday } from '@lernzeit/core/activity'
import { count } from '@lernzeit/core/text'
import { ExtraPractice } from './ExtraPractice'

/** The feature each step belongs to: a feature you turned off takes its step with it. */
const FEATURE_OF: Record<PlanStepId, string> = { review: 'flashcards', story: 'stories', grammar: 'grammar', questions: 'questions' }

interface StepText {
  title: string
  detail: ReactNode
  /** What the button says while the step waits, and where the row goes. */
  action: string
  to: string
}

function describe(step: DayPlanStep): StepText {
  switch (step.id) {
    case 'review': {
      const parts = [count(step.questions, 'question'), step.newWords > 0 && count(step.newWords, 'new word'), `about ${step.minutes} min`]
      return {
        title: 'Review your words',
        detail: step.status === 'todo' ? parts.filter(Boolean).join(' · ') : step.status === 'done' ? 'Nothing else is due today' : 'No cards yet',
        action: 'Start review',
        to: step.status === 'todo' ? '/flashcards/review' : '/flashcards',
      }
    }
    case 'story':
      return {
        title: 'Read a story',
        detail: step.status === 'done' ? 'Read today' : (step.story?.title ?? 'You have read them all'),
        action: 'Read',
        to: step.status === 'todo' && step.story ? `/stories/${step.story.id}` : '/stories',
      }
    case 'grammar': {
      const { topic, due } = step
      if (step.status !== 'todo') return { title: 'Practise grammar', detail: step.status === 'done' ? 'Practised today' : 'Nothing due', action: 'Open', to: '/grammar' }
      if (due > 0) return { title: 'Practise grammar', detail: `${count(due, 'exercise')} due`, action: 'Practise', to: '/grammar/review' }
      return { title: 'Practise grammar', detail: topic?.title, action: 'Learn', to: topic ? topicPath(topic.id) : '/grammar' }
    }
    case 'questions':
      return {
        title: 'Answer questions',
        detail: step.status === 'none' ? 'No questions yet' : step.status === 'done' ? `${count(step.answered, 'question')} answered` : `${step.answered} of ${count(step.goal, 'question')}`,
        action: 'Answer',
        to: step.status === 'todo' ? questionPractice() : '/questions',
      }
  }
}

function StepMark({ status }: { status: PlanStatus }) {
  if (status === 'done') {
    return (
      <span className="flex size-4.5 shrink-0 items-center justify-center rounded-full bg-sage-dot text-main">
        <Check size={12} strokeWidth={3} aria-hidden />
        <span className="sr-only">Done</span>
      </span>
    )
  }
  return <span aria-hidden className={clsx('size-4.5 shrink-0 rounded-full border-[1.5px]', status === 'todo' ? 'border-muted/60' : 'border-line-strong border-dashed')} />
}

/** "12 cards · 1 story", or nothing before the first one. */
function studiedLine({ cards, stories, exercises, questions }: StudiedToday): string {
  return [cards && count(cards, 'card'), stories && count(stories, 'story', 'stories'), exercises && count(exercises, 'grammar exercise'), questions && count(questions, 'question')].filter(Boolean).join(' · ')
}

/**
 * What to study today, in order in the Learning language, and what was studied so far. Only the first step that waits has the page's main button, so there
 * is always one clear next thing to do. With every step done, the day is done: more is offered below, never asked for.
 */
export function DayPlan({ studied }: { studied?: StudiedToday }) {
  const language = useLanguage()
  const plan = useDayPlan()
  const enabled = useFeatures()
  const steps = plan?.filter((step) => enabled.some((f) => f.id === FEATURE_OF[step.id]))
  if (steps && !steps.length) return null
  const next = steps?.find((s) => s.status === 'todo')
  const counted = steps?.filter((s) => s.status !== 'none') ?? []
  const done = counted.filter((s) => s.status === 'done').length
  const allDone = counted.length > 0 && done === counted.length
  const line = studied && studiedLine(studied)
  return (
    <>
      <Section data-tour="today-plan" className="flex flex-col overflow-hidden" aria-busy={!steps}>
        <SectionHeader
          title={
            allDone ? (
              `${language.name} is done for today`
            ) : (
              <>
                Your{' '}
                {/* A finger-high target, without a taller title. */}
                <span className="[&>a]:-my-2.5 [&>a]:inline-block [&>a]:py-2.5">
                  <LanguageLink inTitle />
                </span>{' '}
                today
              </>
            )
          }
          action={counted.length > 0 && <span className="text-small text-muted tabular-nums">{`${done} of ${counted.length} done`}</span>}
          className="px-5 pt-3.5 pb-3"
        />
        {/* Its own height while it loads, so the page below does not jump. */}
        {!steps && <div className="h-56 border-t border-line" />}
        {steps && (
          <ol>
            {steps.map((step) => {
              const { title, detail, action, to } = describe(step)
              const waits = step.status === 'todo'
              return (
                <li key={step.id} className="flex min-h-14 items-center gap-3 border-t border-line px-5 py-2">
                  <StepMark status={step.status} />
                  <Link to={to} className="group flex min-h-10 min-w-0 flex-1 flex-col justify-center sm:flex-row sm:items-center sm:justify-start sm:gap-3">
                    <span className={clsx('text-body font-medium group-hover:underline sm:w-40 sm:shrink-0', !waits && 'text-muted')}>{title}</span>
                    {/* Two lines on a phone, where the button leaves little room. */}
                    <span className="line-clamp-2 text-small text-muted tabular-nums sm:line-clamp-1">{detail}</span>
                  </Link>
                  {waits && (
                    <Link to={to} aria-label={`${action}: ${title}`} className={buttonClass({ variant: step === next ? 'primary' : 'outline', size: 'sm', className: 'pointer-coarse:h-10' })}>
                      {action}
                    </Link>
                  )}
                </li>
              )
            })}
          </ol>
        )}
        {line && (
          <p className="border-t border-line bg-soft px-5 py-2.5 text-small text-ink-2 tabular-nums">
            <span className="text-muted">{allDone ? 'You did' : 'Done so far'}:</span> {line}
          </p>
        )}
      </Section>
      {allDone && <ExtraPractice />}
    </>
  )
}
