import { useState } from 'react'
import { Link } from 'react-router'
import { MessageCircleQuestionMark } from 'lucide-react'
import { KeepLanguage } from '@/app/learningLanguage'
import { LanguageLink } from '@/components/LanguagePicker'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { Switch } from '@/components/ui/form'
import { EmptyState, PageHeader, Section } from '@/components/ui/primitives'
import { useLanguage, useQuestions, useResponses } from '@/data/hooks'
import { useLocalResults } from '@/data/localProgress'
import { useStoredToggle } from '@/lib/browser'
import { canRecord } from '@/lib/recorder'
import { listed } from '@lernzeit/core/text'
import { PREPARE_SECONDS, speakOrder, takeSeconds, type SpeakResult } from '@lernzeit/core/speakRounds'
import type { QuestionResponse, QuestionWithAnswer } from '@lernzeit/core/types'
import { SpokenQuestion } from './SpokenQuestion'
import { SpeakRoundView } from './SpeakRoundView'

interface Started {
  question: QuestionWithAnswer
  times: number[]
  record: boolean
  /** The same Question can be practised twice in a row, as a new round. */
  round: number
}

export default function SpeakPage() {
  const { code } = useLanguage()
  const questions = useQuestions()
  const responses = useResponses()
  const results = useLocalResults<SpeakResult>('speak', code)
  const [started, setStarted] = useState<Started | null>(null)

  if (started) {
    return (
      // A round stays in the language it started in, whatever another device switches to.
      <KeepLanguage>
        <SpeakRoundView
          key={started.round}
          question={started.question}
          times={started.times}
          record={started.record}
          onAgain={() => setStarted({ ...started, round: started.round + 1 })}
          onLeave={() => setStarted(null)}
        />
      </KeepLanguage>
    )
  }
  return (
    <>
      <PageHeader title="Speak" subtitle={<LanguageLink />} />
      {questions && responses && results ? (
        <ChooseQuestion key={code} questions={questions} responses={responses} results={results} onStart={(start) => setStarted({ ...start, round: 0 })} />
      ) : (
        <div className="h-60" aria-busy="true" />
      )}
    </>
  )
}

function ChooseQuestion({
  questions,
  responses,
  results,
  onStart,
}: {
  questions: QuestionWithAnswer[]
  responses: QuestionResponse[]
  results: Record<string, SpeakResult>
  onStart: (start: Omit<Started, 'round'>) => void
}) {
  const language = useLanguage()
  const [skipped, setSkipped] = useState(0)
  const [record, setRecord] = useStoredToggle('lernzeit-speak-record', true)
  const [sameTime, setSameTime] = useStoredToggle('lernzeit-speak-same-time', false)
  const order = speakOrder(questions, responses, results)
  const question = order[skipped % order.length]

  if (!question) {
    return (
      <div className="rounded-section border border-line">
        <EmptyState
          icon={<MessageCircleQuestionMark size={20} strokeWidth={1.6} />}
          title={`No ${language.name} questions yet`}
          action={
            <Link to="/questions" className={buttonClass({ variant: 'primary' })}>
              Go to Questions
            </Link>
          }
        >
          Speak uses the questions from Questions.
        </EmptyState>
      </div>
    )
  }

  const times = takeSeconds(question.level, sameTime)
  const recordable = canRecord()
  return (
    <div className="mx-auto flex w-full max-w-160 flex-col gap-4">
      <Section className="flex flex-col gap-6 px-4 py-7 sm:px-6">
        <SpokenQuestion question={question} />
        <p className="text-center text-body text-muted">
          Think for {PREPARE_SECONDS} seconds. Then say your answer three times: {sameTime ? `${times[0]} seconds each` : `${listed(times.map(String))} seconds`}.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="primary" size="lg" onClick={() => onStart({ question, times, record: record && recordable })}>
            Start
          </Button>
          {order.length > 1 && (
            <Button variant="outline" size="lg" onClick={() => setSkipped(skipped + 1)}>
              Other question
            </Button>
          )}
        </div>
      </Section>
      <Section className="flex flex-col gap-2 px-4 py-3 sm:px-6">
        {recordable ? (
          <Switch checked={record} onChange={setRecord} label="Record my voice" description="Recordings never leave this device. They are gone when you leave." />
        ) : (
          <p className="py-1 text-small text-muted">This browser cannot record. You can still speak with the timer.</p>
        )}
        <Switch checked={sameTime} onChange={setSameTime} label="Same time each take" description="Work on mistakes, not on speed." />
      </Section>
    </div>
  )
}
