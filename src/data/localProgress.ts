/*
 * Results of the Train features that stay on this device: Dexie's `meta` table never syncs, and signing out
 * clears it, so the next User on this browser does not see them. One row per feature and Learning language.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import type { LanguageCode } from '@lernzeit/core/languages'
import { db } from '@/db/db'

export type TrainFeature = 'recall' | 'sounds' | 'speak'

const keyOf = (feature: TrainFeature, language: LanguageCode) => `train:${feature}:${language}`

/** Results by the id of what was trained (a story, a contrast, a Question). Undefined while loading. */
export function useLocalResults<T>(feature: TrainFeature, language: LanguageCode): Record<string, T> | undefined {
  return useLiveQuery(async () => ((await db.meta.get(keyOf(feature, language)))?.value as Record<string, T> | undefined) ?? {}, [feature, language])
}

/** Changes one result. `change` gets the stored one, if there is one. */
export async function saveLocalResult<T>(feature: TrainFeature, language: LanguageCode, id: string, change: (before: T | undefined) => T): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    const key = keyOf(feature, language)
    const all = ((await db.meta.get(key))?.value as Record<string, T> | undefined) ?? {}
    await db.meta.put({ key, value: { ...all, [id]: change(all[id]) } })
  })
}

/** Reset my Progress clears these too. */
export async function clearLocalResults(): Promise<void> {
  await db.meta.where('key').startsWith('train:').delete()
}
