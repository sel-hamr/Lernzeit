import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { ArrowRight, Check, Volume2, X } from 'lucide-react'
import { Meaning } from '@/components/Meaning'
import { Button } from '@/components/ui/Button'
import { Kbd, Section } from '@/components/ui/primitives'
import { useCards, useLanguage, useLearningText, useSettings } from '@/data/hooks'
import { saveLocalResult } from '@/data/localProgress'
import { useActiveStudyTime, useStudyTopicId, type ActiveRun } from '@/data/studyTime'
import { recordGrammarTime } from '@/data/timer'
import { speak, stopSpeaking, voiceOptions } from '@/data/voice'
import { addSoundAnswer, buildSoundRound, nextVoice, type PairWord, type SoundContrast, type SoundPair, type SoundResult, type SoundTrial } from '@lernzeit/core/soundPairs'
import { cardTitle } from '@lernzeit/core/wordCards'
import { NoVoice } from './SoundsPage'
import { useSoundVoices } from './useSoundVoices'

/** How long a pick without feedback stays lit before the next word plays. */
const PICKED_MS = 500

const saveTime = (run: ActiveRun) => recordGrammarTime({ ...run, title: 'Sounds' })

interface RoundProps {
  contrast: SoundContrast
  onExit: () => void
  onAgain: () => void
}

/** What was picked: a word, or "These sound the same to me", which counts for nothing. */
type Pick = 0 | 1 | 'same'

interface Answered {
  trial: SoundTrial
  pick: Pick
}

/** One round of a contrast, once the User's cards are here to choose the first pairs. */
export function SoundRound(props: RoundProps) {
  const cards = useCards()
  const { code } = useLanguage()
  if (!cards) return <div className="h-60" aria-busy="true" />
  return <Trials {...props} known={() => new Set(cards.map((card) => cardTitle(card, code).word))} />
}

