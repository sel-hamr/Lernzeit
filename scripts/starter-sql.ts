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
import type { LanguageCode } from '../packages/core/src/languages.ts'
import type { Card, Deck, GrammarTopic, Question, Story, Topic } from '../packages/core/src/types.ts'

/** A Starter file: the German one as scripts/make-starter.ts writes it, or public/starter/french.json and english.json. */
export interface StarterFile {
  format: 'lernzeit-starter'
  version: number
  /** The topic its decks and stories count toward: "German". */
  topic: string
  /** The Learning language of everything in it. None means German. */
  language?: LanguageCode
  pack: CardPack
  stories: (Omit<Story, 'topicId' | 'createdAt' | 'updatedAt'> & { topic: string })[]
  questions: Omit<Question, 'createdAt' | 'updatedAt'>[]
  grammarTopics: Omit<GrammarTopic, 'createdAt' | 'updatedAt'>[]
}

/** The starter's Topic. The apps give it a new id on each install; the cloud has one. */
export const STARTER_TOPIC_ID = 'starter-german'

/** The colour the apps give the German topic. Its daily goal is each User's own Goal, so the Library has none. */
const TOPIC_COLOR = 'sage'

export const LIBRARY = "'*library'"
export const CURRENT_SEQ = "(SELECT seq FROM counters WHERE owner = '*')"
const NO_USERS = 'NOT EXISTS (SELECT 1 FROM users)'
/** Nothing has happened yet: no User and nothing in the Library. */
const EMPTY = `${NO_USERS} AND NOT EXISTS (SELECT 1 FROM records WHERE owner = ${LIBRARY})`
/** This run is filling the Library: its Topic carries the number this run took from the counter. */
export const SETTING_UP = `${NO_USERS} AND EXISTS (SELECT 1 FROM records WHERE owner = ${LIBRARY} AND tbl = 'topics' AND id = '${STARTER_TOPIC_ID}' AND seq = ${CURRENT_SEQ})`

/** D1 refuses a statement longer than this. A picture's statement is its bytes in hex, all ASCII. */
export const D1_MAX_STATEMENT_BYTES = 100_000
/** What a picture's statement needs besides its bytes. */
const PICTURE_STATEMENT_ROOM = 1_000

export const sqlString = (text: string) => `'${text.replaceAll("'", "''")}'`

interface Row {
  tbl: string
  id: string
  data: object
}

function insertRecord(row: Row, now: number, when: string): string {
  const values = [LIBRARY, sqlString(row.tbl), sqlString(row.id), sqlString(JSON.stringify(row.data)), Math.trunc(now), 0, CURRENT_SEQ]
  return `INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq) SELECT ${values.join(', ')} WHERE ${when} ON CONFLICT DO NOTHING`
}

/** A card's picture from the file: its record and its bytes. */
interface Picture {
  id: string
  type: string
  base64: string
  data: object
}

/** The statement that stores a picture's bytes, run only `when` an SQL condition is true. */
export function insertBlob({ id, type, base64 }: Picture, when: string): string {
  const hex = Array.from(atob(base64), (ch) => ch.charCodeAt(0).toString(16).padStart(2, '0')).join('')
  return `INSERT INTO blobs (owner, id, type, bytes) SELECT ${LIBRARY}, ${sqlString(id)}, ${sqlString(type)}, X'${hex}' WHERE ${when} ON CONFLICT DO NOTHING`
}

/**
 * The picture of a card in the file, or undefined when it has none or one too large for one
 * statement, which is left out: the card keeps its emoji, as on the phone.
 */
export function pictureOf(card: CardPack['cards'][number]): Picture | undefined {
  const image = /^data:(image\/[^;,]+);base64,(.*)$/.exec(card.image ?? '')
  if (!image) return undefined
  const [, type, base64] = image
  // Two hex digits a byte, with room for the rest of the statement.
  if ((base64.length / 4) * 3 * 2 + PICTURE_STATEMENT_ROOM > D1_MAX_STATEMENT_BYTES) return undefined
  const id = `starter-image-${card.id}`
  return { id, type, base64, data: { id, width: 0, height: 0, fit: type === 'image/svg+xml' ? 'contain' : 'cover', type } }
}

/** A Deck from the file as the apps store it, without its Topic and place, which the caller knows. */
export function deckOf(pd: CardPack['decks'][number], now: number, language?: LanguageCode): Omit<Deck, 'topicId' | 'order'> {
  return {
    id: pd.id,
    name: pd.name.trim(),
    ...(language ? { language } : {}),
    newPerDay: pd.newPerDay ?? 15,
    reviewsPerDay: pd.reviewsPerDay ?? 150,
    directions: { imageToDe: true, enToDe: true, deToEn: false, ...pd.directions },
    createdAt: now,
  }
}

/** A card from the file as the apps store it (`packCardRows` in packages/core/src/cardPack.ts), without its reviews. */
export function cardOf(pc: CardPack['cards'][number], index: number, now: number, imageId: string | undefined): Card {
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
  const topic: Topic = {
    id: STARTER_TOPIC_ID,
    name: starter.topic,
    color: TOPIC_COLOR,
    archived: false,
    order: 0,
    createdAt: now,
  }
  const topicId = (name: string | undefined) => (name?.toLowerCase() === starter.topic.toLowerCase() ? STARTER_TOPIC_ID : undefined)

  const rows: Row[] = []
  const blobs: string[] = []
  starter.pack.decks.forEach((pd, i) => {
    const deck: Deck = { ...deckOf(pd, now), topicId: topicId(pd.topic), order: i }
    rows.push({ tbl: 'decks', id: deck.id, data: deck })
  })
  starter.pack.cards.forEach((pc, i) => {
    const picture = pictureOf(pc)
    if (picture) {
      rows.push({ tbl: 'images', id: picture.id, data: picture.data })
      blobs.push(insertBlob(picture, SETTING_UP))
    }
    const card = cardOf(pc, i, now, picture?.id)
    rows.push({ tbl: 'cards', id: card.id, data: card })
  })
  // The Stories page shows the newest first, so later entries get earlier times to keep the file's order.
  starter.stories.forEach(({ topic: name, ...story }, i) => {
    rows.push({ tbl: 'stories', id: story.id, data: { ...story, topicId: topicId(name), createdAt: now - i, updatedAt: now - i } })
  })
  // Questions and grammar topics are listed oldest first.
  starter.questions.forEach((q, i) => rows.push({ tbl: 'questions', id: q.id, data: { ...q, createdAt: now + i, updatedAt: now + i } }))
  starter.grammarTopics.forEach((t, i) => rows.push({ tbl: 'grammarTopics', id: t.id, data: { ...t, createdAt: now + i, updatedAt: now + i } }))

  return [
    `INSERT INTO counters (owner, seq) SELECT '*', 1 WHERE ${EMPTY} ON CONFLICT (owner) DO UPDATE SET seq = seq + 1`,
    insertRecord({ tbl: 'topics', id: topic.id, data: topic }, now, EMPTY),
    ...rows.map((row) => insertRecord(row, now, SETTING_UP)),
    ...blobs,
  ]
}
