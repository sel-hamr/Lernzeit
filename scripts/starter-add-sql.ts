/**
 * The SQL that adds a Starter (public/starter/german.json, french.json, english.json) to a cloud Library that
 * may hold anything, run by `npm run cloud:starter` (docs/languages.md, "French and English
 * starters"). `npm run cloud:owner` runs it too, after the German starter, on a new database.
 *
 * - It adds only records whose id was never in the Library. A deleted record stays as a tombstone
 *   (worker/src/reset.ts), so what an Admin deleted does not come back, what an Admin edited is not
 *   overwritten, and after Delete all data it adds nothing. A card whose Deck was deleted is not
 *   added. It can be run again, for example after new cards are added to a file.
 * - Every Deck, story, Question and grammar topic it writes stores the file's Learning language; the
 *   German file names none, which means German.
 * - Decks and stories count toward the Library's Topic with the file's topic name ("French"),
 *   ignoring case (SQLite's lower(), which knows only ASCII letters). The script makes it, last in the list, when there is none and it adds a Deck or a story.
 *   German material goes to the Topic of the German Starter under any name, or else to the one its
 *   Decks count toward, so a renamed Topic ("Deutsch") gets no twin.
 * - New Decks go after the Library's, in the file's order.
 *
 * It writes as worker/src/changes.ts `applyChanges` does: the records in the partition '*library',
 * all stamped with one new number from the change counter '*', so every device pulls them from where
 * it is. The counter moves only when there is something to add, so a run that adds nothing changes
 * nothing. Each statement is one line, as `wrangler d1 execute --file` and D1's batch both take it.
 *
 * `splitStarterStatements` then sorts the cards of a Library that got the first version of a file,
 * with two Decks, into the Decks by theme.
 *
 * Kept apart from cloud-starter.ts, which needs Node, so the Worker tests can run the statements
 * against the real schema. Runs with Node's type stripping: erasable TypeScript, no package imports.
 */
import type { LanguageCode } from '../packages/core/src/languages.ts'
import type { Topic } from '../packages/core/src/types.ts'
import { CURRENT_SEQ, LIBRARY, STARTER_TOPIC_ID, cardOf, deckOf, insertBlob, pictureOf, sqlString, type StarterFile } from './starter-sql.ts'

/** The colour a Topic made here gets, one per language so History can tell them apart. German's is the one cloud:owner gives it. */
const TOPIC_COLOR: Record<LanguageCode, Topic['color']> = { de: 'sage', fr: 'blue', en: 'clay' }

/** The Library's row of `tbl` and `id`, live or a tombstone, as the subquery `r`. */
const row = (tbl: string, id: string) => `SELECT 1 FROM records AS r WHERE r.owner = ${LIBRARY} AND r.tbl = ${tbl} AND r.id = ${id}`
/** The Library never held this id. */
const never = (tbl: string, id: string) => `NOT EXISTS (${row(tbl, id)})`
/** The Library holds this live record. */
const live = (tbl: string, id: string) => `EXISTS (${row(tbl, id)} AND r.deleted = 0)`
/** The Library held this record and it was deleted. */
const deleted = (tbl: string, id: string) => `EXISTS (${row(tbl, id)} AND r.deleted = 1)`

const json = (value: unknown) => sqlString(JSON.stringify(value))

interface Planned {
  tbl: string
  id: string
  /** A card's Deck: the card is added only while it is live. */
  deckId?: string
  /** A record that counts toward the Topic: its `topicId` is filled in. */
  counts?: boolean
  /** The data, without `topicId` or a Deck's `order`, which the database knows. */
  data: object
  /** A card's picture, which goes in just before the card and only with it. */
  picture?: ReturnType<typeof pictureOf>
}

/**
 * The statements that add the Starter's new records at `now`. `topicId` is the id of the Topic if
 * one is made. `onlyWhile`, an SQL condition, holds every statement back unless it is true: cloud:owner
 * passes "the German Starter is being set up", which moved the counter already, so the statements
 * then leave the counter alone.
 */