function Trials({ contrast, onExit, onAgain, known }: RoundProps & { known: () => Set<string> }) {
  const settings = useSettings()
  const learning = useLearningText()
  const { voices, loading, needInternet } = useSoundVoices(contrast.language)
  const [trials] = useState(() => buildSoundRound(contrast, known()))
  const [index, setIndex] = useState(0)
  const [pick, setPick] = useState<Pick>()
  const [answers, setAnswers] = useState<Answered[]>([])
  // Voices in which the User heard a pair as the same: the round goes on without them.
  const merged = useRef(new Set<string>())
  const voiceId = useRef<string>(undefined)
  const replayRef = useRef<HTMLButtonElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const trial = trials.at(index)
  const hasVoice = voices.length > 0

  const topicId = useStudyTopicId()
  useActiveStudyTime({ kind: 'sounds', id: contrast.id, topicId, enabled: settings.countGrammarTime, save: saveTime })

  const say = useCallback((text: string) => speak(text, { ...voiceOptions(settings, contrast.language), voiceURI: voiceId.current }), [settings, contrast.language])
  const goOn = useCallback(() => {
    setPick(undefined)
    setIndex((i) => i + 1)
  }, [])

  // Settings and voices may change during a question; only a new question plays its word.
  const latest = useRef({ voices, say })
  useEffect(() => {
    latest.current = { voices, say }
  }, [voices, say])

  useEffect(() => {
    if (!trial || !hasVoice) return
    let current = true
    voiceId.current = nextVoice(latest.current.voices, voiceId.current, merged.current)?.id
    replayRef.current?.focus()
    void latest.current.say(trial.pair[trial.answer].text).then((spoken) => {
      // Nothing was said, so there is nothing to answer: the question is left out and not counted.
      if (!spoken && current) goOn()
    })
    return () => {
      current = false
      stopSpeaking()
    }
  }, [trial, hasVoice, goOn])

  const choose = useCallback(
    (picked: Pick) => {
      if (!trial || pick !== undefined) return
      setPick(picked)
      setAnswers((list) => [...list, { trial, pick: picked }])
      if (picked === 'same') {
        if (voiceId.current) merged.current.add(voiceId.current)
      } else {
        const answer = { heldOut: trial.heldOut, correct: picked === trial.answer }
        void saveLocalResult<SoundResult>('sounds', contrast.language, contrast.id, (before) => addSoundAnswer(before, answer, Date.now()))
      }
      if (!trial.heldOut) void say(both(trial.pair))
    },
    [trial, pick, contrast, say],
  )

  // New words get no feedback: the next one plays by itself.
  useEffect(() => {
    if (pick === undefined || !trial) return
    if (!trial.heldOut) {
      nextRef.current?.focus()
      return
    }
    const id = setTimeout(goOn, PICKED_MS)
    return () => clearTimeout(id)
  }, [pick, trial, goOn])

  const replay = useCallback(() => {
    if (!trial) return
    void say(pick === undefined || trial.heldOut ? trial.pair[trial.answer].text : both(trial.pair))
  }, [trial, pick, say])

  // 1 and 2 pick a word, 3 says they sound the same, R plays again, Enter goes on, Escape ends.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      const key = e.key.toLowerCase()
      if (key === 'escape') onExit()
      else if (!trial || !hasVoice) return
      else if (key === 'r') replay()
      else if (key === '1') choose(0)
      else if (key === '2') choose(1)
      else if (key === '3') choose('same')
      else if (key === 'enter' && pick !== undefined && !trial.heldOut && !(e.target as HTMLElement).closest('button, a')) goOn()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [trial, hasVoice, pick, choose, replay, goOn, onExit])

  if (!trial) {
    return (
      <Shell title={contrast.title} progress={1} onExit={onExit}>
        <Finished answers={answers} say={(text) => void say(text)} onExit={onExit} onAgain={onAgain} />
      </Shell>
    )
  }

  if (!hasVoice) {
    return (
      <Shell title={contrast.title} progress={index / trials.length} onExit={onExit}>
        <Section>{!loading && <NoVoice needInternet={needInternet} />}</Section>
      </Shell>
    )
  }

  const revealed = pick !== undefined && !trial.heldOut
  return (
    <Shell title={contrast.title} progress={index / trials.length} position={`${index + 1} / ${trials.length}`} onExit={onExit}>
      <article key={index} aria-label={`Question ${index + 1}`} className="flex animate-flip-in flex-col items-center gap-5 rounded-flash border border-line bg-main px-3 py-6 text-center shadow-panel sm:px-5">
        <p className="text-small text-muted">{trial.heldOut ? 'New words · answers at the end' : 'Which word do you hear?'}</p>
        <button
          ref={replayRef}
          type="button"
          onClick={replay}
          aria-label={revealed ? 'Play both again' : 'Play again'}
          title={revealed ? 'Play both again' : 'Play again'}
          className="flex size-20 items-center justify-center rounded-full bg-accent-soft text-accent-ink transition-[background-color,transform] hover:bg-field active:scale-95 motion-reduce:transition-none"
        >
          <Volume2 size={32} strokeWidth={1.6} />
        </button>
        <div role="status" className="flex min-h-7 items-center">
          {revealed && <Verdict trial={trial} pick={pick} />}
        </div>
        <div role="group" aria-label={revealed ? 'Listen to each word' : 'Words'} className="grid w-full grid-cols-2 gap-2">
          {trial.pair.map((word, i) => (
            <button
              key={word.text}
              type="button"
              // A pick on a new word stays lit; its buttons do nothing more.
              aria-pressed={trial.heldOut ? pick === i : undefined}
              aria-label={revealed ? `Play ${word.text}` : undefined}
              onClick={() => (revealed ? void say(word.text) : choose(i as 0 | 1))}
              className={clsx(
                'flex min-h-20 min-w-0 flex-col items-center justify-center gap-1 rounded-row border px-2 py-3 transition-colors',
                revealed && i === trial.answer ? 'border-sage-border bg-sage text-sage-ink' : trial.heldOut && pick === i ? 'border-accent bg-accent-soft' : 'border-line-strong bg-main hover:bg-soft',
              )}
            >
              <span className="flex max-w-full items-center gap-2 text-[20px] leading-tight font-semibold">
                <span {...learning} dir="ltr" className="min-w-0 break-words">
                  {word.text}
                </span>
                {!revealed && <span aria-hidden className="hidden text-chip font-normal text-muted sm:inline">{i + 1}</span>}
              </span>
              {revealed && <WordDetails word={word} />}
            </button>
          ))}
        </div>
        {!revealed && (
          <Button variant="ghost" size="lg" disabled={pick !== undefined} onClick={() => choose('same')}>
            These sound the same to me
          </Button>
        )}
      </article>
      {revealed && (
        <Button ref={nextRef} variant="primary" size="lg" className="w-full" onClick={goOn}>
          Next
          <ArrowRight size={16} strokeWidth={1.8} />
        </Button>
      )}
      <p className="hidden justify-center gap-1.5 text-chip text-muted sm:flex">
        {!revealed && (
          <>
            <Kbd>1</Kbd> <Kbd>2</Kbd> choose · <Kbd>3</Kbd> the same ·{' '}
          </>
        )}
        <Kbd>R</Kbd> play again · {revealed && <><Kbd>Enter</Kbd> next · </>}
        <Kbd>Esc</Kbd> end
      </p>
    </Shell>
  )
}

/** Both words in one utterance, with a stop between them, so the second does not cut off the first. */
const both = ([a, b]: SoundPair) => `${a.text}. ${b.text}.`

function Verdict({ trial, pick }: { trial: SoundTrial; pick: Pick }) {
  const learning = useLearningText()
  const right = pick === trial.answer
  return (
    <span className={clsx('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-small font-medium', right ? 'bg-sage text-sage-ink' : pick === 'same' ? 'bg-neutral-chip text-neutral-ink' : 'bg-red-soft text-red-ink')}>
      {right && <Check size={13} strokeWidth={2.4} aria-hidden />}
      {right ? 'Right' : <span>It was <span {...learning}>{trial.pair[trial.answer].text}</span></span>}
      {pick === 'same' && ' · not counted'}
    </span>
  )
}

