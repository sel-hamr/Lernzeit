/**
 * The SQL that adds a Starter (public/starter/french.json, english.json) to a cloud Library that
 * may hold anything, run by `npm run cloud:starter` (docs/languages.md, "French and English
 * starters"). `npm run cloud:owner` runs it too, after the German starter, on a new database.
 *
 * - It adds only records whose id was never in the Library. A deleted record stays as a tombstone
 *   (worker/src/reset.ts), so what an Admin deleted does not come back, what an Admin edited is not
 *   overwritten, and after Delete all data it adds nothing. A card whose Deck was deleted is not
 *   added. It can be run again, for example after new cards are added to a file.
 * - Every Deck, story, Question and grammar topic it writes stores the file's Learning language.
 * - Decks and stories count toward the Library's Topic with the file's topic name ("French"), in
 *   any case. The script makes it, last in the list, when there is none and it adds a Deck or a story.
 * - New Decks go after the Library's, in the file's order.
 *
 * It writes as worker/src/changes.ts `applyChanges` does: the records in the partition '*library',
 * all stamped with one new number from the change counter '*', so every device pulls them from where
 * it is. The counter moves only when there is something to add, so a run that adds nothing changes
 * nothing. Each statement is one line, as `wrangler d1 execute --file` and D1's batch both take it.
 *
 * Kept apart from cloud-starter.ts, which needs Node, so the Worker tests can run the statements
 * against the real schema. Runs with Node's type stripping: erasable TypeScript, no package imports.
 */
import type { Deck, Topic } from '../packages/core/src/types.ts'
import { cardOf, sqlString, type StarterFile } from './starter-sql.ts'

const LIBRARY = "'*library'"
const CURRENT_SEQ = "(SELECT seq FROM counters WHERE owner = '*')"
/** The colour a new French or English Topic gets. Its daily goal is each User's own Goal. */
const TOPIC_COLOR: Topic['color'] = 'blue'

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
}

/**
 * The statements that add the Starter's new records at `now`. `topicId` is the id of the Topic if
 * one is made. `when` holds every statement back unless it is true, as cloud:owner's setup needs;
 * with it the counter is left to the caller, which has moved it already.
 */
export function addStarterStatements(starter: StarterFile, now: number, topicId: string, when?: string): string[] {
  const language = starter.language
  if (!language || language === 'de') throw new Error('Only a French or English Starter is added this way: its file names its language.')
  if (starter.pack.cards.some((card) => card.image)) throw new Error('A Starter with pictures cannot be added this way.')
  const decks = new Set(starter.pack.decks.map((d) => d.id))
  const stray = starter.pack.cards.find((card) => !decks.has(card.deckId))
  if (stray) throw new Error(`Card ${stray.id} is in the Deck ${stray.deckId}, which is not in the file.`)

  const planned: Planned[] = []
  starter.pack.decks.forEach((pd) => {
    const deck: Omit<Deck, 'order' | 'topicId'> = {
      id: pd.id,
      name: pd.name.trim(),
      language,
      newPerDay: pd.newPerDay ?? 15,
      reviewsPerDay: pd.reviewsPerDay ?? 150,
      directions: { imageToDe: true, enToDe: true, deToEn: false, ...pd.directions },
      createdAt: now,
    }
    planned.push({ tbl: 'decks', id: deck.id, counts: true, data: deck })
  })
  starter.pack.cards.forEach((pc, i) => planned.push({ tbl: 'cards', id: pc.id!, deckId: pc.deckId, data: cardOf(pc, i, now, undefined) }))
  // The Stories page shows the newest first, so later entries get earlier times to keep the file's order.
  starter.stories.forEach((story, i) => {
    // The file names the Topic; the record holds its id, filled in by the database.
    const data = Object.fromEntries(Object.entries(story).filter(([key]) => key !== 'topic'))
    planned.push({ tbl: 'stories', id: story.id, counts: true, data: { ...data, language, createdAt: now - i, updatedAt: now - i } })
  })
  starter.questions.forEach((q, i) => planned.push({ tbl: 'questions', id: q.id, data: { ...q, language, createdAt: now + i, updatedAt: now + i } }))
  starter.grammarTopics.forEach((t, i) => planned.push({ tbl: 'grammarTopics', id: t.id, data: { ...t, language, createdAt: now + i, updatedAt: now + i } }))

  // Whether a planned record is added: its id is new, and a card's Deck was not deleted.
  const adds = (p: Planned) => [never(sqlString(p.tbl), sqlString(p.id)), ...(p.deckId ? [`NOT ${deleted("'decks'", sqlString(p.deckId))}`] : [])].join(' AND ')
  // Whether any of them is: the same test over one list, as an OR of each would be too deep for SQLite.
  const anyOf = (rows: Planned[]) => {
    const list = json(rows.map((p) => [p.tbl, p.id, p.deckId ?? null]))
    return `EXISTS (SELECT 1 FROM json_each(${list}) AS j WHERE ${never('j.value ->> 0', 'j.value ->> 1')} AND (j.value ->> 2 IS NULL OR NOT ${deleted("'decks'", 'j.value ->> 2')}))`
  }
  const guard = (condition: string) => (when ? `(${when}) AND ${condition}` : condition)

  const name = starter.topic.trim().toLowerCase()
  const isTopic = `r.owner = ${LIBRARY} AND r.tbl = 'topics' AND r.deleted = 0 AND lower(trim(json_extract(r.data, '$.name'))) = ${sqlString(name)}`
  const theTopic = `(SELECT r.id FROM records AS r WHERE ${isTopic} ORDER BY json_extract(r.data, '$.order'), r.id LIMIT 1)`
  const nextOrder = (tbl: string) => `(SELECT COALESCE(MAX(json_extract(r.data, '$.order')), -1) + 1 FROM records AS r WHERE r.owner = ${LIBRARY} AND r.tbl = '${tbl}' AND r.deleted = 0)`

  const insert = (tbl: string, id: string, data: string, condition: string) =>
    `INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq) SELECT ${LIBRARY}, ${sqlString(tbl)}, ${sqlString(id)}, ${data}, ${Math.trunc(now)}, 0, ${CURRENT_SEQ} WHERE ${guard(condition)} ON CONFLICT DO NOTHING`

  const topic: Omit<Topic, 'order'> = { id: topicId, name: starter.topic.trim(), color: TOPIC_COLOR, archived: false, createdAt: now }
  const statements = [
    ...(when ? [] : [`INSERT INTO counters (owner, seq) SELECT '*', 1 WHERE ${anyOf(planned)} ON CONFLICT (owner) DO UPDATE SET seq = seq + 1`]),
    insert('topics', topicId, `json_set(${json(topic)}, '$.order', ${nextOrder('topics')})`, `NOT EXISTS (SELECT 1 FROM records AS r WHERE ${isTopic}) AND ${anyOf(planned.filter((p) => p.counts))}`),
  ]
  for (const p of planned) {
    let data = json(p.data)
    if (p.tbl === 'decks') data = `json_set(${data}, '$.order', ${nextOrder('decks')})`
    if (p.counts) data = `json_set(${data}, '$.topicId', ${theTopic})`
    // A card goes in only while its Deck is live, which a Deck added just before is.
    statements.push(insert(p.tbl, p.id, data, p.deckId ? `${adds(p)} AND ${live("'decks'", sqlString(p.deckId))}` : adds(p)))
  }
  return statements
}
