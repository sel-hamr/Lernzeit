import { Link, useNavigate } from 'react-router'
import clsx from 'clsx'
import { Check, Play, Plus, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Meaning } from '@/components/Meaning'
import { Chip, Dot, EmptyState, PageHeader, PriorityChip, ProgressBar, Section, SectionHeader, StatStrip } from '@/components/ui/primitives'
import { CardImage } from '@/components/CardImage'
import { CardGerman } from '@/components/GermanWord'
import { useUI } from '@/app/ui'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { useFeatures } from '@/app/plugins'
import { useLanguage, usePracticeRuns, useTasks, useTopics } from '@/data/hooks'
import { useTodayProgress, type TopicProgress } from '@/data/progress'
import { useWordOfTheDay } from '@/data/stats'
import { useLanguageTopicId, useStudyActivity } from '@/data/streak'
import { setTopicGoal } from '@/data/topics'
import { isDueToday, isOverdue, toggleTaskDone } from '@/data/tasks'
import { useStartTimer } from '@/features/timer/useStartTimer'
import { GOALS_ID } from '@/features/settings/goalsCard'
import { PRIORITY_ORDER } from '@/lib/colors'
import { cardText } from '@lernzeit/core/wordCards'
import { formatPracticeTime, practiceTotals } from '@lernzeit/core/practice'
import { count } from '@lernzeit/core/text'
import { useSay } from '@/components/useSay'
import { uniformGoals } from '@lernzeit/core/goals'
import { dateKey, formatClock, formatDayMonthShort, formatLongDate, formatMinutesShort } from '@lernzeit/core/time'
import { isPaused } from '@lernzeit/core/timer'
import { DayPlan } from './DayPlan'

/** The first goal offered: small enough to reach on a busy day. */
const FIRST_GOAL_MINUTES = 10

/** The links and quiet buttons in a card's header: 40px high to a finger, without a taller header. */
const headerAction = 'inline-flex h-auto min-h-10 items-center -my-2.5 px-0 text-small text-accent-ink hover:text-ink'

function GoalRow({ row, running, onStart }: { row: TopicProgress; running: boolean; onStart: () => void }) {
  const { topic, goal, done, left, hit } = row
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3">
      <div className="flex min-w-50 flex-[1_1_220px] flex-col gap-2">
        <div className="flex justify-between gap-3 text-body">
          <span className="flex items-center gap-2 font-medium">
            <Dot color={topic.color} />
            {topic.name}
          </span>
          <span className="text-muted tabular-nums">
            {goal ? `${formatMinutesShort(done)} of ${formatMinutesShort(goal)}` : formatMinutesShort(done)}
          </span>
        </div>
        {goal > 0 && <ProgressBar value={done / goal} color={topic.color} label={`${topic.name} progress`} />}
      </div>
      {/* Once this wraps under the bar (row narrower than 420px), spread it across the row. */}
      <div className="ml-auto flex items-center gap-4 @max-[420px]:w-full @max-[420px]:justify-between">
        <div className="w-19 text-right text-small font-medium tabular-nums @max-[420px]:w-auto @max-[420px]:text-left">
          {goal === 0 ? (
            <span className="text-muted">No goal</span>
          ) : hit ? (
            <span className="inline-flex items-center gap-1 text-sage-ink">
              <Check size={15} strokeWidth={2.2} /> Done
            </span>
          ) : (
            `${formatMinutesShort(left)} left`
          )}
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={onStart}
          className={clsx('w-21 pointer-coarse:h-10', running && 'border-sage-border bg-sage text-sage-ink hover:bg-sage')}
          icon={running ? <span className="size-1.5 animate-pulse rounded-full bg-sage-dot" /> : <Play size={10} fill="currentColor" strokeWidth={0} />}
        >
          {running ? 'Running' : 'Start'}
        </Button>
      </div>
    </div>
  )
}

