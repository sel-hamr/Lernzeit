import { useCallback, useEffect, useEffectEvent, useReducer, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Mic, Square, X } from 'lucide-react'
import { LetterButtons } from '@/components/LetterButtons'
import { Button } from '@/components/ui/Button'
import { useFeedback } from '@/components/ui/feedback'
import { Field, Textarea } from '@/components/ui/form'
import { useLanguage, useLearningText, useSettings } from '@/data/hooks'
import { saveLocalResult } from '@/data/localProgress'
import { saveResponse } from '@/data/questions'
import { useActiveStudyTime, useStudyTopicId, type ActiveRun } from '@/data/studyTime'
import { recordQuestionTime } from '@/data/timer'
import { stopSpeaking } from '@/data/voice'
import { isTypingTarget } from '@/lib/browser'
import { createRecorder } from '@/lib/recorder'
import { MIN_TAKE_SECONDS, modelAnswer, PREPARE_SECONDS, speakRound, speakWords, startSpeakRound, type Felt, type SpeakResult, type SpeakRound, type Take } from '@lernzeit/core/speakRounds'
import type { QuestionWithAnswer } from '@lernzeit/core/types'
import { Spoken, SpokenQuestion } from './SpokenQuestion'
import { TakePlayers } from './TakePlayers'
import { TakeTimer } from './TakeTimer'

/** What the microphone is doing. After a refusal the round goes on without it and does not ask again. */
type Microphone = 'on' | 'asking' | 'off' | 'refused'

const recordSpeakTime = (run: ActiveRun) => recordQuestionTime({ ...run, set: 'Speaking' })

/** Keeps the phone's screen on: it would lock in the middle of a take, as nobody touches it while speaking. */
function useScreenOn(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    const lock = navigator.wakeLock.request('screen').catch(() => undefined)
    return () => void lock.then((l) => l?.release())
  }, [on])
}

