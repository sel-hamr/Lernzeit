/**
 * The SQL that puts the German starter (public/starter/german.json) into an empty cloud Library,
 * run by `npm run cloud:owner` before it creates the first Admin. The starter belongs to no User:
 * every record goes to the Library's partition, and nobody's Progress (reviews, answers, settings)
 * comes along. The records keep the ids the apps give the starter today, so a device that installed
 * it locally holds the same decks, cards, stories, questions and grammar topics.
 *
 * It writes as worker/src/changes.ts `applyChanges` does: the records in the partition '*library',
 * all stamped with one new number from the database's one change counter '*', so every device
 * pulls them (worker/src/partition.ts). Image bytes go to `blobs`, as an upload would put them.
 *
 * It runs only when there is no User yet and the Library is empty: the first two statements check
 * that and write the counter and the starter's Topic. Every later statement runs only while that
 * Topic carries the counter's current number and there is still no User, which holds only within
 * this run (or a run that stopped halfway, which then finishes). A Library that has records, or a
 * database with Users, is left alone.
 *
 * Kept apart from cloud-owner.ts, which needs Node, so the Worker tests can run the statements
 * against the real schema. Runs with Node's type stripping: erasable TypeScript, no package imports.
 */
import type { CardPack } from '../packages/core/src/cardPack.ts'
import type { Card, Deck, GrammarTopic, Question, Story, Topic, WeekGoals } from '../packages/core/src/types.ts'

/** The German starter file, as scripts/make-starter.ts writes it. */
export interface StarterFile {
  format: 'lernzeit-starter'
  version: number
  /** The topic its decks and stories count toward: "German". */
  topic: string
  pack: CardPack
  stories: (Omit<Story, 'topicId' | 'createdAt' | 'updatedAt' | 'readCount'> & { topic: string })[]
  questions: Omit<Question, 'createdAt' | 'updatedAt'>[]
  grammarTopics: Omit<GrammarTopic, 'createdAt' | 'updatedAt'>[]
}

/** The starter's Topic. The apps give it a new id on each install; the cloud has one. */
export const STARTER_TOPIC_ID = 'starter-german'

/** The daily goal and colour the apps give the German topic. */
const GOAL_MINUTES = 30
const TOPIC_COLOR = 'sage'

const LIBRARY = "'*library'"
const CURRENT_SEQ = "(SELECT seq FROM counters WHERE owner = '*')"
const NO_USERS = 'NOT EXISTS (SELECT 1 FROM users)'
/** Nothing has happened yet: no User and nothing in the Library. */
const EMPTY = `${NO_USERS} AND NOT EXISTS (SELECT 1 FROM records WHERE owner = ${LIBRARY})`
/** This run is filling the Library: its Topic carries the number this run took from the counter. */
const SEEDING = `${NO_USERS} AND EXISTS (SELECT 1 FROM records WHERE owner = ${LIBRARY} AND tbl = 'topics' AND id = '${STARTER_TOPIC_ID}' AND seq = ${CURRENT_SEQ})`

/** D1 refuses a statement longer than this. A picture's statement is its bytes in hex, all ASCII. */
const D1_MAX_STATEMENT_BYTES = 100_000

const sqlString = (text: string) => `'${text.replaceAll("'", "''")}'`

interface Row {
  tbl: string
  id: string
  data: object
}

function insertRecord(row: Row, now: number, when: string): string {
  const values = [LIBRARY, sqlString(row.tbl), sqlString(row.id), sqlString(JSON.stringify(row.data)), Math.trunc(now), 0, CURRENT_SEQ]
  return `INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq) SELECT ${values.join(', ')} WHERE ${when} ON CONFLICT DO NOTHING`
}

function insertBlob(id: string, type: string, base64: string): string {
  const hex = Array.from(atob(base64), (ch) => ch.charCodeAt(0).toString(16).padStart(2, '0')).join('')
  return `INSERT INTO blobs (owner, id, type, bytes) SELECT ${LIBRARY}, ${sqlString(id)}, ${sqlString(type)}, X'${hex}' WHERE ${SEEDING} ON CONFLICT DO NOTHING`
}