function DailyGoals() {
  const progress = useTodayProgress()
  const startTimer = useStartTimer()
  const navigate = useNavigate()
  const canEdit = useCanEditLibrary()
  const language = useLanguage()
  const languageTopicId = useLanguageTopicId()
  const isRunning = (row: TopicProgress) => progress.timer?.topicId === row.topic.id && !isPaused(progress.timer)
  // A topic with no goal today and no time is someone else's: Settings and the timer still list it.
  const rows = progress.topics.filter((row) => row.goal > 0 || row.done > 0 || isRunning(row))
  const languageTopic = progress.topics.find((row) => row.topic.id === languageTopicId)?.topic
  const needsGoal = !!languageTopic && !Object.values(languageTopic.goalMinutes).some((minutes) => minutes > 0)
  return (
    <Section data-tour="today-goals" className="flex flex-col px-5 pt-3.5 pb-1 @container">
      <SectionHeader title="Daily goals" action={<span className="text-small text-muted">Resets at midnight</span>} className="pb-3" />
      {progress.topics.length === 0 ? (
        <EmptyState title="No topics yet" action={canEdit && <Button onClick={() => navigate('/settings')}>Add a topic</Button>}>
          Topics hold your daily goals, for example 30 min a day.
        </EmptyState>
      ) : (
        <>
          {rows.map((row) => (
            <GoalRow key={row.topic.id} row={row} running={isRunning(row)} onStart={() => void startTimer(row.topic.id, { leftMinutes: row.left })} />
          ))}
          {needsGoal ? (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line py-3">
              <p className="min-w-0 flex-[1_1_180px] text-small text-pretty text-muted">{language.name} has no goal yet. A little every day is what stays.</p>
              <Button size="sm" className="pointer-coarse:h-10" onClick={() => void setTopicGoal(languageTopic.id, uniformGoals(FIRST_GOAL_MINUTES))}>
                Set a goal: {FIRST_GOAL_MINUTES} min a day
              </Button>
            </div>
          ) : (
            rows.length === 0 && (
              <p className="border-t border-line py-3 text-small text-muted">
                No goals today.{' '}
                <Link to={`/settings#${GOALS_ID}`} className="text-accent-ink hover:text-ink">
                  Change your goals
                </Link>
              </p>
            )
          )}
        </>
      )}
    </Section>
  )
}

function TodaysSessions() {
  const { sessions } = useTodayProgress()
  const topics = useTopics(true)
  const { openLogTime } = useUI()
  const ordered = [...sessions].sort((a, b) => a.start - b.start)
  return (
    <Section className="flex flex-col px-5 pt-3.5 pb-1">
      <SectionHeader
        title="Today's sessions"
        className="pb-3"
        action={
          <>
            <Button variant="quiet" size="sm" className={headerAction} onClick={() => openLogTime()}>
              Log time
            </Button>
            <span aria-hidden className="h-3.5 w-px bg-line-strong" />
            <Link to="/history" className={headerAction}>
              See history
            </Link>
          </>
        }
      />
      {ordered.length === 0 ? (
        <p className="border-t border-line py-3 text-small text-muted">No sessions yet. Time from the timer and from practice shows up here.</p>
      ) : (
        ordered.map((s) => {
          const topic = topics.find((t) => t.id === s.topicId)
          return (
            <div key={s.id} className="flex items-center gap-3.5 border-t border-line py-3">
              <div className="w-24 shrink-0 text-small text-muted tabular-nums">
                {formatClock(s.start)}–{formatClock(s.end)}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-body font-medium">{topic?.name ?? 'Deleted topic'}</span>
                {s.note && <span className="truncate text-small text-muted">{s.note}</span>}
              </div>
              <Chip tone="topic" color={topic?.color}>
                {Math.max(1, Math.round(s.minutes))} min
              </Chip>
            </div>
          )
        })
      )}
    </Section>
  )
}

function WordOfTheDay() {
  const { card, loaded } = useWordOfTheDay()
  const say = useSay()
  const language = useLanguage()
  const { openCardEditor } = useUI()
  const canEdit = useCanEditLibrary()
  if (!loaded) return <Section className="h-75" />
  if (!card) {
    return (
      <Section>
        <EmptyState title="Word of the day" action={canEdit && <Button variant="soft" icon={<Plus size={16} strokeWidth={1.8} />} onClick={() => openCardEditor()}>Add card</Button>}>
          {canEdit ? 'Add flashcards and a learned word will show up here every day.' : 'Practise flashcards and a learned word will show up here every day.'}
        </EmptyState>
      </Section>
    )
  }
  return (
    <Section className="flex flex-col gap-3 p-2.5">
      <Link to={`/flashcards?card=${card.id}`} aria-label={`Open ${card.german}`}>
        <CardImage imageId={card.imageId} emoji={card.emoji} label={card.german} seed={card.id} alt={card.english} className="h-30" />
      </Link>
      <div className="flex items-start justify-between gap-3 px-2 pb-1.5">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="text-chip text-muted">Word of the day</div>
          <div className="text-[20px] font-semibold tracking-[-0.01em]">
            <CardGerman card={card} />
          </div>
          <div className="self-start text-body text-muted">
            {card.gender ? 'the ' : ''}
            <Meaning text={card.english} />
            {card.plural && (
              <>
                {' · plural '}
                {card.plural}
              </>
            )}
          </div>
          {card.exampleDe && (
            <div className="pt-1.5 text-body" lang={language.speech} dir="auto">
              {card.exampleDe}
            </div>
          )}
        </div>
        <Button
          variant="outline"
          iconOnly
          aria-label={`Play ${language.name} audio`}
          onClick={() => say(cardText(card, language.code))}
        >
          <Volume2 size={18} strokeWidth={1.8} />
        </Button>
      </div>
    </Section>
  )
}