/** A word's sound and meaning, shown once it was answered. */
function WordDetails({ word }: { word: PairWord }) {
  return (
    <>
      <span aria-hidden className="text-small text-muted">/{word.ipa}/</span>
      <span className="max-w-full text-small text-pretty text-ink-2">
        <Meaning text={word.meaning} />
      </span>
    </>
  )
}

function Shell({ title, progress, position, onExit, children }: { title: string; progress: number; position?: string; onExit: () => void; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-140 flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="lg" icon={<X size={16} strokeWidth={1.8} />} onClick={onExit} className="-ml-3">
          End
        </Button>
        <h1 className="min-w-0 truncate text-small font-medium">{title}</h1>
        <span className="min-w-14 text-right text-small text-muted tabular-nums">{position}</span>
      </div>
      <div role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Round progress" className="h-1 overflow-hidden rounded-full bg-track">
        <div className="h-full rounded-full bg-sage-bar transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${progress * 100}%` }} />
      </div>
      {children}
    </div>
  )
}

const score = (answers: Answered[]) => {
  const counted = answers.filter((a) => a.pick !== 'same')
  return `${counted.filter((a) => a.pick === a.trial.answer).length} of ${counted.length}`
}

function Finished({ answers, say, onExit, onAgain }: { answers: Answered[]; say: (text: string) => void; onExit: () => void; onAgain: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => headingRef.current?.focus(), [])
  const trained = answers.filter((a) => !a.trial.heldOut)
  const fresh = answers.filter((a) => a.trial.heldOut)
  const same = answers.filter((a) => a.pick === 'same').length
  const missed = [...new Set(trained.filter((a) => a.pick !== a.trial.answer).map((a) => a.trial.pair))]
  return (
    <div className="flex animate-rise flex-col gap-5 rounded-flash border border-line bg-main px-4 py-7 sm:px-6">
      <h2 ref={headingRef} tabIndex={-1} className="text-center text-title font-semibold outline-none">
        Round done
      </h2>
      <dl className="grid grid-cols-2 divide-x divide-line rounded-row border border-line text-center">
        {[{ label: 'Practice words', of: trained }, { label: 'New words', of: fresh }].map(({ label, of }) => (
          <div key={label} className="flex flex-col-reverse gap-0.5 px-2 py-3">
            <dt className="text-small text-muted">{label}</dt>
            <dd className="text-stat font-medium tabular-nums">{score(of)}</dd>
          </div>
        ))}
      </dl>
      {same > 0 && <p className="text-center text-small text-muted">{same === 1 ? '1 answer' : `${same} answers`} “the same” · not counted</p>}
      {fresh.length > 0 && (
        <WordList title="New words">
          {fresh.map(({ trial, pick }, i) => (
            <WordRow key={i} words={[trial.pair[trial.answer]]} say={say} mark={pick === 'same' ? 'Not counted' : pick === trial.answer ? 'Right' : `You picked ${trial.pair[pick].text}`} />
          ))}
        </WordList>
      )}
      {missed.length > 0 && (
        <WordList title="Listen again">
          {missed.map((p) => (
            <WordRow key={p[0].text} words={p} say={say} />
          ))}
        </WordList>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="lg" onClick={onExit}>
          All sounds
        </Button>
        <Button variant="primary" size="lg" onClick={onAgain}>
          Practise again
        </Button>
      </div>
    </div>
  )
}

function WordList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-small text-muted">{title}</h3>
      <ul className="divide-y divide-line">{children}</ul>
    </section>
  )
}

/** A word, or a pair, with a button that says it. */
function WordRow({ words, say, mark }: { words: readonly PairWord[]; say: (text: string) => void; mark?: string }) {
  const learning = useLearningText()
  return (
    <li className="flex items-center gap-2 py-1.5">
      <button
        type="button"
        onClick={() => say(words.map((w) => `${w.text}.`).join(' '))}
        aria-label={`Play ${words.map((w) => w.text).join(' and ')}`}
        className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-field hover:text-ink"
      >
        <Volume2 size={16} strokeWidth={1.8} />
      </button>
      <span className="flex min-w-0 flex-1 flex-col">
        {words.map((w) => (
          <span key={w.text} className="text-body">
            <span {...learning} className="font-medium">
              {w.text}
            </span>{' '}
            <span className="text-small text-muted">
              <Meaning text={w.meaning} />
            </span>
          </span>
        ))}
      </span>
      {mark && <span className={clsx('shrink-0 text-small', mark === 'Right' ? 'text-sage-ink' : 'text-muted')}>{mark}</span>}
    </li>
  )
}
