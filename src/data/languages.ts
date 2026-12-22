import { db, getSettings, KV_KEYS, updateSettings, type LernzeitDB } from '@/db/db'
import type { Card, Settings } from '@lernzeit/core/types'
import { cleanConjugation } from '@lernzeit/core/conjugation'
import { loadPack, PACK, packLevels, type PackLevels } from '@/languages'
import { readAccount } from '@/sync/account'
import { installStarterTopics, refreshStarterTopics, STARTER_GRAMMAR_VERSION } from './grammar'

/** The language you learn and your own, as the app shows and speaks them. */
export interface Language {
  /** "German" */
  name: string
  /** "de-DE", for the voice and the `lang` attribute. */
  speech: string
  /** Letters a keyboard may lack: ä, ö, ü, ß. */
  letters: string[]
  /** A short sentence to test the voice with. */
  sample: string
  native: { code: string; name: string }
}

/** Lernzeit teaches German, explained in English. */
export const LANGUAGE: Language = {
  name: PACK.name,
  speech: PACK.speech,
  letters: PACK.letters,
  sample: PACK.sample,
  native: { code: 'en', name: 'English' },
}

/** The pack at the levels you installed. */
export async function installedContent(database: LernzeitDB = db): Promise<PackLevels> {
  const { levels } = await getSettings(database)
  return packLevels(await loadPack(), levels)
}

/* ------------------------------------------- Installs from before packs ---- */

/**
 * Brings an install from before packs up to date, in the background at startup. Never while signed
 * in: signed-in apps never seed the starter, the cloud Library has it from the start.
 */
export async function updateStarterData(database: LernzeitDB = db): Promise<void> {
  if (await readAccount(database)) return
  await markLegacyLevels(database)
  await Promise.all([addStarterConjugations(database), syncStarterTopics(database)])
}

/**
 * An install from before packs (or a restored backup of one) had every level.
 * Its settings say so once.
 */
export async function markLegacyLevels(database: LernzeitDB = db): Promise<void> {
  if (!(await database.kv.get(KV_KEYS.seeded))) return
  const stored = (await database.kv.get(KV_KEYS.settings))?.value as Partial<Settings> | undefined
  if (stored?.levels) return
  await updateSettings({ levels: [...PACK.levels] }, database)
}

/**
 * Brings the grammar topics you have not edited up to the pack's version
 * once, when STARTER_GRAMMAR_VERSION is newer. An install from before
 * packs (or a restored backup) gets the topics it never had the first time.
 */
export async function syncStarterTopics(database: LernzeitDB = db): Promise<{ added: number; updated: number }> {
  const synced = (await database.kv.get(KV_KEYS.starterGrammar))?.value
  if (synced === STARTER_GRAMMAR_VERSION) return { added: 0, updated: 0 }
  const legacy = synced === undefined && !!(await database.kv.get(KV_KEYS.seeded))
  const local = synced !== undefined || legacy ? await installedContent(database) : undefined
  const added = legacy && local ? await installStarterTopics(local.topics, database) : 0
  const updated = local ? await refreshStarterTopics(database, local.topics) : 0
  await database.kv.put({ key: KV_KEYS.starterGrammar, value: STARTER_GRAMMAR_VERSION })
  return { added, updated }
}

/**
 * German starter verbs saved before cards had a conjugation get the pack's
 * tables, so grammar practice can ask them. Runs once. A verb you changed
 * (other verb forms than the pack) or gave a table yourself is left alone.
 * Returns how many cards were filled.
 */
export async function addStarterConjugations(database: LernzeitDB = db): Promise<number> {
  if (await database.kv.get(KV_KEYS.starterConjugations)) return 0
  const tables = new Map((await loadPack()).cards.filter((c) => c.conjugation).map((c) => [c.id, c]))
  return database.transaction('rw', [database.cards, database.kv], async () => {
    if (await database.kv.get(KV_KEYS.starterConjugations)) return 0
    const cards = (await database.cards.bulkGet([...tables.keys()])).filter((c): c is Card => !!c)
    const filled = cards.flatMap((card) => {
      const source = tables.get(card.id)!
      if (card.conjugation || card.verbForms !== source.verbForms) return []
      return [{ ...card, conjugation: cleanConjugation(source.conjugation) }]
    })
    await database.cards.bulkPut(filled)
    await database.kv.put({ key: KV_KEYS.starterConjugations, value: Date.now() })
    return filled.length
  })
}
