/*
 * Speak: one Question answered out loud three times, each take shorter than the one before. This is
 * the order of its steps and their times. The page only shows the step and tells what happened.
 */
import { hintWords, lastAnswered, practiceOrder } from './questions'
import type { Question, QuestionResponse, QuestionWithAnswer, StoryLevel } from './types'

/** Time to think before the first take. */
export const PREPARE_SECONDS = 60

/** A shorter take was a slip of the finger: it does not count, and the same take is offered again. */
export const MIN_TAKE_SECONDS = 1

/** How many useful words fit in view. */
const WORDS_SHOWN = 12

/** The seconds of each take. `sameTime` gives every take the first one's time, to work on mistakes instead of speed. */
export function takeSeconds(level: StoryLevel | undefined, sameTime = false): number[] {
  const times = !level || level === 'A1' ? [60, 45, 30] : level === 'A2' ? [90, 60, 45] : [120, 90, 60]
  return sameTime ? times.map(() => times[0]) : times
}

/** How much the last take said, next to the first. */
export type Felt = 'more' | 'same' | 'less'

/** What is kept of a Question's last round, on this device only. */
export interface SpeakResult {
  at: number
  /** How long each take was. */
  seconds: number[]
  felt?: Felt
}

/** The Questions to speak about: never answered first, then the ones answered longest ago, typed or spoken. */
export function speakOrder<Q extends Pick<Question, 'id' | 'set' | 'createdAt'>>(
  questions: Q[],
  responses: Pick<QuestionResponse, 'questionId' | 'at'>[],
  results: Record<string, Pick<SpeakResult, 'at'>>,
): Q[] {
  const spoken = Object.entries(results).map(([questionId, { at }]) => ({ questionId, at }))
  return practiceOrder(questions, lastAnswered([...responses, ...spoken]))
}

/** The words to keep in view while speaking. A word that a useful phrase already shows ("live" in "I live in") is left out. */
export function speakWords(question: Parameters<typeof hintWords>[0]): string[] {
  const inPhrases = new Set((question.words ?? []).filter((w) => /\s/.test(w)).flatMap((w) => w.toLowerCase().split(/\s+/)))
  return hintWords(question)
    .filter((w) => !inPhrases.has(w.toLowerCase()))
    .slice(0, WORDS_SHOWN)
}

/** The answer to compare the first take with: the User's own, or else the suggested one. */
export function modelAnswer(question: Pick<QuestionWithAnswer, 'myAnswer' | 'suggested'>): string | undefined {
  return question.myAnswer?.trim() || question.suggested?.trim() || undefined
}

export type SpeakStep =
  | { kind: 'prepare' }
  /** Waits for the User to start a take. `again` says why the take they had begun is offered once more. */
  | { kind: 'ready'; again?: 'hidden' | 'short' }
  | { kind: 'speaking' }
  /** The model answer, shown once: after the first take. */
  | { kind: 'compare' }
  | { kind: 'end' }

export interface Take {
  seconds: number
  /** The recording's object URL. None without a microphone. */
  url?: string
}

export interface SpeakRound {
  step: SpeakStep
  /** The seconds of each take. */
  times: number[]
  /** The takes finished so far, so the next one is number `takes.length`. */
  takes: Take[]
  /** Whether there is an answer to compare the first take with. */
  hasModel: boolean
}

export type SpeakEvent =
  /** A take begins: from `prepare` or `ready`. */
  | { type: 'start' }
  /** The take ended, by the User or the clock. */
  | { type: 'stop'; take: Take }
  /** The page went out of sight. */
  | { type: 'hide' }
  /** Leaves the model answer. */
  | { type: 'next' }
  /** The User has had enough: on to the end, with the takes there are. */
  | { type: 'finish' }

export function startSpeakRound(times: number[], hasModel: boolean): SpeakRound {
  return { step: { kind: 'prepare' }, times, takes: [], hasModel }
}

/** The round after `event`. An event that does not fit the step changes nothing. */
export function speakRound(round: SpeakRound, event: SpeakEvent): SpeakRound {
  const { kind } = round.step
  const to = (step: SpeakStep, takes = round.takes): SpeakRound => ({ ...round, step, takes })
  switch (event.type) {
    case 'start':
      return kind === 'prepare' || kind === 'ready' ? to({ kind: 'speaking' }) : round
    case 'stop': {
      if (kind !== 'speaking') return round
      if (event.take.seconds < MIN_TAKE_SECONDS) return to({ kind: 'ready', again: 'short' })
      const takes = [...round.takes, event.take]
      if (takes.length >= round.times.length) return to({ kind: 'end' }, takes)
      return to({ kind: takes.length === 1 && round.hasModel ? 'compare' : 'ready' }, takes)
    }
    case 'hide':
      return kind === 'speaking' ? to({ kind: 'ready', again: 'hidden' }) : round
    case 'next':
      return kind === 'compare' ? to({ kind: 'ready' }) : round
    case 'finish':
      return round.takes.length && kind !== 'speaking' ? to({ kind: 'end' }) : round
  }
}
