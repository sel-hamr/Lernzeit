import { useState } from 'react'
import { Link } from 'react-router'
import clsx from 'clsx'
import { ArrowLeft, CalendarDays, ChevronDown, ChevronRight, Play } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState, PageHeader, Section } from '@/components/ui/primitives'
import { CardGerman } from '@/components/GermanWord'
import { KeepPageLanguage } from '@/app/learningLanguage'
import { useLanguage, useToday } from '@/data/hooks'
import { stripCloze } from '@lernzeit/core/german'
import { formatLongDate, parseDateKey, weekdayOf, WEEKDAY_SHORT } from '@lernzeit/core/time'
import { formatPracticeDay, monthOf, wordCount } from '@lernzeit/core/practiceDays'
import { useDayWords, usePractise, type DayWords } from './practiceDaysData'

/** Months shown open; older ones fold away so a long history stays short. */
const OPEN_MONTHS = 2
/** Words previewed on a day's row; the line clips whatever does not fit. */
const PREVIEW = 8

const monthLabel = (day: string) => parseDateKey(day).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

/** Every day you practised flashcards, one row each: open a day to see its words, or practise it again. */
export default function PracticeDaysPage() {
  return (
    <KeepPageLanguage>
      <DayList />
    </KeepPageLanguage>
  )
}

function DayList() {
  const list = useDayWords()
  const today = useToday()
  const language = useLanguage()
  const practise = usePractise()
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set())

  if (!list) return <div className="h-60" aria-busy="true" />

  const total = new Set(list.flatMap((d) => d.words.map((c) => c.id))).size
  const todays = list.find((d) => d.day === today)
  const months: { month: string; days: DayWords[] }[] = []
  for (const entry of list) {
    const month = monthOf(entry.day)
    const last = months.at(-1)
    if (last?.month === month) last.days.push(entry)
    else months.push({ month, days: [entry] })
  }

  return (
    <>
      <Link to="/flashcards" className="-mb-3 flex items-center gap-1 self-start text-small font-medium text-muted transition-colors hover:text-ink">
        <ArrowLeft size={15} strokeWidth={1.8} aria-hidden />
        Flashcards
      </Link>
      <PageHeader
        title="Practice days"
        subtitle={list.length > 0 && `${wordCount(total)} over ${list.length} ${list.length === 1 ? 'day' : 'days'}`}
        actions={
          todays && (
            <Button variant="primary" icon={<Play size={15} strokeWidth={2} />} onClick={() => practise(todays.words)}>
              Practise today · {todays.words.length.toLocaleString('en')}
            </Button>
          )
        }
      />

      {list.length === 0 ? (
        <Section>
          <EmptyState icon={<CalendarDays size={20} strokeWidth={1.7} />} title={`No ${language.name} practice days yet`}>
            Every word you practise in Flashcards is added to that day, so you can practise the whole day again later.
          </EmptyState>
        </Section>
      ) : (
        <div className="flex flex-col gap-7">
          {months.map(({ month, days }, i) => {
            const open = i < OPEN_MONTHS || unfolded.has(month)
            const words = days.reduce((sum, d) => sum + d.words.length, 0)
            const summary = `${days.length} ${days.length === 1 ? 'day' : 'days'} · ${wordCount(words)}`
            if (!open) {
              return (
                <button
                  key={month}
                  type="button"
                  aria-expanded={false}
                  onClick={() => setUnfolded((prev) => new Set(prev).add(month))}
                  className="group flex h-14 items-center justify-between gap-3 rounded-section border border-line bg-main px-5 text-left transition-colors hover:border-line-strong"
                >
                  <span className="text-body font-semibold">{monthLabel(days[0].day)}</span>
                  <span className="flex items-center gap-1.5 text-small text-muted tabular-nums">
                    {summary}
                    <ChevronDown size={16} strokeWidth={1.8} aria-hidden className="transition-transform group-hover:translate-y-0.5" />
                  </span>
                </button>
              )
            }
            return (
              <section key={month} className="flex flex-col gap-3">
                <div className="flex items-baseline justify-between gap-3 px-1">
                  <h2 className="text-section font-semibold">{monthLabel(days[0].day)}</h2>
                  <span className="text-small text-muted tabular-nums">{summary}</span>
                </div>
                <Section className="overflow-hidden">
                  <ul>
                    {days.map((d, j) => (
                      <DayRow key={d.day} entry={d} today={today} first={j === 0} onPractise={() => practise(d.words)} />
                    ))}
                  </ul>
                </Section>
              </section>
            )
          })}
        </div>
      )}
    </>
  )
}

/** One day: a small date badge, its word count, a line of its words, and Practise. The whole row opens the day. */
function DayRow({ entry, today, first, onPractise }: { entry: DayWords; today: string; first: boolean; onPractise: () => void }) {
  const { code } = useLanguage()
  const isToday = entry.day === today
  const label = formatPracticeDay(entry.day, today)
  const title = label === 'Today' || label === 'Yesterday' ? label : formatLongDate(entry.day)
  return (
    <li className={clsx('group relative flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-soft sm:px-5', !first && 'border-t border-line')}>
      <div
        aria-hidden
        className={clsx(
          'flex size-12 shrink-0 flex-col items-center justify-center rounded-img leading-none',
          isToday ? 'bg-sage text-sage-ink' : 'bg-field text-ink-2',
        )}
      >
        <span className="text-[18px] font-semibold tabular-nums">{parseDateKey(entry.day).getDate()}</span>
        <span className="mt-1 text-[10.5px] font-medium tracking-wide uppercase">{WEEKDAY_SHORT[weekdayOf(entry.day)]}</span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-baseline gap-2">
          {/* The link covers the row; the Practise button sits above it. */}
          <Link to={`/flashcards/days/${entry.day}`} state={{ language: code }} className="truncate text-body font-semibold after:absolute after:inset-0">
            <span className="sm:hidden">{label}</span>
            <span className="max-sm:hidden">{title}</span>
          </Link>
          <span className="shrink-0 text-small text-muted tabular-nums">{wordCount(entry.words.length)}</span>
        </div>
        <div className="flex h-6 flex-wrap gap-1.5 overflow-hidden" aria-hidden>
          {entry.words.slice(0, PREVIEW).map((card) => (
            <span key={card.id} className="inline-flex h-6 max-w-44 items-center rounded-full bg-field px-2.5 text-chip">
              <CardGerman card={{ ...card, german: stripCloze(card.german) }} className="truncate" />
            </span>
          ))}
        </div>
      </div>

      <Button variant="outline" size="sm" icon={<Play size={14} strokeWidth={2} />} onClick={onPractise} className="relative shrink-0 max-sm:hidden">
        Practise
      </Button>
      <ChevronRight size={18} strokeWidth={1.8} aria-hidden className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
    </li>
  )
}