/** One Question from thinking to the last take. */
export function SpeakRoundView({ question, times, record, onAgain, onLeave }: { question: QuestionWithAnswer; times: number[]; record: boolean; onAgain: () => void; onLeave: () => void }) {
  const { code } = useLanguage()
  const { toast } = useFeedback()
  const settings = useSettings()
  const model = modelAnswer(question)
  const [round, dispatch] = useReducer(speakRound, undefined, () => startSpeakRound(times, !!model))
  const [recorder] = useState(createRecorder)
  const [microphone, setMicrophone] = useState<Microphone>(record ? 'on' : 'off')
  const [thought, setThought] = useState(false)
  const [text, setText] = useState('')
  const [saved, setSaved] = useState(false)
  // When the running take began. Empty once it is ending, so it ends only once.
  const began = useRef<number | undefined>(undefined)
  const mainButton = useRef<HTMLButtonElement>(null)
  const { step, takes } = round
  const speaking = step.kind === 'speaking'
  const asking = microphone === 'asking'
  const seconds = times[takes.length]

  const topicId = useStudyTopicId()
  useActiveStudyTime({ kind: 'speaking', id: question.id, topicId, enabled: settings.countQuestionTime, save: recordSpeakTime })
  useScreenOn(speaking)

  // Leaving frees the microphone and the recordings, and stops the voice.
  useEffect(
    () => () => {
      recorder.release()
      stopSpeaking()
    },
    [recorder],
  )

  // Each step brings its own main button, so a keyboard goes on from there.
  useEffect(() => mainButton.current?.focus({ preventScroll: true }), [step, asking])

  const begin = useCallback(() => {
    began.current = Date.now()
    dispatch({ type: 'start' })
  }, [])

  const start = async () => {
    stopSpeaking()
    if (microphone !== 'on') return begin()
    setMicrophone('asking')
    const result = await recorder.start()
    if (result === 'stopped') return
    setMicrophone(result === 'recording' ? 'on' : 'refused')
    begin()
    // Hidden while the browser asked for the microphone.
    if (document.visibilityState === 'hidden') drop()
  }

  const startWithoutRecording = () => {
    recorder.cancel()
    setMicrophone('off')
    begin()
  }

  const stop = async () => {
    if (began.current === undefined) return
    const spoken = Math.min(seconds, Math.round((Date.now() - began.current) / 1000))
    began.current = undefined
    const take: Take = { seconds: spoken, url: await recorder.stop() }
    dispatch({ type: 'stop', take })
    if (spoken < MIN_TAKE_SECONDS) return
    const lengths = [...takes, take].map((t) => t.seconds)
    await saveLocalResult<SpeakResult>('speak', code, question.id, () => ({ at: Date.now(), seconds: lengths }))
  }

  const drop = useCallback(() => {
    if (began.current === undefined) return
    began.current = undefined
    recorder.cancel()
    dispatch({ type: 'hide' })
  }, [recorder])

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') drop()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [drop])

  const saveText = async () => {
    if (saved || !(await saveResponse(question.id, text))) return
    setSaved(true)
    toast('Answer saved')
  }

  /** Leaves the round. What was typed is kept. */
  const leave = async (then: () => void) => {
    await saveText()
    then()
  }

  const onEscape = useEffectEvent(() => void leave(onLeave))
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isTypingTarget(e.target)) onEscape()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const { title, hint } = stepText(round, { asking, thought, microphone })
  const finishButton = takes.length > 0 && !asking && (
    <Button variant="ghost" size="lg" onClick={() => dispatch({ type: 'finish' })}>
      Finish here
    </Button>
  )

  return (
    <div className="mx-auto flex w-full max-w-160 flex-col gap-4">
      <h1 className="sr-only">Speak</h1>
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => void leave(onLeave)} className="-ml-2 flex h-10 items-center gap-1.5 rounded-row px-2 text-small text-muted hover:text-ink">
          <X size={16} strokeWidth={1.8} aria-hidden /> End
        </button>
        {step.kind !== 'end' && step.kind !== 'compare' && (
          <span className="text-small text-muted tabular-nums">{step.kind === 'prepare' ? 'Get ready' : `Take ${takes.length + 1} of ${times.length}`}</span>
        )}
      </div>

      <article className="flex flex-col gap-5 rounded-flash border border-line bg-main px-4 py-6 shadow-panel sm:px-6">
        <SpokenQuestion question={question} quiet={speaking || asking} />
        <div role="status" className="flex flex-col gap-1 text-center">
          <p className="text-section font-medium">{title}</p>
          {hint && <p className="text-small text-muted">{hint}</p>}
        </div>

        {step.kind === 'prepare' && <TakeTimer key="prepare" seconds={PREPARE_SECONDS} running onEnd={() => setThought(true)} />}
        {(step.kind === 'ready' || speaking) && <TakeTimer key={`${takes.length}:${step.kind}`} seconds={seconds} running={speaking} onEnd={() => void stop()} />}
        {(step.kind === 'prepare' || step.kind === 'ready' || speaking) && <Words question={question} />}
        {step.kind === 'compare' && model && <ModelAnswer text={model} own={!!question.myAnswer?.trim()} />}
        {step.kind === 'end' && (
          <>
            {takes.some((t) => t.url) && <TakePlayers takes={takes} />}
            {takes.length > 1 && <FeltChoice take={takes.length} onChoose={(felt) => void saveLocalResult<SpeakResult>('speak', code, question.id, (before) => ({ ...before!, felt }))} />}
            <WrittenAnswer text={text} saved={saved} onChange={setText} onSave={() => void saveText()} />
          </>
        )}
      </article>

      <div className="sticky bottom-[calc(68px+env(safe-area-inset-bottom))] z-10 -mx-1 flex flex-wrap justify-center gap-2 bg-main/95 px-1 py-3 backdrop-blur-sm md:bottom-0">
        {asking ? (
          <Button ref={mainButton} variant="outline" size="lg" onClick={startWithoutRecording}>
            Go on without recording
          </Button>
        ) : step.kind === 'prepare' || step.kind === 'ready' ? (
          <>
            <Button ref={mainButton} variant="primary" size="lg" icon={microphone === 'on' && <Mic size={17} strokeWidth={1.8} />} onClick={() => void start()}>
              {microphone === 'on' ? 'Record' : 'Start'} take {takes.length + 1}
            </Button>
            {finishButton}
          </>
        ) : speaking ? (
          <Button ref={mainButton} variant="primary" size="lg" className="min-w-40" icon={<Square size={14} fill="currentColor" />} onClick={() => void stop()}>
            Stop
          </Button>
        ) : step.kind === 'compare' ? (
          <>
            <Button
              ref={mainButton}
              variant="primary"
              size="lg"
              onClick={() => {
                stopSpeaking()
                dispatch({ type: 'next' })
              }}
            >
              Hide it and go on
            </Button>
            {finishButton}
          </>
        ) : (
          <>
            <Button ref={mainButton} variant="primary" size="lg" onClick={() => void leave(onLeave)}>
              Another question
            </Button>
            <Button variant="outline" size="lg" onClick={() => void leave(onAgain)}>
              Same question again
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

/** What to do now, and one line of help. */
function stepText({ step, takes, times }: SpeakRound, { asking, thought, microphone }: { asking: boolean; thought: boolean; microphone: Microphone }): { title: string; hint?: string } {
  if (asking) return { title: 'Allow the microphone', hint: 'Your browser is asking. Recordings never leave this device.' }
  switch (step.kind) {
    case 'prepare':
      return thought ? { title: 'Start when you are ready', hint: 'There is no hurry.' } : { title: 'Think about your answer', hint: 'Single words are enough. You can start early.' }
    case 'ready': {
      if (step.again === 'hidden') return { title: 'Take stopped', hint: 'You left the page, so this take starts again.' }
      if (step.again === 'short') return { title: 'That was very short', hint: 'Start this take again when you are ready.' }
      const shorter = takes.length > 0 && times[takes.length] < times[takes.length - 1]
      return { title: 'Say the same answer again', hint: shorter ? 'A little less time now. Mistakes are fine.' : 'Take your time. Mistakes are fine.' }
    }
    case 'speaking':
      if (microphone === 'refused') return { title: 'Speak now', hint: 'No microphone, so nothing is recorded. The timer still runs.' }
      return microphone === 'on' ? { title: 'Speak now', hint: 'Recording. Pauses are fine.' } : { title: 'Speak now', hint: 'Pauses are fine.' }
    case 'compare':
      return { title: 'Compare', hint: 'What could you say next time?' }
    case 'end':
      return { title: 'Well done', hint: takes.length === 1 ? 'You said your answer once.' : `You said your answer ${takes.length === 2 ? 'twice' : 'three times'}.` }
  }
}

function Words({ question }: { question: QuestionWithAnswer }) {
  const learning = useLearningText()
  const words = speakWords(question)
  if (!words.length) return null
  return (
    <ul aria-label="Useful words" className="flex flex-wrap justify-center gap-1.5">
      {words.map((word) => (
        <li key={word} {...learning} className="rounded-full border border-sage-border bg-sage px-3 py-1 text-body text-sage-ink">
          {word}
        </li>
      ))}
    </ul>
  )
}

function ModelAnswer({ text, own }: { text: string; own: boolean }) {
  const learning = useLearningText()
  return (
    <div className="flex flex-col gap-1 rounded-section bg-field px-4 py-4 text-center">
      <span className="text-small text-muted">{own ? 'Your answer' : 'Suggested answer'}</span>
      <Spoken text={text} label="Play the answer">
        <p {...learning} className="text-[17px] leading-normal font-medium">
          {text}
        </p>
      </Spoken>
    </div>
  )
}

const FELT: { value: Felt; label: string }[] = [
  { value: 'more', label: 'More' },
  { value: 'same', label: 'The same' },
  { value: 'less', label: 'Less' },
]

function FeltChoice({ take, onChoose }: { take: number; onChoose: (felt: Felt) => void }) {
  const [felt, setFelt] = useState<Felt>()
  return (
    <Choice label={`In take ${take} I said`}>
      {FELT.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={felt === value}
          onClick={() => {
            setFelt(value)
            onChoose(value)
          }}
          className={clsx(
            'h-10 rounded-row border px-4 text-body transition-colors',
            felt === value ? 'border-accent bg-accent-soft font-medium text-accent-ink' : 'border-line-strong text-ink-2 hover:bg-field',
          )}
        >
          {label}
        </button>
      ))}
    </Choice>
  )
}

function Choice({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col items-center gap-2">
      <span aria-hidden className="text-small font-medium text-ink-2">
        {label}
      </span>
      <div className="flex gap-2">{children}</div>
    </div>
  )
}

function WrittenAnswer({ text, saved, onChange, onSave }: { text: string; saved: boolean; onChange: (text: string) => void; onSave: () => void }) {
  const learning = useLearningText()
  const field = useRef<HTMLTextAreaElement>(null)
  if (saved) {
    return (
      <p {...learning} className="border-t border-line pt-4 text-center text-body">
        {text}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-4">
      <Field label="Write your answer (optional)" htmlFor="speak-text">
        <Textarea id="speak-text" ref={field} rows={2} value={text} onChange={(e) => onChange(e.target.value)} spellCheck={false} autoComplete="off" {...learning} />
      </Field>
      <LetterButtons
        onLetter={(letter) => {
          onChange(text + letter)
          field.current?.focus()
        }}
      />
      {text.trim() && (
        <Button variant="soft" className="h-10 self-center" onClick={onSave}>
          Save answer
        </Button>
      )}
    </div>
  )
}
