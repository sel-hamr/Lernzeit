import { useCallback, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Play, Shapes } from 'lucide-react'
import { GENDER_ROUND_SIZE, genderNouns, isKnown, MIN_RULE_NOUNS, practisableRules, type GenderRule, type RuleNouns } from '@lernzeit/core/genderRules'
import { count } from '@lernzeit/core/text'
import type { DrillStat } from '@lernzeit/core/types'
import { KeepLanguage } from '@/app/learningLanguage'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { LANGUAGE_ID, LanguageLink } from '@/components/LanguagePicker'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { EmptyState, PageHeader, ProgressBar, Section } from '@/components/ui/primitives'
import { useCards, useDrillStats, useLanguage, useLearningText, useSettings } from '@/data/hooks'
import { useActiveStudyTime, useStudyTopicId, type ActiveRun } from '@/data/studyTime'
import { recordGrammarTime } from '@/data/timer'
import { RuleName } from './GenderMarks'
import { GenderRound } from './GenderRound'

/** The round is in the address (?round=ung), so Back leaves it for the list. */
const ROUND = 'round'
const MIXED = 'mixed'

/** The rules your nouns follow, and rounds on one of them or on all. */
export default function GendersPage() {
  const [params] = useSearchParams()
  const { code } = useLanguage()
  // A round stays in the language it began in, whatever another device switches to.
  return params.get(ROUND) ? (
    <KeepLanguage key="round">
      <Genders />
    </KeepLanguage>
  ) : (
    <Genders key={code} />
  )
}

function Genders() {
  const { code } = useLanguage()
  const cards = useCards()
  const stats = useDrillStats()
  const [params, setParams] = useSearchParams()
  const [played, setPlayed] = useState(0)
  const nouns = useMemo(() => cards && genderNouns(cards, code), [cards, code])
  const rules = useMemo(() => practisableRules(nouns ?? []), [nouns])
  const byCard = useMemo(() => stats && new Map(stats.filter((s) => s.drill === 'gender').map((s) => [s.cardId, s])), [stats])

  const round = params.get(ROUND)
  const rule = rules.find((r) => r.rule.ending === round)?.rule
  const playing = !!round && rules.length > 0

  const settings = useSettings()
  const topicId = useStudyTopicId()
  const saveTime = useCallback((run: ActiveRun) => recordGrammarTime({ ...run, title: 'Genders' }), [])
  useActiveStudyTime({ kind: 'grammar', id: 'genders', topicId, enabled: settings.countGrammarTime && playing, save: saveTime })

  const start = (name: string) => {
    setPlayed((n) => n + 1)
    setParams({ [ROUND]: name }, { replace: !!round })
    window.scrollTo(0, 0)
  }
  const again = () => {
    setPlayed((n) => n + 1)
    window.scrollTo(0, 0)
  }

  if (code === 'en') return <EnglishHasNone />
  if (!nouns || !byCard) return <div className="h-60" aria-busy="true" />
  if (playing) return <GenderRound key={`${round}:${played}`} nouns={nouns} rules={rules} stats={byCard} rule={rule} onAgain={again} onPractise={(r) => start(r.ending)} />

  return (
    <>
      <PageHeader title="Genders" subtitle={<LanguageLink />} />
      {rules.length ? <RuleList rules={rules} stats={byCard} nounCount={nouns.length} onStart={(r) => start(r?.ending ?? MIXED)} /> : <NoNouns />}
    </>
  )
}

function RuleList({ rules, stats, nounCount, onStart }: { rules: RuleNouns[]; stats: Map<string, DrillStat>; nounCount: number; onStart: (rule?: GenderRule) => void }) {
  return (
    <>
      <Section className="flex flex-wrap items-center justify-between gap-4 px-5 py-5">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-section font-semibold">The ending often gives the article away</h2>
          <p className="text-small text-pretty text-muted">
            {Math.min(GENDER_ROUND_SIZE, nounCount)} nouns from your cards, all rules mixed.
          </p>
        </div>
        <Button variant="primary" size="lg" className="max-sm:w-full" icon={<Play size={15} strokeWidth={1.8} aria-hidden />} onClick={() => onStart()}>
          Start mixed round
        </Button>
      </Section>

      <section className="flex flex-col gap-2.5" aria-labelledby="one-rule">
        <h2 id="one-rule" className="px-1 text-small font-medium text-muted">
          Or practise one rule
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rules.map((group) => (
            <RuleTile key={group.rule.ending} group={group} stats={stats} onStart={() => onStart(group.rule)} />
          ))}
        </ul>
      </section>
    </>
  )
}

function RuleTile({ group: { rule, follow, exceptions }, stats, onStart }: { group: RuleNouns; stats: Map<string, DrillStat>; onStart: () => void }) {
  const learning = useLearningText()
  const all = [...follow, ...exceptions]
  const known = all.filter((n) => isKnown(stats.get(n.card.id))).length
  return (
    <li>
      <button type="button" onClick={onStart} className="flex size-full flex-col gap-2.5 rounded-section border border-line bg-main px-4 py-3.5 text-left transition-colors hover:border-line-strong hover:bg-soft">
        <span className="flex w-full items-baseline justify-between gap-3">
          <RuleName rule={rule} className="text-[18px]" />
          <span className="text-small text-muted">{rule.strength === 'strong' ? 'almost always' : 'usually'}</span>
        </span>
        <span {...learning} className="w-full truncate text-body text-ink-2">
          {follow.slice(0, MIN_RULE_NOUNS).map((n) => n.word).join(', ')}
        </span>
        <span className="mt-auto flex w-full flex-col gap-1.5">
          <ProgressBar value={known / all.length} color="sage" label={`-${rule.ending} known`} />
          <span className="flex flex-wrap justify-between gap-x-3 text-small text-muted tabular-nums">
            <span>
              {count(follow.length, 'noun')}
              {exceptions.length > 0 && ` · ${count(exceptions.length, 'exception')}`}
            </span>
            <span>{known} known</span>
          </span>
        </span>
      </button>
    </li>
  )
}

function EnglishHasNone() {
  return (
    <>
      <PageHeader title="Genders" subtitle={<LanguageLink />} />
      <Section>
        <EmptyState
          icon={<Shapes size={20} strokeWidth={1.6} />}
          title="English nouns have no gender"
          action={
            <Link to={`/settings#${LANGUAGE_ID}`} className={buttonClass({ variant: 'primary', size: 'lg' })}>
              Change language
            </Link>
          }
        >
          This page is for German and French.
        </EmptyState>
      </Section>
    </>
  )
}

function NoNouns() {
  const canEdit = useCanEditLibrary()
  return (
    <Section>
      <EmptyState
        icon={<Shapes size={20} strokeWidth={1.6} />}
        title={canEdit ? 'Add nouns with their article' : 'No nouns to practise yet'}
        action={
          canEdit && (
            <Link to="/flashcards" className={buttonClass({ variant: 'primary', size: 'lg' })}>
              Open Flashcards
            </Link>
          )
        }
      >
        {canEdit ? `A rule shows up here once ${MIN_RULE_NOUNS} of your nouns follow it.` : 'Rules show up here once an Admin adds more nouns.'}
      </EmptyState>
    </Section>
  )
}
