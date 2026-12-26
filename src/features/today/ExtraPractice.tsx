import { useDeferredValue, useMemo } from 'react'
import { Link } from 'react-router'
import { ChevronRight } from 'lucide-react'
import { useFeatures } from '@/app/plugins'
import { useCards, useDrillStats, useLanguage, useQuestions, useToday } from '@/data/hooks'
import { useLastTrained } from '@/data/streak'
import { useRecallStories } from '@/features/recall/useRecallStories'
import { useSoundVoices } from '@/features/sounds/useSoundVoices'
import { useVocabulary } from '@/features/stories/vocabulary'
import { extraPractice } from '@lernzeit/core/activity'
import { genderNouns, practisableRules } from '@lernzeit/core/genderRules'
import { parseDateKey } from '@lernzeit/core/time'

/** One more thing to train, for a User whose plan is done and who still has time. Nothing when there is none. */
export function ExtraPractice() {
  const { code } = useLanguage()
  const features = useFeatures()
  const dayStart = parseDateKey(useToday()).getTime()
  const cards = useCards()
  const drillStats = useDrillStats()
  const questions = useQuestions()
  const { voices, loading: voicesLoading } = useSoundVoices(code)
  // Looking for words to recall takes a moment, so the page paints first.
  const recall = useRecallStories(useDeferredValue(useVocabulary()))
  const lastTrained = useLastTrained()

  const nouns = useMemo(() => (cards ? genderNouns(cards, code) : []), [cards, code])
  const hasRules = useMemo(() => practisableRules(nouns).length > 0, [nouns])
  // One suggestion that stays, not one that changes while the rest loads.
  if (!cards || !drillStats || !questions || voicesLoading || !recall || !lastTrained) return null

  const isOn = (id: string) => features.some((f) => f.id === id)
  const nounIds = new Set(nouns.map((n) => n.card.id))
  const gendersAt = drillStats.reduce((last, s) => (s.drill === 'gender' && nounIds.has(s.cardId) ? Math.max(last, s.lastAt) : last), 0)
  const id = extraPractice(
    {
      genders: isOn('genders') && hasRules,
      // A story read today is better recalled tomorrow.
      recall: isOn('recall') && recall.offered.some((s) => !s.today),
      sounds: isOn('sounds') && voices.length > 0,
      speak: isOn('speak') && questions.length > 0,
    },
    { ...lastTrained, genders: gendersAt },
    dayStart,
  )
  const feature = features.find((f) => f.id === id)
  if (!feature) return null
  const { icon: Icon, label, description, path } = feature
  return (
    <Link to={path} className="group -mt-2 flex min-h-12 items-center gap-3 rounded-row px-5 py-2 text-small transition-colors hover:bg-soft">
      <Icon size={18} strokeWidth={1.7} aria-hidden className="shrink-0 text-muted" />
      <span className="min-w-0 flex-1 text-pretty text-muted">
        Still have time? <span className="font-medium text-ink group-hover:underline">{label}</span>
        {description && (
          <>
            <span aria-hidden className="max-sm:hidden"> · </span>
            <span className="max-sm:block">{description}</span>
          </>
        )}
      </span>
      <ChevronRight size={16} strokeWidth={1.8} aria-hidden className="shrink-0 text-muted" />
    </Link>
  )
}
