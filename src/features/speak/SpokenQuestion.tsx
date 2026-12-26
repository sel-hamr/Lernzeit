import type { ReactNode } from 'react'
import { Volume2 } from 'lucide-react'
import { Meaning } from '@/components/Meaning'
import { Button } from '@/components/ui/Button'
import { useSay } from '@/components/useSay'
import { useLearningText } from '@/data/hooks'
import type { QuestionWithAnswer } from '@lernzeit/core/types'

/** Text in the Learning language with a button that reads it. */
export function Spoken({ text, label, children }: { text: string; label: string; children: ReactNode }) {
  const say = useSay()
  return (
    <div className="flex items-center justify-center gap-1">
      {children}
      <Button variant="ghost" iconOnly className="size-10" aria-label={label} title={label} onClick={() => say(text)}>
        <Volume2 size={18} strokeWidth={1.8} />
      </Button>
    </div>
  )
}

/** The Question with its meaning. `quiet` leaves the speaker out, so it is not heard in a recording. */
export function SpokenQuestion({ question, quiet = false }: { question: QuestionWithAnswer; quiet?: boolean }) {
  const learning = useLearningText()
  const heading = (
    <h2 {...learning} className="text-[22px] leading-tight font-semibold tracking-[-0.01em] sm:text-[26px]">
      {question.question}
    </h2>
  )
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      {quiet ? (
        <div className="flex min-h-10 items-center">{heading}</div>
      ) : (
        <Spoken text={question.question} label="Play the question">
          {heading}
        </Spoken>
      )}
      {question.english && (
        <p className="text-body text-muted">
          <Meaning text={question.english} />
        </p>
      )}
    </div>
  )
}