export function addStarterStatements(starter: StarterFile, now: number, topicId: string, { onlyWhile }: { onlyWhile?: string } = {}): string[] {
  const language = starter.language
  const german = !language || language === 'de'
  /** No language is stored where the file names none. */
  const inLanguage = language ? { language } : {}
  const decks = new Set(starter.pack.decks.map((d) => d.id))
  const stray = starter.pack.cards.find((card) => !decks.has(card.deckId))
  if (stray) throw new Error(`Card ${stray.id} is in the Deck ${stray.deckId}, which is not in the file.`)

  const planned: Planned[] = []
  starter.pack.decks.forEach((pd) => {
    planned.push({ tbl: 'decks', id: pd.id, counts: true, data: deckOf(pd, now, language) })
  })
  starter.pack.cards.forEach((pc, i) => {
    const picture = pictureOf(pc)
    planned.push({ tbl: 'cards', id: pc.id!, deckId: pc.deckId, data: cardOf(pc, i, now, picture?.id), picture })
  })
  // The Stories page shows the newest first, so later entries get earlier times to keep the file's order.
  starter.stories.forEach((story, i) => {
    // The file names the Topic; the record holds its id, filled in by the database.
    const data = Object.fromEntries(Object.entries(story).filter(([key]) => key !== 'topic'))
    planned.push({ tbl: 'stories', id: story.id, counts: true, data: { ...data, ...inLanguage, createdAt: now - i, updatedAt: now - i } })
  })
  starter.questions.forEach((q, i) => planned.push({ tbl: 'questions', id: q.id, data: { ...q, ...inLanguage, createdAt: now + i, updatedAt: now + i } }))
  starter.grammarTopics.forEach((t, i) => planned.push({ tbl: 'grammarTopics', id: t.id, data: { ...t, ...inLanguage, createdAt: now + i, updatedAt: now + i } }))

  // Whether a planned record is added: its id is new, and a card's Deck is live, which a Deck added
  // just before is and a deleted one is not.
  const adds = (p: Planned) => [never(sqlString(p.tbl), sqlString(p.id)), ...(p.deckId ? [live("'decks'", sqlString(p.deckId))] : [])].join(' AND ')
  // Whether any of them will be, before the Decks go in: the same test over one list (an OR of each
  // would be too deep for SQLite), where a card's Deck only needs not to be deleted. The ids are
  // grouped by table and Deck, so the statement stays under D1's limit with a thousand cards.
  const anyOf = (rows: Planned[]) => {
    const groups = new Map<string, [tbl: string, deckId: string | null, ids: string[]]>()
    for (const p of rows) {
      const key = `${p.tbl} ${p.deckId ?? ''}`
      if (!groups.has(key)) groups.set(key, [p.tbl, p.deckId ?? null, []])
      groups.get(key)![2].push(p.id)
    }
    const list = json([...groups.values()])
    return `EXISTS (SELECT 1 FROM json_each(${list}) AS j, json_each(j.value, '$[2]') AS i WHERE ${never('j.value ->> 0', 'i.value')} AND (j.value ->> 1 IS NULL OR NOT ${deleted("'decks'", 'j.value ->> 1')}))`
  }
  const guard = (condition: string) => (onlyWhile ? `(${onlyWhile}) AND ${condition}` : condition)

  const name = starter.topic.trim().toLowerCase()
  const isNamed = `lower(trim(json_extract(r.data, '$.name'))) = ${sqlString(name)}`
  const ofGermanStarter = `r.id = ${sqlString(STARTER_TOPIC_ID)} OR r.id IN (SELECT json_extract(d.data, '$.topicId') FROM records AS d WHERE d.owner = ${LIBRARY} AND d.tbl = 'decks' AND d.deleted = 0 AND d.id IN (SELECT value FROM json_each(${json([...decks])})))`
  const isTopic = `r.owner = ${LIBRARY} AND r.tbl = 'topics' AND r.deleted = 0 AND ${german ? `(${isNamed} OR ${ofGermanStarter})` : isNamed}`
  const theTopic = `(SELECT r.id FROM records AS r WHERE ${isTopic} ORDER BY ${german ? `NOT ${isNamed}, ` : ''}json_extract(r.data, '$.order'), r.id LIMIT 1)`
  const nextOrder = (tbl: string) => `(SELECT COALESCE(MAX(json_extract(r.data, '$.order')), -1) + 1 FROM records AS r WHERE r.owner = ${LIBRARY} AND r.tbl = '${tbl}' AND r.deleted = 0)`

  const insert = (tbl: string, id: string, data: string, condition: string) =>
    `INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq) SELECT ${LIBRARY}, ${sqlString(tbl)}, ${sqlString(id)}, ${data}, ${Math.trunc(now)}, 0, ${CURRENT_SEQ} WHERE ${guard(condition)} ON CONFLICT DO NOTHING`

  const topic: Omit<Topic, 'order'> = { id: topicId, name: starter.topic.trim(), color: TOPIC_COLOR[language ?? 'de'], archived: false, createdAt: now }
  const statements = [
    ...(onlyWhile ? [] : [`INSERT INTO counters (owner, seq) SELECT '*', 1 WHERE ${anyOf(planned)} ON CONFLICT (owner) DO UPDATE SET seq = seq + 1`]),
    insert('topics', topicId, `json_set(${json(topic)}, '$.order', ${nextOrder('topics')})`, `NOT EXISTS (SELECT 1 FROM records AS r WHERE ${isTopic}) AND ${anyOf(planned.filter((p) => p.counts))}`),
  ]
  for (const p of planned) {
    let data = json(p.data)
    if (p.tbl === 'decks') data = `json_set(${data}, '$.order', ${nextOrder('decks')})`
    if (p.counts) data = `json_set(${data}, '$.topicId', ${theTopic})`
    if (p.picture) {
      statements.push(insertBlob(p.picture, guard(adds(p))), insert('images', p.picture.id, json(p.picture.data), adds(p)))
    }
    statements.push(insert(p.tbl, p.id, data, adds(p)))
  }
  return statements
}