function TodoToday() {
  const tasks = useTasks()
  const { openTaskEditor } = useUI()
  const today = dateKey()
  const list = (tasks ?? [])
    .filter((t) => isDueToday(t, today) || t.status === 'doing' || (t.status === 'done' && t.doneAt && dateKey(t.doneAt) === today && (t.dueDate ?? '') <= today))
    .sort((a, b) => {
      const doneA = a.status === 'done' ? 1 : 0
      const doneB = b.status === 'done' ? 1 : 0
      return doneA - doneB || PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority) || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')
    })
  return (
    <Section className="flex flex-col px-5 pt-3.5 pb-1">
      <SectionHeader
        title="To do today"
        className="pb-3"
        action={
          <Link to="/board" className={headerAction}>
            Open board
          </Link>
        }
      />
      {list.length === 0 ? (
        <div className="flex items-center justify-between gap-3 border-t border-line py-2">
          <p className="text-small text-muted">Nothing due today.</p>
          <Button variant="ghost" size="sm" className="pointer-coarse:h-10" icon={<Plus size={14} strokeWidth={1.8} />} onClick={() => openTaskEditor({ status: 'todo', dueDate: today })}>
            Add task
          </Button>
        </div>
      ) : (
        list.map((task) => {
          const done = task.status === 'done'
          const overdue = isOverdue(task, today)
          return (
            <div key={task.id} className="flex items-center gap-3 border-t border-line py-3 text-body">
              {/* The label is the target: 40px for a finger, around a small box. */}
              <label className="-m-2.75 flex size-10 shrink-0 cursor-pointer items-center justify-center">
                <input
                  type="checkbox"
                  checked={done}
                  onChange={() => void toggleTaskDone(task.id)}
                  aria-label={done ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
                  className="size-4.5 cursor-pointer accent-accent"
                />
              </label>
              <button type="button" onClick={() => openTaskEditor({ taskId: task.id })} className="-my-2 flex min-h-10 min-w-0 flex-1 flex-col justify-center text-left">
                <span className={clsx('truncate', done && 'text-muted line-through')}>{task.title}</span>
                {overdue && <span className="text-chip font-medium text-red-ink">Overdue · {formatDayMonthShort(task.dueDate!)}</span>}
              </button>
              <PriorityChip priority={task.priority} />
            </div>
          )
        })
      )}
    </Section>
  )
}

export function TodayPage() {
  const progress = useTodayProgress()
  const language = useLanguage()
  const activity = useStudyActivity()
  const timerOn = useFeatures().some((f) => f.id === 'timer')
  const { openCardEditor } = useUI()
  const canEdit = useCanEditLibrary()
  const navigate = useNavigate()
  // Today's practice runs of the current Learning language, added up.
  const practised = practiceTotals((usePracticeRuns() ?? []).filter((r) => r.day === progress.today))
  const { goalCount, totalLeft, totalGoal } = progress
  const goalsLine = goalCount > 0 && (totalLeft === 0 ? 'every goal reached' : `${formatMinutesShort(totalLeft)} left to reach your goals`)
  const subtitle = [formatLongDate(progress.today), goalsLine].filter(Boolean).join(' · ')
  const timerButton = (className: string) =>
    timerOn && (
      <Button variant="outline" className={className} icon={<Play size={12} fill="currentColor" strokeWidth={0} />} onClick={() => navigate('/timer')}>
        {progress.timer ? 'Open timer' : 'Start timer'}
      </Button>
    )

  return (
    <>
      <PageHeader
        title="Today"
        subtitle={subtitle}
        actions={
          <>
            {canEdit && (
              <Button variant="ghost" icon={<Plus size={15} strokeWidth={1.8} />} onClick={() => openCardEditor()}>
                Add card
              </Button>
            )}
            {timerButton('max-md:hidden')}
          </>
        }
      />

      <DayPlan studied={activity?.studied} />
      {/* On a phone the plan comes first. */}
      {timerButton('md:hidden')}

      <StatStrip
        items={[
          { value: formatMinutesShort(progress.totalDone), label: totalGoal ? `studied today, of ${formatMinutesShort(totalGoal)}` : 'studied today' },
          { value: activity ? count(activity.streak, 'day') : '–', label: `${language.name} streak` },
          { value: formatPracticeTime(practised.ms), label: `${count(practised.reviewed, `${language.name} card`)} practised`, to: '/flashcards', title: 'Open your decks' },
        ]}
      />

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[3_1_420px] flex-col gap-4">
          <DailyGoals />
          <TodaysSessions />
        </div>
        <div className="flex min-w-0 flex-[2_1_300px] flex-col gap-4">
          <WordOfTheDay />
          <TodoToday />
        </div>
      </div>
    </>
  )
}
