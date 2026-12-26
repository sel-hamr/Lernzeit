import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import clsx from 'clsx'
import { ArrowRight, Check, Flame, RotateCcw, Volume2, X } from 'lucide-react'
import { checkDrill, requeue } from '@lernzeit/core/drills'
import {
  buildGenderRound,
  genderScore,
  nextRule,
  type Article,
  type GenderAnswer,
  type GenderNoun,
  type GenderRule,
  type RuleNouns,
} from '@lernzeit/core/genderRules'
import type { DrillStat } from '@lernzeit/core/types'
import { cardText } from '@lernzeit/core/wordCards'
import { CardImage } from '@/components/CardImage'
import { Meaning } from '@/components/Meaning'
import { Button } from '@/components/ui/Button'
import { EmptyState, Kbd, ProgressBar } from '@/components/ui/primitives'
import { useAutoSay, useSay } from '@/components/useSay'
import { saveDrillAnswer } from '@/data/drills'
import { useLanguage, useLearningText, useSettings } from '@/data/hooks'
import { stopSpeaking } from '@/data/voice'
import { isTypingTarget } from '@/lib/browser'
import { ArticleButtons, MarkedNoun, RuleName } from './GenderMarks'

const GERMAN: Article[] = ['der', 'die', 'das']
const FRENCH: Article[] = ['le', 'la']

/** Right answers in a row before the round says so. */
const STREAK_SHOWN = 3
const EXIT = '/genders'

export interface GenderRoundProps {
  nouns: GenderNoun[]
  rules: RuleNouns[]
  stats: Map<string, DrillStat>
  /** The rule it practises; none in a mixed round. */
  rule?: GenderRule
  onAgain: () => void
  onPractise: (rule: GenderRule) => void
}