/** The two Decks of the first version of each file, whose ids two of today's Decks kept. */
const FIRST_DECKS: Record<string, string> = {
  'fr-words': 'French Words',
  'fr-sentences': 'French Everyday Sentences',
  'en-words': 'English Words',
  'en-sentences': 'English Everyday Sentences',
}

/**
 * The statements that bring a Library with the first version of the file to its Decks by theme, run
 * after `addStarterStatements` has added those: each word still in its first Deck moves to the Deck
 * the file gives it, with every User's reviews of it, and then the first Decks take their new names.
 *
 * It happens once. A first Deck is touched only while it has its first name, so a Deck an Admin
 * renamed is left alone, as is a card an Admin moved, and a second run changes nothing. All the
 * file's Decks of words ask the same directions, so no review is added or removed.
 */
export function splitStarterStatements(starter: StarterFile, now: number): string[] {
  const at = Math.trunc(now)
  const firsts = starter.pack.decks.filter((d) => FIRST_DECKS[d.id] && FIRST_DECKS[d.id] !== d.name)
  const unsplit = (id: string) => `EXISTS (${row("'decks'", sqlString(id))} AND r.deleted = 0 AND json_extract(r.data, '$.name') = ${sqlString(FIRST_DECKS[id])})`
  if (!firsts.length) return []
  const statements = [`UPDATE counters SET seq = seq + 1 WHERE owner = '*' AND (${firsts.map((d) => unsplit(d.id)).join(' OR ')})`]
  const stamp = `updated_at = MAX(updated_at, ${at}), seq = ${CURRENT_SEQ}`
  // Only the words were spread out: the first version's sentences are all in their Deck still.
  for (const first of firsts.filter((d) => d.id.endsWith('-words'))) {
    for (const deck of starter.pack.decks) {
      const cards = starter.pack.cards.filter((c) => c.deckId === deck.id).map((c) => c.id)
      if (deck.id === first.id || !cards.length) continue
      const moves = `deleted = 0 AND json_extract(data, '$.deckId') = ${sqlString(first.id)} AND ${unsplit(first.id)} AND ${live("'decks'", sqlString(deck.id))}`
      const ids = `(SELECT value FROM json_each(${json(cards)}))`
      const to = `json_set(data, '$.deckId', ${sqlString(deck.id)}`
      statements.push(
        `UPDATE records SET data = ${to}), ${stamp} WHERE owner IN (SELECT id FROM users) AND tbl = 'reviews' AND json_extract(data, '$.cardId') IN ${ids} AND ${moves}`,
        `UPDATE records SET data = ${to}, '$.updatedAt', ${at}), ${stamp} WHERE owner = ${LIBRARY} AND tbl = 'cards' AND id IN ${ids} AND ${moves}`,
      )
    }
  }
  for (const first of firsts) {
    statements.push(
      `UPDATE records SET data = json_set(data, '$.name', ${sqlString(first.name)}), ${stamp} WHERE owner = ${LIBRARY} AND tbl = 'decks' AND id = ${sqlString(first.id)} AND deleted = 0 AND json_extract(data, '$.name') = ${sqlString(FIRST_DECKS[first.id])}`,
    )
  }
  return statements
}
