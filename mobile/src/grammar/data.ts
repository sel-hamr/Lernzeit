/*
 * Grammar over the local library, with the web's rules (src/data/grammar.ts, drills.ts): a topic
 * saved without some exercises takes their scores with it, and every answer in a round updates
 * the exercise's or card drill's stat.
 */
import { nextStat } from '@lernzeit/core/drills'
import { nextExerciseStat, normalizeTopic, type TopicInput } from '@lernzeit/core/grammar'
import type { LanguageCode } from '@lernzeit/core/languages'
import type { DrillKind, DrillStat, ExerciseStat, GrammarTopic } from '@lernzeit/core/types'
import { useMemo } from 'react'
import { newId } from '../data/ids'
import { useInLanguage } from '../data/learningLanguage'
import type { LocalLibrary } from '../store/library'
import { useLiveQuery } from '../store/live'

/** The grammar topics of this screen's Learning language. */
export const useGrammarTopics = (): GrammarTopic[] => useInLanguage(useLiveQuery(['grammarTopics'], (l) => l.list<GrammarTopic>('grammarTopics').sort((a, b) => a.createdAt - b.createdAt), []))
export const useGrammarTopic = (id: string): GrammarTopic | undefined => useLiveQuery(['grammarTopics'], (l) => l.get<GrammarTopic>('grammarTopics', id), [id])

/** How each exercise in those topics has gone. */
export function useExerciseStats(): ExerciseStat[] {
  const topics = useGrammarTopics()
  const stats = useLiveQuery(['exerciseStats'], (l) => l.list<ExerciseStat>('exerciseStats'), [])
  return useMemo(() => {
    const ids = new Set(topics.map((t) => t.id))
    return stats.filter((s) => ids.has(s.topicId))
  }, [topics, stats])
}

/** How each card does in each drill: of every Learning language, so pair it with useCards. */
export const useDrillStats = (): DrillStat[] => useLiveQuery(['drillStats'], (l) => l.list<DrillStat>('drillStats'), [])

/** A new topic gets `language`; an edited one keeps the one it has. */
export function saveTopic(library: LocalLibrary, { language, ...input }: TopicInput & { language: LanguageCode }, existingId?: string): GrammarTopic {
  const data = normalizeTopic(input)
  if (!data.title) throw new Error('A topic needs a title')
  return library.write(() => {
    const now = Date.now()
    const previous = existingId ? library.get<GrammarTopic>('grammarTopics', existingId) : undefined
    const topic: GrammarTopic = { ...(previous ?? { language }), ...data, id: previous?.id ?? newId(), createdAt: previous?.createdAt ?? now, updatedAt: now }
    if (!topic.drill) delete topic.drill
    library.put('grammarTopics', topic)
    if (previous) {
      const kept = new Set(topic.exercises.map((e) => e.id))
      for (const e of previous.exercises) if (!kept.has(e.id)) library.remove('exerciseStats', e.id)
    }
    return topic
  })
}

export function deleteTopic(library: LocalLibrary, id: string): void {
  library.write(() => {
    library.remove('grammarTopics', id)
    for (const sid of library.listIds('exerciseStats', { topicId: id })) library.remove('exerciseStats', sid)
  })
}

export function saveExerciseAnswer(library: LocalLibrary, topicId: string, exerciseId: string, correct: boolean, now = Date.now()): ExerciseStat {
  const stat = nextExerciseStat(library.get<ExerciseStat>('exerciseStats', exerciseId), topicId, exerciseId, correct, now)
  library.put('exerciseStats', stat)
  return stat
}

export function saveDrillAnswer(library: LocalLibrary, cardId: string, drill: DrillKind, correct: boolean, now = Date.now()): DrillStat {
  const stat = nextStat(library.get<DrillStat>('drillStats', `${cardId}:${drill}`), cardId, drill, correct, now)
  library.put('drillStats', stat)
  return stat
}