/** A round: pick the article of one noun at a time and see at once what its ending says. A missed noun comes back. */
export function GenderRound({ nouns, rules, stats, rule, onAgain, onPractise }: GenderRoundProps) {
  const { code } = useLanguage()
  const learning = useLearningText()
  const navigate = useNavigate()
  const settings = useSettings()
  const say = useSay()
  const autoSay = useAutoSay()
  const [items, setItems] = useState(() => buildGenderRound(nouns, stats, rule))
  const [index, setIndex] = useState(0)
  const [given, setGiven] = useState<Article | null>(null)
  const [answers, setAnswers] = useState<GenderAnswer[]>([])
  const [streak, setStreak] = useState(0)
  const [bestStreak, setBestStreak] = useState(0)
  const questionRef = useRef<HTMLHeadingElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)

  // A card deleted during the round is passed over.
  const cardIds = useMemo(() => new Set(nouns.map((n) => n.card.id)), [nouns])
  let at = index
  while (at < items.length && !cardIds.has(items[at].noun.card.id)) at++
  const item = items[at]
  const noun = item?.noun
  const articles = code === 'fr' ? FRENCH : GERMAN

  const total = new Set(items.map((i) => i.noun.card.id)).size
  const left = new Set(items.slice(given ? at + 1 : at).map((i) => i.noun.card.id)).size
  const done = total - left

  useEffect(() => stopSpeaking, [])

  // The keyboard and a screen reader follow: to the noun, then to Next, which reads out what the ending says.
  useEffect(() => {
    ;(given ? nextRef.current : questionRef.current)?.focus({ preventScroll: true })
  }, [given, at])

  const answer = useCallback(
    (article: Article) => {
      if (!item || given) return
      const { question } = item.noun
      const choice = question.choices?.find((c) => c.startsWith(`${article} `)) ?? article
      const { correct } = checkDrill(question, choice, code)
      setGiven(article)
      setStreak(correct ? streak + 1 : 0)
      if (correct) setBestStreak(Math.max(bestStreak, streak + 1))
      else setItems((list) => requeue(list, at))
      if (item.attempt === 0) setAnswers((list) => [...list, { noun: item.noun, isNew: item.isNew, correct }])
      void saveDrillAnswer(item.noun.card.id, 'gender', correct)
      if (settings.autoPlayAudio) autoSay(cardText(item.noun.card, code))
    },
    [item, given, at, code, streak, bestStreak, settings.autoPlayAudio, autoSay],
  )

  const next = useCallback(() => {
    setIndex(at + 1)
    setGiven(null)
    stopSpeaking()
  }, [at])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || isTypingTarget(e.target) || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        void navigate(EXIT)
        return
      }
      const picked = articles[Number(e.key) - 1]
      if (noun && !given && picked) {
        e.preventDefault()
        answer(picked)
      } else if (e.key === 'Enter' && !(e.target as HTMLElement).closest('button, a') && (given || !noun)) {
        e.preventDefault()
        if (given) next()
        else onAgain()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [articles, noun, given, answer, next, navigate, onAgain])

  const correct = given === noun?.article

  return (
    <div className="mx-auto flex w-full max-w-140 flex-col gap-4">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <Link to={EXIT} className="flex min-h-10 items-center gap-1.5 justify-self-start pr-3 text-small text-muted hover:text-ink">
          <X size={16} strokeWidth={1.8} aria-hidden /> End
        </Link>
        <h1 className="text-small font-medium">{rule ? <RuleName rule={rule} /> : 'Mixed round'}</h1>
        {total > 0 && (
          <span className="justify-self-end text-small text-muted tabular-nums">
            {done} / {total}
          </span>
        )}
      </div>
      <ProgressBar value={total ? done / total : 0} color="sage" label="Round progress" />

      {!total ? (
        <EmptyState title="No nouns for this round">These nouns are no longer in your cards.</EmptyState>
      ) : !noun ? (
        <Finished answers={answers} bestStreak={bestStreak} rule={rule} next={nextRule(rules, answers, stats)} headingRef={questionRef} onAgain={onAgain} onPractise={onPractise} />
      ) : (
        <>
          <article key={at} className="flex animate-flip-in flex-col items-center gap-3 rounded-flash border border-line bg-main p-3 pb-5 text-center shadow-panel sm:p-4 sm:pb-6">
            <CardImage imageId={noun.card.imageId} emoji={noun.card.emoji} label={noun.word} seed={noun.card.id} alt="" className="h-28 w-full sm:h-44" />
            <h2 ref={questionRef} tabIndex={-1} className="max-w-full text-[28px] leading-tight font-semibold tracking-[-0.01em] break-words outline-none sm:text-[34px]">
              {given ? (
                <MarkedNoun noun={noun} />
              ) : (
                <span {...learning}>
                  <span aria-hidden className="text-muted">
                    ___{' '}
                  </span>
                  {noun.word}
                </span>
              )}
            </h2>
            <p className="text-body text-muted">
              <Meaning text={noun.card.english} />
            </p>
            {/* The same height before and after, so nothing jumps. */}
            <div className="flex min-h-20 w-full flex-col items-center justify-center gap-2.5">
              {given ? <Feedback noun={noun} given={given} correct={correct} streak={streak} /> : <p className="text-small text-muted">{articles.join(', ').replace(/, ([^,]*)$/, ' or $1')}?</p>}
            </div>
          </article>

          <div className="sticky bottom-[calc(68px+env(safe-area-inset-bottom))] z-10 -mx-1 bg-main/95 px-1 pt-2 pb-1 backdrop-blur-sm md:bottom-4">
            {given ? (
              <div className="flex gap-2">
                <Button aria-label="Play the noun" title="Play the noun" iconOnly className="size-16!" onClick={() => say(cardText(noun.card, code))}>
                  <Volume2 size={20} strokeWidth={1.8} />
                </Button>
                <Button ref={nextRef} variant="primary" size="lg" aria-describedby="gender-feedback" className="h-16! flex-1" onClick={next}>
                  {at + 1 < items.length ? 'Next' : 'Finish'}
                  <ArrowRight size={16} strokeWidth={1.8} aria-hidden />
                </Button>
              </div>
            ) : (
              <ArticleButtons articles={articles} onPick={answer} />
            )}
            <div aria-hidden className="hidden justify-center gap-1.5 pt-2.5 text-chip text-muted sm:flex">
              {given ? (
                <>
                  <Kbd>Enter</Kbd> next · <Kbd>Esc</Kbd> end
                </>
              ) : (
                <>
                  <Kbd>1</Kbd>–<Kbd>{String(articles.length)}</Kbd> choose · <Kbd>Esc</Kbd> end
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

/** Whether it was right, and what the ending says about it. */
function Feedback({ noun, given, correct, streak }: { noun: GenderNoun; given: Article; correct: boolean; streak: number }) {
  const learning = useLearningText()
  const { rule, exception } = noun
  return (
    <div id="gender-feedback" className="flex animate-fade-in flex-col items-center gap-2.5">
      <span className="flex flex-wrap items-center justify-center gap-1.5">
        <span className={clsx('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-chip font-medium', correct ? 'bg-sage text-sage-ink' : 'bg-red-soft text-red-ink')}>
          {correct ? <Check size={13} strokeWidth={2.4} aria-hidden /> : <X size={13} strokeWidth={2.4} aria-hidden />}
          <span>{correct ? 'Right' : <>Not <span {...learning}>{given}</span></>}</span>
        </span>
        {streak >= STREAK_SHOWN && (
          <span className="inline-flex items-center gap-1 rounded-full bg-(--t-sand-soft) px-3 py-1 text-chip font-medium text-(--t-sand-ink) tabular-nums">
            <Flame size={13} strokeWidth={2} aria-hidden /> {streak} in a row
          </span>
        )}
      </span>
      <p className="text-body text-pretty text-ink-2">
        {!rule ? (
          <>
            No rule here. Learn it as <MarkedNoun noun={noun} className="font-medium text-ink" />.
          </>
        ) : exception ? (
          <>
            Exception: <RuleName rule={rule} /> {rule.strength === 'strong' ? 'almost always' : 'usually'}, but not here.
          </>
        ) : (
          <>
            <RuleName rule={rule} /> {rule.strength === 'strong' ? 'almost always' : 'usually'}
          </>
        )}
      </p>
    </div>
  )
}

function Finished({
  answers,
  bestStreak,
  rule,
  next,
  headingRef,
  onAgain,
  onPractise,
}: {
  answers: GenderAnswer[]
  bestStreak: number
  rule?: GenderRule
  next?: GenderRule
  headingRef: React.RefObject<HTMLHeadingElement | null>
  onAgain: () => void
  onPractise: (rule: GenderRule) => void
}) {
  const { right, total, newRight, newTotal } = genderScore(answers)
  const missed = answers.filter((a) => !a.correct)
  return (
    <div className="flex animate-rise flex-col items-center gap-5 rounded-flash border border-line bg-main px-5 py-8 text-center">
      <div className="flex flex-col gap-1">
        <p className="text-[44px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
          {right}
          <span className="text-muted"> / {total}</span>
        </p>
        <h2 ref={headingRef} tabIndex={-1} className="pt-1 text-section font-semibold outline-none">
          {missed.length ? 'right the first time' : 'All right the first time'}
        </h2>
        <p className="text-small text-muted tabular-nums">
          {[newTotal > 0 && `New nouns with a rule: ${newRight} of ${newTotal}`, bestStreak >= STREAK_SHOWN && `Best run: ${bestStreak}`].filter(Boolean).join(' · ')}
        </p>
      </div>

      {missed.length > 0 && (
        <ul aria-label="Missed nouns" className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-body font-medium">
          {missed.map(({ noun }) => (
            <li key={noun.card.id}>
              <MarkedNoun noun={noun} />
            </li>
          ))}
        </ul>
      )}

      <div className="flex w-full max-w-90 flex-col gap-2">
        <Button variant="primary" size="lg" className="h-12!" icon={<RotateCcw size={16} strokeWidth={1.8} aria-hidden />} onClick={onAgain}>
          Go again
        </Button>
        {next && next !== rule && (
          <Button size="lg" className="h-12!" onClick={() => onPractise(next)}>
            Practise next: <RuleName rule={next} />
          </Button>
        )}
        {next && next === rule && (
          <p className="pt-1 text-small text-muted">
            Practise next: <RuleName rule={next} /> once more
          </p>
        )}
      </div>
    </div>
  )
}
