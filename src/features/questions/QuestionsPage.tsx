import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import clsx from 'clsx'
import { ChevronDown, MessageCircleQuestionMark, Play, Plus } from 'lucide-react'
import { LanguageTabs } from '@/components/LanguageTabs'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { Chip, EmptyState, PageHeader, Section } from '@/components/ui/primitives'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { useLanguage, useLearningText, useMeaningText, useQuestions, useResponses } from '@/data/hooks'
import type { QuestionWithAnswer } from '@lernzeit/core/types'
import { groupBySet } from '@lernzeit/core/questions'
import { count } from '@lernzeit/core/text'
import { practicePath } from './paths'
import { Inline } from '@/features/grammar/RuleText'
import { QuestionEditorDialog } from './QuestionEditor'

/** A question in its set. With `onOpen` it is a button that opens the question's editor, or just the User's answer. */
function QuestionRow({ question, responses, onOpen }: { question: QuestionWithAnswer; responses: number; onOpen?: () => void }) {
  const learning = useLearningText()
  const meaningText = useMeaningText()
  const content = (
    <>
      <div className="flex min-w-0 flex-[999_1_240px] flex-col gap-0.5">
        <span {...learning} className="text-body font-medium">
          {question.question}
        </span>
        {question.english && (
          <span {...meaningText} className="text-small text-muted">
            <Inline text={question.english} />
          </span>
        )}
      </div>
      <div className="flex flex-[1_1_auto] items-center justify-end gap-2.5">
        {responses > 0 && <span className="text-chip text-muted tabular-nums">{count(responses, 'answer')}</span>}
        {question.myAnswer ? <Chip tone="sage">Your answer</Chip> : <Chip tone="soft">No answer yet</Chip>}
      </div>
    </>
  )
  const rowClass = 'flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-3.5 text-left'
  return (
    <li>
      {onOpen ? (
        <button type="button" onClick={onOpen} className={clsx(rowClass, 'transition-colors hover:bg-soft')}>
          {content}
        </button>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
    </li>
  )
}

export default function QuestionsPage() {
  const learning = useLearningText()
  const language = useLanguage()
  const questions = useQuestions()
  const responses = useResponses()
  const canEdit = useCanEditLibrary()
  const [editing, setEditing] = useState<{ question?: QuestionWithAnswer; set?: string } | null>(null)
  // Two Learning languages can have a set of the same name, so an open set is kept with its language.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const setKey = (set: string) => `${language.code}:${set}`

  const toggle = (set: string) =>
    setExpanded((current) => {
      const next = new Set(current)
      const key = setKey(set)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const groups = useMemo(() => groupBySet(questions ?? []), [questions])
  const answers = useMemo(() => {
    const byQuestion = new Map<string, number>()
    for (const r of responses ?? []) byQuestion.set(r.questionId, (byQuestion.get(r.questionId) ?? 0) + 1)
    return byQuestion
  }, [responses])

  const total = questions?.length ?? 0
  const prepared = questions?.filter((q) => q.myAnswer).length ?? 0

  return (
    <>
      <PageHeader
        title="Questions"
        subtitle={`${count(total, 'question')} · ${prepared} with your answer`}
        actions={
          <>
            {canEdit && (
              <Button variant="soft" icon={<Plus size={16} strokeWidth={1.8} />} onClick={() => setEditing({})}>
                New question
              </Button>
            )}
            {total > 0 && (
              <Link to={practicePath()} className={buttonClass({ variant: 'primary' })}>
                <Play size={15} strokeWidth={1.8} />
                Practise all
              </Link>
            )}
          </>
        }
      />

      <LanguageTabs />

      {questions && !total ? (
        <div className="rounded-section border border-line">
          <EmptyState
            icon={<MessageCircleQuestionMark size={20} strokeWidth={1.6} />}
            title={`No ${language.name} questions yet`}
            action={
              canEdit && (
                <Button variant="soft" icon={<Plus size={16} strokeWidth={1.8} />} onClick={() => setEditing({})}>
                  Write a question
                </Button>
              )
            }
          >
            {canEdit
              ? `Practise answering ${language.name} questions, like in the speaking part of an exam. Write your own answer once, then answer from memory and compare.`
              : `Practise answering ${language.name} questions, like in the speaking part of an exam. They show up here once an Admin adds them.`}
          </EmptyState>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map(({ set, questions: items }) => {
            const open = expanded.has(setKey(set))
            const withAnswer = items.filter((q) => q.myAnswer).length
            return (
              <Section key={set} className="overflow-hidden">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
                  <div className="flex min-w-0 flex-[999_1_220px] flex-col gap-0.5">
                    <h2 {...learning} className="text-section font-semibold">
                      {set}
                    </h2>
                    <p className="text-small text-muted tabular-nums">
                      {count(items.length, 'question')} · {withAnswer} with your answer
                    </p>
                  </div>
                  <div className="flex flex-[1_1_auto] items-center justify-between gap-2 sm:justify-end">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={open}
                      icon={<ChevronDown size={15} strokeWidth={1.8} className={clsx('transition-transform', open && 'rotate-180')} />}
                      onClick={() => toggle(set)}
                    >
                      {open ? 'Hide questions' : 'Show questions'}
                    </Button>
                    <div className="flex gap-2">
                      {canEdit && (
                        <Button variant="soft" size="sm" aria-label={`Add a question to ${set}`} icon={<Plus size={15} strokeWidth={1.8} />} onClick={() => setEditing({ set })}>
                          <span className="hidden sm:inline">Add</span>
                        </Button>
                      )}
                      <Link to={practicePath(set)} className={buttonClass({ variant: 'primary', size: 'sm' })}>
                        <Play size={14} strokeWidth={1.8} />
                        Practise
                      </Link>
                    </div>
                  </div>
                </div>
                {open && (
                  <ul className="animate-fade-in divide-y divide-line border-t border-line">
                    {items.map((q) => (
                      <QuestionRow key={q.id} question={q} responses={answers.get(q.id) ?? 0} onOpen={() => setEditing({ question: q })} />
                    ))}
                  </ul>
                )}
              </Section>
            )
          })}
        </div>
      )}

      <QuestionEditorDialog open={!!editing} question={editing?.question} set={editing?.set} answerOnly={!canEdit} onClose={() => setEditing(null)} />
    </>
  )
}