const uniformGoals = (minutes: number): WeekGoals => ({ mon: minutes, tue: minutes, wed: minutes, thu: minutes, fri: minutes, sat: minutes, sun: minutes })

/** A card from the file as the apps store it (`packCardRows` in packages/core/src/cardPack.ts), without its reviews. */
function cardOf(pc: CardPack['cards'][number], index: number, now: number, imageId: string | undefined): Card {
  return {
    ...(Object.fromEntries(Object.entries(pc).filter(([key]) => key !== 'image')) as Omit<Card, 'createdAt' | 'updatedAt' | 'tags'>),
    id: pc.id!,
    type: pc.type ?? 'word',
    tags: pc.tags ?? [],
    imageId,
    createdAt: now + index,
    updatedAt: now + index,
  } as Card
}

/** The statements that fill an empty Library with the starter, `now` being the time of setup. */
export function starterStatements(starter: StarterFile, now: number): string[] {
  const goals = uniformGoals(GOAL_MINUTES)
  const topic: Topic = {
    id: STARTER_TOPIC_ID,
    name: starter.topic,
    color: TOPIC_COLOR,
    goalMinutes: goals,
    goalHistory: [{ since: new Date(now).toISOString().slice(0, 10), goals }],
    archived: false,
    order: 0,
    createdAt: now,
  }
  const topicId = (name: string | undefined) => (name?.toLowerCase() === starter.topic.toLowerCase() ? STARTER_TOPIC_ID : undefined)

  const rows: Row[] = []
  const blobs: string[] = []
  starter.pack.decks.forEach((pd, i) => {
    const deck: Deck = {
      id: pd.id,
      name: pd.name.trim(),
      topicId: topicId(pd.topic),
      newPerDay: pd.newPerDay ?? 15,
      reviewsPerDay: pd.reviewsPerDay ?? 150,
      directions: { imageToDe: true, enToDe: true, deToEn: false, ...pd.directions },
      order: i,
      createdAt: now,
    }
    rows.push({ tbl: 'decks', id: deck.id, data: deck })
  })
  starter.pack.cards.forEach((pc, i) => {
    let imageId: string | undefined
    const image = /^data:(image\/[^;,]+);base64,(.*)$/.exec(pc.image ?? '')
    if (image) {
      const [, type, base64] = image
      const id = `starter-image-${pc.id}`
      const blob = insertBlob(id, type, base64)
      // A picture too large for one statement is left out; the card keeps its emoji, as on the phone.
      if (blob.length <= D1_MAX_STATEMENT_BYTES) {
        imageId = id
        rows.push({ tbl: 'images', id, data: { id, width: 0, height: 0, fit: type === 'image/svg+xml' ? 'contain' : 'cover', type } })
        blobs.push(blob)
      }
    }
    const card = cardOf(pc, i, now, imageId)
    rows.push({ tbl: 'cards', id: card.id, data: card })
  })
  // The Stories page shows the newest first, so later entries get earlier times to keep the file's order.
  starter.stories.forEach(({ topic: name, ...story }, i) => {
    rows.push({ tbl: 'stories', id: story.id, data: { ...story, topicId: topicId(name), createdAt: now - i, updatedAt: now - i, readCount: 0 } })
  })
  // Questions and grammar topics are listed oldest first.
  starter.questions.forEach((q, i) => rows.push({ tbl: 'questions', id: q.id, data: { ...q, createdAt: now + i, updatedAt: now + i } }))
  starter.grammarTopics.forEach((t, i) => rows.push({ tbl: 'grammarTopics', id: t.id, data: { ...t, createdAt: now + i, updatedAt: now + i } }))

  return [
    `INSERT INTO counters (owner, seq) SELECT '*', 1 WHERE ${EMPTY} ON CONFLICT (owner) DO UPDATE SET seq = seq + 1`,
    insertRecord({ tbl: 'topics', id: topic.id, data: topic }, now, EMPTY),
    ...rows.map((row) => insertRecord(row, now, SEEDING)),
    ...blobs,
  ]
}
