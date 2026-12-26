import { useMemo } from 'react'
import { getSettings, updateSettings } from '@/db/db'
import { useLanguage, useSettings } from '@/data/hooks'
import type { FeaturePlugin } from './plugin'
import { todayPlugin } from '@/features/today/plugin'
import { timerPlugin } from '@/features/timer/plugin'
import { flashcardsPlugin } from '@/features/flashcards/plugin'
import { grammarPlugin } from '@/features/grammar/plugin'
import { storiesPlugin } from '@/features/stories/plugin'
import { sentencesPlugin } from '@/features/sentences/plugin'
import { questionsPlugin } from '@/features/questions/plugin'
import { gendersPlugin } from '@/features/genders/plugin'
import { recallPlugin } from '@/features/recall/plugin'
import { soundsPlugin } from '@/features/sounds/plugin'
import { speakPlugin } from '@/features/speak/plugin'
import { docsPlugin } from '@/features/docs/plugin'
import { historyPlugin } from '@/features/history/plugin'
import { boardPlugin } from '@/features/board/plugin'

/**
 * Every feature, in menu order. To add one, make a folder in src/features with a
 * plugin.ts that calls definePlugin(), and add it here.
 */
export const PLUGINS: FeaturePlugin[] = [todayPlugin, timerPlugin, flashcardsPlugin, grammarPlugin, storiesPlugin, sentencesPlugin, questionsPlugin, docsPlugin, gendersPlugin, recallPlugin, soundsPlugin, speakPlugin, historyPlugin, boardPlugin]

/** The features that are on, in menu order. A feature is on until you turn it off. */
export function useFeatures(): FeaturePlugin[] {
  const { hiddenFeatures } = useSettings()
  return useMemo(() => PLUGINS.filter((p) => p.required || !hiddenFeatures.includes(p.id)), [hiddenFeatures])
}

/** The features the menu lists: those that are on and have something for the Learning language. Their pages stay open to links. */
export function useMenuFeatures(): FeaturePlugin[] {
  const features = useFeatures()
  const { code } = useLanguage()
  return useMemo(() => features.filter((p) => !p.languages || p.languages.includes(code)), [features, code])
}

export async function setFeatureOn(id: string, on: boolean) {
  const { hiddenFeatures } = await getSettings()
  const rest = hiddenFeatures.filter((h) => h !== id)
  await updateSettings({ hiddenFeatures: on ? rest : [...rest, id] })
}
